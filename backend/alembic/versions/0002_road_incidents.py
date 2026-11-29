"""Road incidents, domain incidents, and incident timeline migration

Revision ID: 0002_road_incidents
Revises: 0001_initial_fleet_and_telemetry
Create Date: 2026-11-25 22:30:00.000000

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = '0002_road_incidents'
down_revision: Union[str, None] = '0001_initial_fleet_and_telemetry'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # 1. Create road_incidents table (external provider cache/mirror)
    op.create_table(
        'road_incidents',
        sa.Column('id', sa.Uuid(), nullable=False),
        sa.Column('provider', sa.String(length=50), nullable=False),
        sa.Column('provider_incident_id', sa.String(length=100), nullable=False),
        sa.Column('incident_type', sa.String(length=50), nullable=False),
        sa.Column('severity', sa.String(length=20), nullable=False),
        sa.Column('status', sa.String(length=20), nullable=False, server_default='ACTIVE'),
        sa.Column('original_category', sa.String(length=50), nullable=False),
        sa.Column('description', sa.Text(), nullable=False),
        sa.Column('geometry', sa.JSON(), nullable=False),
        sa.Column('affected_road_numbers', sa.JSON(), nullable=False, server_default='[]'),
        sa.Column('delay_seconds', sa.Integer(), nullable=True),
        sa.Column('length_meters', sa.Float(), nullable=True),
        sa.Column('magnitude_of_delay', sa.String(length=30), nullable=True),
        sa.Column('start_time', sa.DateTime(timezone=True), nullable=True),
        sa.Column('end_time', sa.DateTime(timezone=True), nullable=True),
        sa.Column('last_report_time', sa.DateTime(timezone=True), nullable=True),
        sa.Column('data_freshness', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column('confidence', sa.Float(), nullable=True, server_default='1.0'),
        sa.Column('missed_poll_cycles', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('provider', 'provider_incident_id', name='uq_road_incidents_provider_id'),
    )
    op.create_index('idx_road_incidents_status', 'road_incidents', ['status'])
    op.create_index('idx_road_incidents_type', 'road_incidents', ['incident_type'])
    op.create_index('idx_road_incidents_freshness', 'road_incidents', ['data_freshness'])
    op.create_index('idx_road_incidents_provider', 'road_incidents', ['provider', 'provider_incident_id'])

    # 2. Create authoritative incidents table (Module 3)
    op.create_table(
        'incidents',
        sa.Column('id', sa.Uuid(), nullable=False),
        sa.Column('incident_type', sa.String(length=50), nullable=False),
        sa.Column('severity', sa.String(length=20), nullable=False),
        sa.Column('status', sa.String(length=20), nullable=False, server_default='ACTIVE'),
        sa.Column('title', sa.String(length=255), nullable=False),
        sa.Column('description', sa.Text(), nullable=False),
        sa.Column('location', sa.JSON(), nullable=False),
        sa.Column('latitude', sa.Float(), nullable=False),
        sa.Column('longitude', sa.Float(), nullable=False),
        sa.Column('radius_meters', sa.Float(), nullable=False, server_default='100.0'),
        sa.Column('affected_roads', sa.JSON(), nullable=False, server_default='[]'),
        sa.Column('source', sa.String(length=50), nullable=False, server_default='manual'),
        sa.Column('provider_incident_id', sa.String(length=100), nullable=True),
        sa.Column('delay_seconds', sa.Integer(), nullable=True),
        sa.Column('source_data', sa.JSON(), nullable=False, server_default='{}'),
        sa.Column('acknowledged_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('acknowledged_by', sa.String(length=100), nullable=True),
        sa.Column('resolved_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('resolved_by', sa.String(length=100), nullable=True),
        sa.Column('resolution_notes', sa.Text(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('idx_incidents_status', 'incidents', ['status'])
    op.create_index('idx_incidents_severity', 'incidents', ['severity'])
    op.create_index('idx_incidents_type', 'incidents', ['incident_type'])
    op.create_index('idx_incidents_coords', 'incidents', ['latitude', 'longitude'])
    op.create_index('idx_incidents_source_provider', 'incidents', ['source', 'provider_incident_id'])

    # 3. Create incident_timeline table
    op.create_table(
        'incident_timeline',
        sa.Column('id', sa.Uuid(), nullable=False),
        sa.Column('incident_id', sa.Uuid(), nullable=False),
        sa.Column('event_type', sa.String(length=50), nullable=False),
        sa.Column('actor', sa.String(length=100), nullable=False, server_default='system'),
        sa.Column('message', sa.Text(), nullable=False),
        sa.Column('metadata_json', sa.JSON(), nullable=False, server_default='{}'),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(['incident_id'], ['incidents.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('idx_timeline_incident_id', 'incident_timeline', ['incident_id'])
    op.create_index('idx_timeline_created_at', 'incident_timeline', ['created_at'])


def downgrade() -> None:
    op.drop_table('incident_timeline')
    op.drop_table('incidents')
    op.drop_table('road_incidents')
