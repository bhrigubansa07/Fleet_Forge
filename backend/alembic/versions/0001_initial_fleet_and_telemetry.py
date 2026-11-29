"""Initial Fleet and Telemetry schema

Revision ID: 0001_initial_fleet_and_telemetry
Revises: 
Create Date: 2026-11-25 21:55:00.000000

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = '0001_initial_fleet_and_telemetry'
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # 1. Create vehicles table
    op.create_table(
        'vehicles',
        sa.Column('id', sa.Uuid(), nullable=False),
        sa.Column('vehicle_id', sa.String(length=30), nullable=False),
        sa.Column('vehicle_type', sa.String(length=50), nullable=False),
        sa.Column('registration_number', sa.String(length=50), nullable=False),
        sa.Column('make', sa.String(length=50), nullable=False),
        sa.Column('model', sa.String(length=50), nullable=False),
        sa.Column('status', sa.Enum('MOVING', 'STOPPED', 'IDLE', 'WARNING', 'CRITICAL', 'MAINTENANCE', name='vehiclestatus', native_enum=False, length=20), nullable=False),
        sa.Column('current_speed', sa.Float(), nullable=False, server_default='0.0'),
        sa.Column('latitude', sa.Float(), nullable=True),
        sa.Column('longitude', sa.Float(), nullable=True),
        sa.Column('heading', sa.Float(), nullable=False, server_default='0.0'),
        sa.Column('assigned_driver', sa.String(length=100), nullable=True),
        sa.Column('assigned_delivery', sa.String(length=100), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('vehicle_id'),
        sa.UniqueConstraint('registration_number'),
    )
    op.create_index('idx_vehicles_coords', 'vehicles', ['latitude', 'longitude'])
    op.create_index('idx_vehicles_status_speed', 'vehicles', ['status', 'current_speed'])
    op.create_index('ix_vehicles_vehicle_id', 'vehicles', ['vehicle_id'])
    op.create_index('ix_vehicles_registration_number', 'vehicles', ['registration_number'])
    op.create_index('ix_vehicles_status', 'vehicles', ['status'])

    # 2. Create telemetry_events table
    op.create_table(
        'telemetry_events',
        sa.Column('id', sa.Uuid(), nullable=False),
        sa.Column('event_id', sa.Uuid(), nullable=False),
        sa.Column('vehicle_id', sa.String(length=30), nullable=False),
        sa.Column('timestamp', sa.DateTime(timezone=True), nullable=False),
        sa.Column('latitude', sa.Float(), nullable=False),
        sa.Column('longitude', sa.Float(), nullable=False),
        sa.Column('speed_kmh', sa.Float(), nullable=False),
        sa.Column('heading', sa.Float(), nullable=False),
        sa.Column('battery_soc', sa.Float(), nullable=True),
        sa.Column('fuel_level', sa.Float(), nullable=True),
        sa.Column('engine_temperature_c', sa.Float(), nullable=True),
        sa.Column('tire_pressure_psi', sa.Float(), nullable=True),
        sa.Column('anomaly_score', sa.Float(), nullable=False, server_default='0.0'),
        sa.Column('raw_payload', sa.JSON(), nullable=False, server_default='{}'),
        sa.Column('source', sa.String(length=50), nullable=False, server_default='simulated-edge'),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('event_id', name='uq_telemetry_event_id'),
        sa.UniqueConstraint('vehicle_id', 'timestamp', name='uq_telemetry_vehicle_timestamp'),
    )
    op.create_index('idx_telemetry_vehicle_time', 'telemetry_events', ['vehicle_id', 'timestamp'])
    op.create_index('ix_telemetry_events_event_id', 'telemetry_events', ['event_id'])
    op.create_index('ix_telemetry_events_vehicle_id', 'telemetry_events', ['vehicle_id'])
    op.create_index('ix_telemetry_events_timestamp', 'telemetry_events', ['timestamp'])


def downgrade() -> None:
    op.drop_table('telemetry_events')
    op.drop_table('vehicles')
