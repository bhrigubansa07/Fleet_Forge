"""
FleetForge — 80-Vehicle Fleet Expansion Seed Module.
Generates and idempotently seeds 75 additional commercial vehicles (FF-606 through FF-680).
"""
import logging
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Tuple
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.fleet.models import Vehicle
from app.modules.fleet.schemas import VehicleStatus

logger = logging.getLogger("fleetforge.fleet.seed")

# 9 commercial vehicle specifications across Heavy Commercial and Medium Duty / Delivery
EXPANSION_FLEET_MODELS: List[Dict[str, str]] = [
    # Heavy Commercial
    {"make": "Volvo", "model": "VNL 860", "vehicle_type": "Heavy Commercial"},
    {"make": "Freightliner", "model": "Cascadia", "vehicle_type": "Heavy Commercial"},
    {"make": "Kenworth", "model": "T680", "vehicle_type": "Heavy Commercial"},
    {"make": "Peterbilt", "model": "579", "vehicle_type": "Heavy Commercial"},
    {"make": "Tata", "model": "Signa 4825", "vehicle_type": "Heavy Commercial"},
    # Medium Duty / Delivery
    {"make": "Ford", "model": "E-Transit", "vehicle_type": "Delivery Van"},
    {"make": "Mercedes-Benz", "model": "Sprinter", "vehicle_type": "Cargo Van"},
    {"make": "Isuzu", "model": "NPR", "vehicle_type": "Medium Duty"},
    {"make": "Freightliner", "model": "M2", "vehicle_type": "Medium Duty"},
]

# 5 regional depot hubs matching existing operating corridors in India
DEPOT_HUBS: List[Tuple[float, float]] = [
    (12.9716, 77.5946),  # Bangalore / Mysore Corridor
    (12.9141, 74.8560),  # Mangalore Coastal Corridor
    (17.3850, 78.4867),  # Hyderabad Central Corridor
    (18.5204, 73.8567),  # Pune / Western Corridor
    (28.3600, 79.4200),  # Bareilly / Northern Corridor
]


def generate_expansion_vehicle_definitions() -> List[Dict[str, Any]]:
    """
    Deterministically generates the 75 additional vehicle definitions (FF-606 to FF-680).
    Maps simulator asset codes TRUCK_006 through TRUCK_080.
    """
    vehicles: List[Dict[str, Any]] = []

    for i in range(6, 81):
        idx = i - 6
        vehicle_id = f"FF-{600 + i}"
        registration_number = f"CA-{600 + i}-FF"
        model_spec = EXPANSION_FLEET_MODELS[idx % len(EXPANSION_FLEET_MODELS)]
        hub_lat, hub_lon = DEPOT_HUBS[idx % len(DEPOT_HUBS)]

        # Deterministic micro-depot bay offset so parking bays are distinct
        bay_lat = round(hub_lat + (((idx % 5) - 2) * 0.003), 6)
        bay_lon = round(hub_lon + ((((idx // 5) % 5) - 2) * 0.003), 6)

        vehicles.append({
            "simulator_asset_id": f"TRUCK_{i:03d}",
            "vehicle_id": vehicle_id,
            "registration_number": registration_number,
            "make": model_spec["make"],
            "model": model_spec["model"],
            "vehicle_type": model_spec["vehicle_type"],
            "status": VehicleStatus.IDLE,
            "current_speed": 0.0,
            "heading": 0.0,
            "latitude": bay_lat,
            "longitude": bay_lon,
            "assigned_driver": None,
            "assigned_delivery": None,
            "last_telemetry_timestamp": None,
        })

    return vehicles


async def seed_expansion_vehicles(session: AsyncSession) -> Dict[str, Any]:
    """
    Idempotently seeds the 75 additional vehicles into the vehicles table.

    Guarantees:
    - Never overwrites existing vehicle identity, status, or telemetry state.
    - Prevents duplicate insertion if executed multiple times.
    - Fails clearly if a vehicle_id or registration_number conflicts with a different entity.
    """
    definitions = generate_expansion_vehicle_definitions()

    # Query all existing vehicles
    stmt = select(Vehicle.vehicle_id, Vehicle.registration_number)
    result = await session.execute(stmt)
    existing_rows = result.fetchall()
    
    existing_ids = {r[0]: r[1] for r in existing_rows}
    existing_regs = {r[1]: r[0] for r in existing_rows}

    created_ids: List[str] = []
    skipped_ids: List[str] = []

    now = datetime.now(timezone.utc)

    for item in definitions:
        vid = item["vehicle_id"]
        reg = item["registration_number"]

        # 1. Check if vehicle_id already exists
        if vid in existing_ids:
            actual_reg = existing_ids[vid]
            if actual_reg != reg:
                raise ValueError(
                    f"Integrity conflict: Vehicle '{vid}' already exists with registration '{actual_reg}' "
                    f"(expected '{reg}')."
                )
            skipped_ids.append(vid)
            continue

        # 2. Check if registration_number already exists under a different vehicle_id
        if reg in existing_regs:
            actual_vid = existing_regs[reg]
            raise ValueError(
                f"Integrity conflict: Registration '{reg}' is already assigned to vehicle '{actual_vid}' "
                f"(cannot register '{vid}')."
            )

        # 3. Create new Vehicle entity
        new_vehicle = Vehicle(
            id=uuid.uuid4(),
            vehicle_id=vid,
            vehicle_type=item["vehicle_type"],
            registration_number=reg,
            make=item["make"],
            model=item["model"],
            status=item["status"],
            current_speed=item["current_speed"],
            latitude=item["latitude"],
            longitude=item["longitude"],
            heading=item["heading"],
            assigned_driver=item["assigned_driver"],
            assigned_delivery=item["assigned_delivery"],
            last_telemetry_timestamp=None,
            created_at=now,
            updated_at=now,
        )
        session.add(new_vehicle)
        created_ids.append(vid)

    if created_ids:
        await session.flush()
        logger.info("Successfully flushed %d new vehicle records to database.", len(created_ids))

    return {
        "definitions_count": len(definitions),
        "created_count": len(created_ids),
        "skipped_count": len(skipped_ids),
        "created_vehicle_ids": created_ids,
        "skipped_vehicle_ids": skipped_ids,
        "total_vehicles_registered": len(existing_ids) + len(created_ids),
    }
