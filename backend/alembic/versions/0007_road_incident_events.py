"""Add Road Intelligence Kafka event fields to incidents table

Revision ID: 0007_road_incident_events
Revises: 0006_last_telemetry_timestamp
Create Date: 2026-11-29 14:25:00.000000

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa


revision: str = '0007_road_incident_events'
down_revision: Union[str, None] = '0006_last_telemetry_timestamp'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute(sa.text("SET lock_timeout = '15s';"))

    op.add_column('incidents', sa.Column('event_id', sa.Uuid(), nullable=True))
    op.add_column('incidents', sa.Column('cleared_event_id', sa.Uuid(), nullable=True))
    op.add_column('incidents', sa.Column('affected_vehicles', sa.JSON(), nullable=False, server_default='[]'))
    op.add_column('incidents', sa.Column('affected_vehicle_count', sa.Integer(), nullable=False, server_default='0'))
    op.add_column('incidents', sa.Column('occurred_at', sa.DateTime(timezone=True), nullable=True))
    op.add_column('incidents', sa.Column('published_at', sa.DateTime(timezone=True), nullable=True))
    op.add_column('incidents', sa.Column('cleared_at', sa.DateTime(timezone=True), nullable=True))
    op.add_column('incidents', sa.Column('cleared_reason', sa.Text(), nullable=True))
    op.add_column('incidents', sa.Column('cleared_by', sa.String(length=100), nullable=True))

    op.create_unique_constraint('uq_incidents_event_id', 'incidents', ['event_id'])
    op.create_unique_constraint('uq_incidents_cleared_event_id', 'incidents', ['cleared_event_id'])
    op.create_index('idx_incidents_created_at', 'incidents', ['created_at'])
    op.create_index('idx_incidents_occurred_at', 'incidents', ['occurred_at'])

    op.execute(sa.text("RESET lock_timeout;"))


def downgrade() -> None:
    op.drop_index('idx_incidents_occurred_at', table_name='incidents')
    op.drop_index('idx_incidents_created_at', table_name='incidents')
    op.drop_constraint('uq_incidents_cleared_event_id', 'incidents', type_='unique')
    op.drop_constraint('uq_incidents_event_id', 'incidents', type_='unique')
    op.drop_column('incidents', 'cleared_by')
    op.drop_column('incidents', 'cleared_reason')
    op.drop_column('incidents', 'cleared_at')
    op.drop_column('incidents', 'published_at')
    op.drop_column('incidents', 'occurred_at')
    op.drop_column('incidents', 'affected_vehicle_count')
    op.drop_column('incidents', 'affected_vehicles')
    op.drop_column('incidents', 'cleared_event_id')
    op.drop_column('incidents', 'event_id')
