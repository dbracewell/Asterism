"""Invite codes for new students and educators (US-143.1)

Revision ID: 7c1e4f9a2d63
Revises: 9be2d4a01c7f
Create Date: 2026-12-25

Forward-only (ADR-0069): there is no downgrade. Adds an empty account_invites
table (ADR-0087): single-use codes, stored as hashes, that an administrator
gives a new student or educator. Existing data is untouched.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "7c1e4f9a2d63"
down_revision: str | None = "9be2d4a01c7f"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "account_invites",
        sa.Column("created_by", sa.String(), nullable=True),
        sa.Column("code_hash", sa.String(length=64), nullable=False),
        sa.Column("label", sa.String(length=80), nullable=False),
        sa.Column("group_id", sa.String(length=32), nullable=False),
        sa.Column("expires_at", sa.Integer(), nullable=False),
        sa.Column("revoked_at", sa.Integer(), nullable=True),
        sa.Column("redeemed_at", sa.Integer(), nullable=True),
        sa.Column("redeemed_by", sa.String(), nullable=True),
        sa.Column("redeemed_name", sa.Text(), nullable=True),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.Integer(), nullable=False),
        sa.Column("updated_at", sa.Integer(), nullable=False),
        sa.CheckConstraint("group_id IN ('student', 'educator')", name="ck_account_invites_group"),
        sa.CheckConstraint("length(trim(label)) > 0", name="ck_account_invites_label"),
        sa.CheckConstraint(
            "(redeemed_at IS NULL) = (redeemed_name IS NULL)", name="ck_account_invites_redeemed_together"
        ),
        sa.ForeignKeyConstraint(["created_by"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["redeemed_by"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("code_hash", name="uq_account_invites_code_hash"),
    )
    op.create_index("idx_account_invites_created", "account_invites", ["created_at"], unique=False)
