import asyncio
import math
import os
import sys
import uuid
from datetime import datetime, timedelta, timezone

backend_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if backend_dir not in sys.path:
    sys.path.insert(0, backend_dir)

from dotenv import load_dotenv
load_dotenv(os.path.join(backend_dir, ".env"))

from app.core.database import async_session_maker, engine
from app.modules.fleet.repository import SQLAlchemyFleetRepository
from app.modules.routing.models import PlannedRoute
from app.modules.routing.repository import SQLAlchemyRouteRepository


async def seed_routes():
    async with async_session_maker() as session:
        fleet_repo = SQLAlchemyFleetRepository(session)
        route_repo = SQLAlchemyRouteRepository(session)

        vehicles, _ = await fleet_repo.list_vehicles(limit=500)
        created = 0
        skipped = 0
        now_utc = datetime.now(timezone.utc)

        for v in vehicles:
            if v.latitude is None or v.longitude is None:
                skipped += 1
                continue
            existing = await route_repo.get_active_route(v.vehicle_id)
            if existing is not None:
                skipped += 1
                continue

            # Build a 5-point corridor route ~10km ahead along vehicle's heading
            heading_rad = math.radians(float(v.heading or 0.0))
            d_lat_total = 0.09 * math.cos(heading_rad)
            d_lon_total = 0.09 * math.sin(heading_rad)

            coords = []
            for step in range(5):
                frac = step / 4.0
                lat = round(float(v.latitude) + d_lat_total * frac, 6)
                lon = round(float(v.longitude) + d_lon_total * frac, 6)
                coords.append([lon, lat])

            route = PlannedRoute(
                id=uuid.uuid4(),
                vehicle_id=v.vehicle_id,
                shipment_id=v.assigned_delivery,
                origin={"type": "Point", "coordinates": coords[0]},
                destination={"type": "Point", "coordinates": coords[-1]},
                route_coordinates=coords,
                scheduled_departure=now_utc,
                scheduled_eta=now_utc + timedelta(minutes=12),
                sla_deadline=now_utc + timedelta(minutes=25),
                distance_meters=10000.0,
                estimated_duration_seconds=720.0,
                source="fleetforge_corridor_init",
                status="ACTIVE",
                version=1,
                created_at=now_utc,
                updated_at=now_utc,
            )
            await route_repo.save_route(route)
            created += 1

        await session.commit()
        print(f"SEED_PLANNED_ROUTES: created={created}, skipped={skipped}, total_vehicles={len(vehicles)}")

    await engine.dispose()


if __name__ == "__main__":
    asyncio.run(seed_routes())
