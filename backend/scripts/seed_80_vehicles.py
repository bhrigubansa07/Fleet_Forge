"""
CLI runner for FleetForge 80-vehicle fleet expansion seed.
Executes seed_expansion_vehicles in an isolated async transaction.
"""
import asyncio
import json
import os
import sys

sys.path.insert(0, os.path.abspath("backend"))

from dotenv import load_dotenv
load_dotenv("backend/.env")

from sqlalchemy import select, func
from app.core.database import async_session_maker
from app.modules.fleet.models import Vehicle
from app.modules.fleet.seed import seed_expansion_vehicles


async def main():
    print("=== FLEETFORGE: 80-VEHICLE REGISTRY EXPANSION SEED ===")
    
    async with async_session_maker() as session:
        async with session.begin():
            # Check pre-seed count
            pre_count = (await session.execute(select(func.count(Vehicle.id)))).scalar_one()
            print(f"Pre-seed vehicle count in database: {pre_count}")

            # Run idempotent seed
            result = await seed_expansion_vehicles(session)
            print("Seed execution summary:")
            print(f"  Total expansion definitions: {result['definitions_count']}")
            print(f"  Newly created vehicles:      {result['created_count']}")
            print(f"  Existing skipped vehicles:   {result['skipped_count']}")
            print(f"  Total registered vehicles:   {result['total_vehicles_registered']}")

        # Verify post-seed state
        post_count = (await session.execute(select(func.count(Vehicle.id)))).scalar_one()
        print(f"Post-seed confirmed vehicle count:  {post_count}")

    print("\nVehicle seed completed successfully.")

if __name__ == "__main__":
    asyncio.run(main())
