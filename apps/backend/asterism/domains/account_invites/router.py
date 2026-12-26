"""HTTP surface for account invites (ADR-0087)."""

import uuid

from fastapi import APIRouter, Query, status

from asterism.core.invites import require_system_key
from asterism.core.schemas import ErrorDetail
from asterism.db.dependencies import DBSessionDep
from asterism.domains.user.dependencies import AdminUserDep

from . import service
from .schemas import (
    AccountInviteCheckRequest,
    AccountInviteCreate,
    AccountInvitePage,
    AccountInviteRedeemRequest,
    CreatedAccountInvite,
)

ERRORS = {
    400: {"model": ErrorDetail},
    401: {"model": ErrorDetail},
    403: {"model": ErrorDetail},
    404: {"model": ErrorDetail},
}

account_invites_router = APIRouter(prefix="/account-invites", tags=["users"], responses=ERRORS)


@account_invites_router.post(
    "", response_model=CreatedAccountInvite, status_code=status.HTTP_201_CREATED, operation_id="accountInviteCreate"
)
async def create_invite(payload: AccountInviteCreate, user: AdminUserDep, db: DBSessionDep) -> CreatedAccountInvite:
    """Create a single-use invite. Its code is shown only in this response."""
    return await service.create_invite(admin_id=user.id, label=payload.label, group=payload.group, session=db)


@account_invites_router.get("", response_model=AccountInvitePage, operation_id="accountInviteGetMany")
async def list_invites(
    user: AdminUserDep,
    db: DBSessionDep,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
) -> AccountInvitePage:
    return await service.list_invites(db, page=page, page_size=page_size)


@account_invites_router.delete(
    "/{invite_id}", status_code=status.HTTP_204_NO_CONTENT, operation_id="accountInviteRevoke"
)
async def revoke_invite(invite_id: uuid.UUID, user: AdminUserDep, db: DBSessionDep) -> None:
    await service.revoke_invite(admin_id=user.id, invite_id=invite_id, session=db)


# Server-to-server: the sign-up action calls these with the system key, not a JWT.
@account_invites_router.post("/check", status_code=status.HTTP_204_NO_CONTENT, operation_id="accountInviteCheck")
async def check_invite(payload: AccountInviteCheckRequest, db: DBSessionDep) -> None:
    require_system_key(payload.system_key)
    await service.check_invite(payload.code, db)


@account_invites_router.post("/redeem", status_code=status.HTTP_204_NO_CONTENT, operation_id="accountInviteRedeem")
async def redeem_invite(payload: AccountInviteRedeemRequest, db: DBSessionDep) -> None:
    require_system_key(payload.system_key)
    await service.redeem_invite(
        payload.code,
        user_id=payload.user_id,
        display_name=payload.display_name,
        email=payload.email,
        session=db,
    )
