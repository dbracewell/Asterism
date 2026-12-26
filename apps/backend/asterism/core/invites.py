"""Mechanics shared by class invites (ADR-0053) and account invites (ADR-0087).

Both are single-use secrets stored only as a SHA-256 hash and redeemed by the
frontend server during sign-up. What an invite grants belongs to its domain.
"""

import hashlib
import hmac
from typing import Literal, Protocol

from pydantic import SecretStr

from asterism.core import config
from asterism.core.exceptions import UnauthorizedException

INVITE_LIFETIME_SECONDS = 14 * 24 * 60 * 60
# No 0/O or 1/I, because codes get read aloud and copied from a board.
CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"

InviteStatus = Literal["unused", "used", "expired", "revoked"]


class InviteRow(Protocol):
    @property
    def redeemed_at(self) -> int | None: ...
    @property
    def revoked_at(self) -> int | None: ...
    @property
    def expires_at(self) -> int: ...


def hash_invite_token(token: str) -> str:
    return hashlib.sha256(token.strip().encode()).hexdigest()


def normalize_code(code: str) -> str:
    """A typed code without its case, spaces and hyphens."""
    return "".join(character for character in code.upper() if character.isalnum())


def require_system_key(candidate: SecretStr) -> None:
    """The check and redeem routes are server-to-server only."""
    if not (
        config.system_key and hmac.compare_digest(candidate.get_secret_value().encode(), config.system_key.encode())
    ):
        raise UnauthorizedException()


def invite_status(row: InviteRow, now: int) -> InviteStatus:
    if row.redeemed_at is not None:
        return "used"
    if row.revoked_at is not None:
        return "revoked"
    if row.expires_at <= now:
        return "expired"
    return "unused"
