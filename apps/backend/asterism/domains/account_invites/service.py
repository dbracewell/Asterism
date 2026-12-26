"""Create, list, withdraw and redeem account invites (ADR-0087).

Every refused code gives the same error, so sign-up can't be used to learn why
one failed. Logs name invite ids, never codes.
"""

import secrets
import uuid
from typing import cast

from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

import asterism.domains.user.service as user_service
from asterism.common.log import get_logger
from asterism.core.exceptions import BadDataException, ConflictException, NotFoundException
from asterism.core.invites import (
    CODE_ALPHABET,
    INVITE_LIFETIME_SECONDS,
    hash_invite_token,
    invite_status,
    normalize_code,
)
from asterism.db.mixins import get_unix_timestamp
from asterism.db.queries import paginate_select
from asterism.domains.groups.models import ADMIN_GROUP
from asterism.domains.user.models import UserModel

from .models import AccountInviteModel
from .schemas import AccountInvite, AccountInvitePage, CreatedAccountInvite, InviteGroup

logger = get_logger("AccountInvites")

# 80 bits: a code works without an account and can grant educator access.
CODE_LENGTH = 16
CODE_GROUP_LENGTH = 4
INVALID_CODE = "This invite code can't be used. Check it, or ask your administrator for a new one."


def new_code() -> str:
    code = "".join(secrets.choice(CODE_ALPHABET) for _ in range(CODE_LENGTH))
    return "-".join(code[at : at + CODE_GROUP_LENGTH] for at in range(0, CODE_LENGTH, CODE_GROUP_LENGTH))


def hash_code(code: str) -> str:
    return hash_invite_token(normalize_code(code))


async def create_invite(
    *, admin_id: str, label: str, group: InviteGroup, session: AsyncSession
) -> CreatedAccountInvite:
    code = new_code()
    row = AccountInviteModel(
        created_by=admin_id,
        code_hash=hash_code(code),
        label=label,
        group_id=group,
        expires_at=get_unix_timestamp() + INVITE_LIFETIME_SECONDS,
    )
    session.add(row)
    await session.commit()
    logger.info(f"Admin {admin_id} created {group} invite {row.id}")
    return CreatedAccountInvite(id=row.id, label=row.label, group=group, code=code, expires_at=row.expires_at)


def _view(row: AccountInviteModel, now: int, users: dict[str, UserModel]) -> AccountInvite:
    status = invite_status(row, now)
    creator = users.get(row.created_by) if row.created_by else None
    creator_active = creator is not None and creator.group_id == ADMIN_GROUP and creator.suspended_at is None
    redeemer = users.get(row.redeemed_by) if row.redeemed_by else None
    return AccountInvite(
        id=row.id,
        label=row.label,
        group=cast(InviteGroup, row.group_id),
        status="inactive" if status == "unused" and not creator_active else status,
        expires_at=row.expires_at,
        created_at=row.created_at,
        redeemed_at=row.redeemed_at,
        redeemed_name=(redeemer.name if redeemer else None) or row.redeemed_name,
    )


async def list_invites(session: AsyncSession, *, page: int, page_size: int) -> AccountInvitePage:
    """Every administrator's invites, newest first."""
    result = await paginate_select(
        statement=select(AccountInviteModel).order_by(AccountInviteModel.created_at.desc(), AccountInviteModel.id),
        session=session,
        page=page,
        page_size=page_size,
    )
    ids = {user_id for row in result.records for user_id in (row.created_by, row.redeemed_by) if user_id}
    users = {user.id: user for user in await session.scalars(select(UserModel).where(UserModel.id.in_(ids)))}
    now = get_unix_timestamp()
    return AccountInvitePage(
        items=[_view(row, now, users) for row in result.records], total=result.total, page=page, page_size=page_size
    )


async def revoke_invite(*, admin_id: str, invite_id: uuid.UUID, session: AsyncSession) -> None:
    """Withdraw an invite. Any administrator may withdraw any unused one."""
    # Conditional, so a withdrawal can't also land on an invite being redeemed.
    revoked = await session.execute(
        update(AccountInviteModel)
        .where(
            AccountInviteModel.id == invite_id,
            AccountInviteModel.redeemed_at.is_(None),
            AccountInviteModel.revoked_at.is_(None),
        )
        .values(revoked_at=get_unix_timestamp())
        .returning(AccountInviteModel.id)
    )
    if revoked.scalar_one_or_none() is None:
        await session.rollback()
        row = await session.get(AccountInviteModel, invite_id)
        if row is None:
            raise NotFoundException("Invite not found")
        if row.redeemed_at is not None:
            raise BadDataException("This invite has already been used")
        return
    await session.commit()
    logger.info(f"Admin {admin_id} withdrew account invite {invite_id}")


async def _find_usable(code: str, now: int, session: AsyncSession) -> AccountInviteModel:
    """Unused, not withdrawn, unexpired, and made by someone who is still an active administrator."""
    row = await session.scalar(
        select(AccountInviteModel)
        .join(UserModel, UserModel.id == AccountInviteModel.created_by)
        .where(
            AccountInviteModel.code_hash == hash_code(code),
            AccountInviteModel.redeemed_at.is_(None),
            AccountInviteModel.revoked_at.is_(None),
            AccountInviteModel.expires_at > now,
            UserModel.group_id == ADMIN_GROUP,
            UserModel.suspended_at.is_(None),
        )
    )
    if row is None:
        raise BadDataException(INVALID_CODE)
    return row


async def check_invite(code: str, session: AsyncSession) -> None:
    await _find_usable(code, get_unix_timestamp(), session)


async def redeem_invite(code: str, *, user_id: str, display_name: str, email: str, session: AsyncSession) -> None:
    """Claim the invite and create the user in its group, in one transaction.

    The claim is a conditional update, so of two sign-ups racing for one code
    exactly one succeeds. The caller deletes its new account when this fails.
    """
    now = get_unix_timestamp()
    invite = await _find_usable(code, now, session)
    invite_id, group_id = invite.id, invite.group_id
    # Invites are only for new accounts; never re-provision an existing one.
    if await user_service.user_exists(user_id, session):
        raise BadDataException(INVALID_CODE)
    claimed = await session.execute(
        update(AccountInviteModel)
        .where(
            AccountInviteModel.id == invite_id,
            AccountInviteModel.redeemed_at.is_(None),
            AccountInviteModel.revoked_at.is_(None),
            AccountInviteModel.expires_at > now,
        )
        .values(redeemed_at=now, redeemed_name=display_name)
        .returning(AccountInviteModel.id)
    )
    if claimed.scalar_one_or_none() is None:
        await session.rollback()
        raise BadDataException(INVALID_CODE)
    identity = user_service.UserIdentity.of(name=display_name, email=email)
    try:
        await user_service.add_user(user_id, identity, session, group_id=group_id)
        # After the user row: redeemed_by references it.
        await session.execute(
            update(AccountInviteModel).where(AccountInviteModel.id == invite_id).values(redeemed_by=user_id)
        )
        await session.commit()
    except (IntegrityError, ConflictException):
        # Lost a race with another creation of this id, or a deleted id.
        await session.rollback()
        raise BadDataException(INVALID_CODE) from None
    user_service.remember_created_user(user_id, identity)
    logger.info(f"User {user_id} signed up with account invite {invite_id} as {group_id}")
