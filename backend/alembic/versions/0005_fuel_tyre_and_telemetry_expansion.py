"""Fuel, Tyre Intelligence and Telemetry expansion schema

Revision ID: 0005_fuel_tyre_telemetry
Revises: 0004_actions_and_verifications
Create Date: 2026-11-28 03:00:00.000000

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = '0005_fuel_tyre_telemetry'
down_revision: Union[str, None] = '0004_actions_and_verifications'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # 1. Expand telemetry_events table
    op.add_column('telemetry_events', sa.Column('tyre_pressure_front_psi', sa.Float(), nullable=True))
    op.add_column('telemetry_events', sa.Column('tyre_pressure_rear_psi', sa.Float(), nullable=True))
    op.add_column('telemetry_events', sa.Column('fuel_consumption_lph', sa.Float(), nullable=True))
    op.add_column('telemetry_events', sa.Column('odometer_km', sa.Float(), nullable=True))
    op.add_column('telemetry_events', sa.Column('trip_distance_km', sa.Float(), nullable=True))
    op.add_column('telemetry_events', sa.Column('coolant_temp_c', sa.Float(), nullable=True))
    op.add_column('telemetry_events', sa.Column('engine_rpm', sa.Integer(), nullable=True))
    op.add_column('telemetry_events', sa.Column('battery_voltage', sa.Float(), nullable=True))

    # 2. Create fuel_records table
    op.create_table(
        'fuel_records',
        sa.Column('id', sa.Uuid(), nullable=False),
        sa.Column('vehicle_id', sa.String(length=50), nullable=False),
        sa.Column('timestamp', sa.DateTime(timezone=True), nullable=False),
        sa.Column('fuel_level_pct', sa.Float(), nullable=False),
        sa.Column('fuel_consumption_lph', sa.Float(), nullable=True),
        sa.Column('fuel_remaining_litres', sa.Float(), nullable=True),
        sa.Column('odometer_km', sa.Float(), nullable=True),
        sa.Column('is_anomaly', sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('idx_fuel_records_vehicle_time', 'fuel_records', ['vehicle_id', 'timestamp'])
    op.create_index('ix_fuel_records_vehicle_id', 'fuel_records', ['vehicle_id'])

    # 3. Create refuelling_events table
    op.create_table(
        'refuelling_events',
        sa.Column('id', sa.Uuid(), nullable=False),
        sa.Column('vehicle_id', sa.String(length=50), nullable=False),
        sa.Column('start_time', sa.DateTime(timezone=True), nullable=False),
        sa.Column('end_time', sa.DateTime(timezone=True), nullable=False),
        sa.Column('start_level_pct', sa.Float(), nullable=False),
        sa.Column('end_level_pct', sa.Float(), nullable=False),
        sa.Column('litres_added', sa.Float(), nullable=False),
        sa.Column('estimated_cost_usd', sa.Float(), nullable=True),
        sa.Column('latitude', sa.Float(), nullable=True),
        sa.Column('longitude', sa.Float(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('idx_refuel_vehicle_start', 'refuelling_events', ['vehicle_id', 'start_time'])
    op.create_index('ix_refuel_vehicle_id', 'refuelling_events', ['vehicle_id'])

    # 4. Create fuel_theft_alerts table
    op.create_table(
        'fuel_theft_alerts',
        sa.Column('id', sa.Uuid(), nullable=False),
        sa.Column('vehicle_id', sa.String(length=50), nullable=False),
        sa.Column('timestamp', sa.DateTime(timezone=True), nullable=False),
        sa.Column('drop_percentage', sa.Float(), nullable=False),
        sa.Column('time_window_seconds', sa.Integer(), nullable=False),
        sa.Column('severity', sa.String(length=20), nullable=False, server_default='CRITICAL'),
        sa.Column('is_engine_running', sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column('resolved', sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('idx_fuel_theft_vehicle_time', 'fuel_theft_alerts', ['vehicle_id', 'timestamp'])
    op.create_index('ix_fuel_theft_vehicle_id', 'fuel_theft_alerts', ['vehicle_id'])

    # 5. Create tyre_records table
    op.create_table(
        'tyre_records',
        sa.Column('id', sa.Uuid(), nullable=False),
        sa.Column('vehicle_id', sa.String(length=50), nullable=False),
        sa.Column('timestamp', sa.DateTime(timezone=True), nullable=False),
        sa.Column('pressure_front_psi', sa.Float(), nullable=False),
        sa.Column('pressure_rear_psi', sa.Float(), nullable=False),
        sa.Column('temperature_c', sa.Float(), nullable=True),
        sa.Column('odometer_km', sa.Float(), nullable=True),
        sa.Column('is_anomaly', sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('idx_tyre_records_vehicle_time', 'tyre_records', ['vehicle_id', 'timestamp'])
    op.create_index('ix_tyre_records_vehicle_id', 'tyre_records', ['vehicle_id'])

    # 6. Create tyre_alerts table
    op.create_table(
        'tyre_alerts',
        sa.Column('id', sa.Uuid(), nullable=False),
        sa.Column('vehicle_id', sa.String(length=50), nullable=False),
        sa.Column('timestamp', sa.DateTime(timezone=True), nullable=False),
        sa.Column('alert_type', sa.String(length=50), nullable=False),
        sa.Column('axle', sa.String(length=20), nullable=False),
        sa.Column('measured_value', sa.Float(), nullable=False),
        sa.Column('threshold_value', sa.Float(), nullable=False),
        sa.Column('severity', sa.String(length=20), nullable=False),
        sa.Column('status', sa.String(length=20), nullable=False, server_default='ACTIVE'),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('idx_tyre_alerts_vehicle_status', 'tyre_alerts', ['vehicle_id', 'status'])
    op.create_index('ix_tyre_alerts_vehicle_id', 'tyre_alerts', ['vehicle_id'])

    # 7. Create tyre_wear_estimates table
    op.create_table(
        'tyre_wear_estimates',
        sa.Column('vehicle_id', sa.String(length=50), nullable=False),
        sa.Column('estimated_tread_depth_mm', sa.Float(), nullable=False),
        sa.Column('wear_percentage', sa.Float(), nullable=False),
        sa.Column('last_service_odometer_km', sa.Float(), nullable=False, server_default='0.0'),
        sa.Column('projected_replacement_date', sa.DateTime(timezone=True), nullable=True),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.PrimaryKeyConstraint('vehicle_id'),
    )


def downgrade() -> None:
    op.drop_table('tyre_wear_estimates')
    op.drop_index('ix_tyre_alerts_vehicle_id', table_name='tyre_alerts')
    op.drop_index('idx_tyre_alerts_vehicle_status', table_name='tyre_alerts')
    op.drop_table('tyre_alerts')
    op.drop_index('ix_tyre_records_vehicle_id', table_name='tyre_records')
    op.drop_index('idx_tyre_records_vehicle_time', table_name='tyre_records')
    op.drop_table('tyre_records')
    op.drop_index('ix_fuel_theft_vehicle_id', table_name='fuel_theft_alerts')
    op.drop_index('idx_fuel_theft_vehicle_time', table_name='fuel_theft_alerts')
    op.drop_table('fuel_theft_alerts')
    op.drop_index('ix_refuel_vehicle_id', table_name='refuelling_events')
    op.drop_index('idx_refuel_vehicle_start', table_name='refuelling_events')
    op.drop_table('refuelling_events')
    op.drop_index('ix_fuel_records_vehicle_id', table_name='fuel_records')
    op.drop_index('idx_fuel_records_vehicle_time', table_name='fuel_records')
    op.drop_table('fuel_records')

    op.drop_column('telemetry_events', 'battery_voltage')
    op.drop_column('telemetry_events', 'engine_rpm')
    op.drop_column('telemetry_events', 'coolant_temp_c')
    op.drop_column('telemetry_events', 'trip_distance_km')
    op.drop_column('telemetry_events', 'odometer_km')
    op.drop_column('telemetry_events', 'fuel_consumption_lph')
    op.drop_column('telemetry_events', 'tyre_pressure_rear_psi')
    op.drop_column('telemetry_events', 'tyre_pressure_front_psi')
