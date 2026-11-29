"""Actions and verification schema

Revision ID: 0004_actions_and_verifications
Revises: 0003_planned_routes
Create Date: 2026-11-25 23:25:00.000000

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = '0004_actions_and_verifications'
down_revision: Union[str, None] = '0003_planned_routes'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # 1. Create actions table
    op.create_table(
        'actions',
        sa.Column('id', sa.Uuid(), nullable=False),
        sa.Column('vehicle_id', sa.String(length=50), nullable=False),
        sa.Column('incident_id', sa.Uuid(), nullable=True),
        sa.Column('shipment_id', sa.String(length=100), nullable=True),
        sa.Column('proposal_id', sa.Uuid(), nullable=True),
        sa.Column('action_type', sa.String(length=50), nullable=False),
        sa.Column('status', sa.String(length=30), nullable=False, server_default='PROPOSED'),
        sa.Column('autonomy_level', sa.String(length=20), nullable=False, server_default='LEVEL_1'),
        sa.Column('approval_required', sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column('execution_mode', sa.String(length=30), nullable=False, server_default='SIMULATED'),
        sa.Column('reason', sa.Text(), nullable=False),
        sa.Column('policy_applied', sa.String(length=100), nullable=False),
        sa.Column('payload', sa.JSON(), nullable=False, server_default='{}'),
        sa.Column('approved_by', sa.String(length=100), nullable=True),
        sa.Column('approved_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('dispatched_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('acknowledged_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('verified_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('failure_details', sa.Text(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('idx_actions_vehicle_status', 'actions', ['vehicle_id', 'status'])
    op.create_index('idx_actions_incident_status', 'actions', ['incident_id', 'status'])
    op.create_index('idx_actions_created', 'actions', ['created_at'])
    op.create_index('ix_actions_vehicle_id', 'actions', ['vehicle_id'])
    op.create_index('ix_actions_status', 'actions', ['status'])

    # 2. Create action_verifications table
    op.create_table(
        'action_verifications',
        sa.Column('id', sa.Uuid(), nullable=False),
        sa.Column('action_id', sa.Uuid(), nullable=False),
        sa.Column('vehicle_id', sa.String(length=50), nullable=False),
        sa.Column('action_type', sa.String(length=50), nullable=False),
        sa.Column('status', sa.String(length=30), nullable=False, server_default='PENDING'),
        sa.Column('expected_outcome', sa.Text(), nullable=False),
        sa.Column('observed_state', sa.JSON(), nullable=False, server_default='{}'),
        sa.Column('evidence', sa.JSON(), nullable=False, server_default='{}'),
        sa.Column('failure_reason', sa.Text(), nullable=True),
        sa.Column('retry_count', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('verified_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('idx_verifications_vehicle_status', 'action_verifications', ['vehicle_id', 'status'])
    op.create_index('idx_verifications_created', 'action_verifications', ['created_at'])
    op.create_index('ix_action_verifications_action_id', 'action_verifications', ['action_id'])
    op.create_index('ix_action_verifications_vehicle_id', 'action_verifications', ['vehicle_id'])
    op.create_index('ix_action_verifications_status', 'action_verifications', ['status'])


def downgrade() -> None:
    op.drop_table('action_verifications')
    op.drop_table('actions')
