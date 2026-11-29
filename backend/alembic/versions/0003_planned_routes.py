"""Planned routes and dynamic route proposals schema

Revision ID: 0003_planned_routes
Revises: 0002_road_incidents
Create Date: 2026-11-25 23:20:00.000000

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = '0003_planned_routes'
down_revision: Union[str, None] = '0002_road_incidents'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # 1. Create planned_routes table
    op.create_table(
        'planned_routes',
        sa.Column('id', sa.Uuid(), nullable=False),
        sa.Column('vehicle_id', sa.String(length=50), nullable=False),
        sa.Column('shipment_id', sa.String(length=100), nullable=True),
        sa.Column('origin', sa.JSON(), nullable=False),
        sa.Column('destination', sa.JSON(), nullable=False),
        sa.Column('route_coordinates', sa.JSON(), nullable=False),
        sa.Column('scheduled_departure', sa.DateTime(timezone=True), nullable=True),
        sa.Column('scheduled_eta', sa.DateTime(timezone=True), nullable=True),
        sa.Column('sla_deadline', sa.DateTime(timezone=True), nullable=True),
        sa.Column('distance_meters', sa.Float(), nullable=False, server_default='0.0'),
        sa.Column('estimated_duration_seconds', sa.Float(), nullable=False, server_default='0.0'),
        sa.Column('source', sa.String(length=50), nullable=False, server_default='tomtom'),
        sa.Column('status', sa.String(length=30), nullable=False, server_default='ACTIVE'),
        sa.Column('version', sa.Integer(), nullable=False, server_default='1'),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('idx_planned_routes_vehicle_status', 'planned_routes', ['vehicle_id', 'status'])
    op.create_index('idx_planned_routes_created', 'planned_routes', ['created_at'])
    op.create_index('ix_planned_routes_vehicle_id', 'planned_routes', ['vehicle_id'])
    op.create_index('ix_planned_routes_shipment_id', 'planned_routes', ['shipment_id'])
    op.create_index('ix_planned_routes_status', 'planned_routes', ['status'])

    # 2. Create route_proposals table
    op.create_table(
        'route_proposals',
        sa.Column('id', sa.Uuid(), nullable=False),
        sa.Column('vehicle_id', sa.String(length=50), nullable=False),
        sa.Column('incident_id', sa.Uuid(), nullable=True),
        sa.Column('original_route_id', sa.Uuid(), nullable=True),
        sa.Column('route_coordinates', sa.JSON(), nullable=False),
        sa.Column('distance_meters', sa.Float(), nullable=False),
        sa.Column('estimated_duration_seconds', sa.Float(), nullable=False),
        sa.Column('traffic_delay_seconds', sa.Float(), nullable=False, server_default='0.0'),
        sa.Column('delta_distance_meters', sa.Float(), nullable=False, server_default='0.0'),
        sa.Column('delta_duration_seconds', sa.Float(), nullable=False, server_default='0.0'),
        sa.Column('estimated_arrival', sa.DateTime(timezone=True), nullable=True),
        sa.Column('sla_impact', sa.String(length=20), nullable=False, server_default='NONE'),
        sa.Column('incident_intersection_status', sa.String(length=30), nullable=False, server_default='CLEAR'),
        sa.Column('vehicle_restriction_status', sa.String(length=30), nullable=False, server_default='VALID'),
        sa.Column('recommendation_score', sa.Float(), nullable=False, server_default='100.0'),
        sa.Column('explanation', sa.Text(), nullable=False),
        sa.Column('status', sa.String(length=30), nullable=False, server_default='PROPOSED'),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('idx_route_proposals_veh_inc', 'route_proposals', ['vehicle_id', 'incident_id'])
    op.create_index('idx_route_proposals_score', 'route_proposals', ['recommendation_score'])
    op.create_index('ix_route_proposals_vehicle_id', 'route_proposals', ['vehicle_id'])
    op.create_index('ix_route_proposals_status', 'route_proposals', ['status'])


def downgrade() -> None:
    op.drop_table('route_proposals')
    op.drop_table('planned_routes')
