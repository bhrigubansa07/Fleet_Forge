"""Add last_telemetry_timestamp to vehicles with backfill

Revision ID: 0006_last_telemetry_timestamp
Revises: 0005_fuel_tyre_telemetry
Create Date: 2026-11-28 17:25:00.000000

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic (must be <= 32 chars for alembic_version)
revision: str = '0006_last_telemetry_timestamp'
down_revision: Union[str, None] = '0005_fuel_tyre_telemetry'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Set lock_timeout to prevent indefinite lock queueing
    op.execute(sa.text("SET lock_timeout = '15s';"))

    # 1. Add nullable last_telemetry_timestamp column to vehicles
    op.add_column(
        'vehicles',
        sa.Column('last_telemetry_timestamp', sa.DateTime(timezone=True), nullable=True)
    )

    # 2. Create index on last_telemetry_timestamp
    op.create_index(
        'ix_vehicles_last_telemetry_timestamp',
        'vehicles',
        ['last_telemetry_timestamp']
    )

    # 3. Backfill last_telemetry_timestamp using maximum telemetry timestamp per vehicle
    # Safeguard: Never overwrite newer timestamp with an older one
    op.execute(sa.text("""
        UPDATE vehicles v
        SET last_telemetry_timestamp = sub.max_ts
        FROM (
            SELECT vehicle_id, MAX(timestamp) AS max_ts
            FROM telemetry_events
            GROUP BY vehicle_id
        ) sub
        WHERE v.vehicle_id = sub.vehicle_id
          AND (v.last_telemetry_timestamp IS NULL OR sub.max_ts > v.last_telemetry_timestamp);
    """))

    # Reset lock_timeout to database default
    op.execute(sa.text("RESET lock_timeout;"))


def downgrade() -> None:
    op.drop_index('ix_vehicles_last_telemetry_timestamp', table_name='vehicles')
    op.drop_column('vehicles', 'last_telemetry_timestamp')
