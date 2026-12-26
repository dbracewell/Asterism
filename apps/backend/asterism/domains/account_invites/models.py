"""SQLAlchemy model for account invites (ADR-0087)."""

from sqlalchemy import CheckConstraint, ForeignKey, Index, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from asterism.db.base_model import Base
from asterism.db.mixins import TimestampMixin, UuidPrimaryKeyMixin

MAX_LABEL_LENGTH = 80


class AccountInviteModel(Base, UuidPrimaryKeyMixin, TimestampMixin):
    """A single-use code that creates one account in the Student or Educator group.

    Only a hash of the code is stored; the administrator sees it once. A claim is
    a conditional update, so exactly one sign-up can use an invite.
    """

    __tablename__ = "account_invites"

    # Null once that administrator is deleted, which also stops the code working.
    created_by: Mapped[str | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    code_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    # Who the administrator made it for; not proof of who used it.
    label: Mapped[str] = mapped_column(String(MAX_LABEL_LENGTH), nullable=False)
    group_id: Mapped[str] = mapped_column(String(32), nullable=False)
    expires_at: Mapped[int] = mapped_column(nullable=False)
    revoked_at: Mapped[int | None] = mapped_column(nullable=True)
    redeemed_at: Mapped[int | None] = mapped_column(nullable=True)
    # Null again when the account is later deleted; ``redeemed_at`` keeps it used.
    redeemed_by: Mapped[str | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    # The sign-up name; shown only once the account is gone (``redeemed_by`` NULL).
    redeemed_name: Mapped[str | None] = mapped_column(Text, nullable=True)

    __table_args__ = (
        UniqueConstraint("code_hash", name="uq_account_invites_code_hash"),
        CheckConstraint("group_id IN ('student', 'educator')", name="ck_account_invites_group"),
        CheckConstraint("length(trim(label)) > 0", name="ck_account_invites_label"),
        CheckConstraint("(redeemed_at IS NULL) = (redeemed_name IS NULL)", name="ck_account_invites_redeemed_together"),
        Index("idx_account_invites_created", "created_at"),
    )
