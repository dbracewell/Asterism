"""Wire schemas for account invites. Only the create response holds a code."""

import uuid
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, SecretStr, StringConstraints

from .models import MAX_LABEL_LENGTH

# Admin follows the sign-in role and custom groups are set after sign-up (ADR-0087).
InviteGroup = Literal["student", "educator"]
InviteCode = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=64)]


class AccountInviteCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    label: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=MAX_LABEL_LENGTH)] = Field(
        description="Who the invite is for; a reminder, not a check on who uses it"
    )
    group: InviteGroup


class CreatedAccountInvite(BaseModel):
    """Returned once, at creation. The code is not stored and can't be shown again."""

    id: uuid.UUID
    label: str
    group: InviteGroup
    code: str
    expires_at: int


class AccountInvite(BaseModel):
    """An administrator's view of an invite, without its code."""

    id: uuid.UUID
    label: str
    group: InviteGroup
    status: Literal["unused", "used", "expired", "revoked", "inactive"] = Field(
        description="inactive: unused, but whoever made it is no longer an active administrator"
    )
    expires_at: int
    created_at: int
    redeemed_at: int | None
    redeemed_name: str | None = Field(
        description="The live name of who used it, or their signup name if the account is gone"
    )


class AccountInvitePage(BaseModel):
    items: list[AccountInvite]
    total: int
    page: int
    page_size: int


class AccountInviteCheckRequest(BaseModel):
    """Server-to-server: sign-up asks whether a code can be used before creating an account."""

    model_config = ConfigDict(extra="forbid")

    code: InviteCode
    system_key: SecretStr


class AccountInviteRedeemRequest(BaseModel):
    """Server-to-server: provision a just-created account through an invite."""

    model_config = ConfigDict(extra="forbid")

    code: InviteCode
    user_id: Annotated[str, StringConstraints(min_length=1, max_length=255)]
    display_name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=255)]
    email: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=320)]
    system_key: SecretStr
