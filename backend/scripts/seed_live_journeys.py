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
from app.modules.fleet.models import Vehicle
from app.modules.routing.models import PlannedRoute
from sqlalchemy import select, update

# Indian Logistics Corridor Named Hubs
LOGISTICS_HUBS = [
    {
        "name": "Nelamangala Logistics Hub, Bengaluru",
        "city": "Bengaluru",
        "lat": 13.0988,
        "lon": 77.3912,
    },
    {
        "name": "Peenya Industrial Terminal, Bengaluru",
        "city": "Bengaluru",
        "lat": 13.0329,
        "lon": 77.5144,
    },
    {
        "name": "Whitefield Inland Cargo Depot, Bengaluru",
        "city": "Bengaluru",
        "lat": 12.9815,
        "lon": 77.7289,
    },
    {
        "name": "Electronic City Fulfillment Center, Bengaluru",
        "city": "Bengaluru",
        "lat": 12.8452,
        "lon": 77.6602,
    },
    {
        "name": "Kempegowda Airport Logistics Park, Devanahalli",
        "city": "Bengaluru",
        "lat": 13.2008,
        "lon": 77.7088,
    },
    {
        "name": "Hosur SIPCOT Industrial Gateway",
        "city": "Hosur",
        "lat": 12.7409,
        "lon": 77.8253,
    },
    {
        "name": "Anantapur Dry Port & Cargo Terminal, NH 44",
        "city": "Anantapur",
        "lat": 14.6819,
        "lon": 77.6006,
    },
    {
        "name": "Kurnool Regional Freight Depot, NH 44",
        "city": "Kurnool",
        "lat": 15.8281,
        "lon": 78.0373,
    },
    {
        "name": "Shamshabad Cargo Terminal, Hyderabad",
        "city": "Hyderabad",
        "lat": 17.2403,
        "lon": 78.4294,
    },
    {
        "name": "Medchal Industrial Logistics Park, Hyderabad",
        "city": "Hyderabad",
        "lat": 17.6297,
        "lon": 78.4812,
    },
]

DRIVER_NAMES = [
    "Rajesh Kumar", "Anand Sharma", "Suresh Patil", "Manjunath Gowda", "Venkatesh Reddy",
    "Ravi Teja", "Mohammed Imran", "Vikram Singh", "Harish Rao", "Gurpreet Singh",
    "Amit Verma", "Pradeep Nair", "Karthik Subramanian", "Deepak Yadav", "Santosh Hegde",
    "Manoj Tiwari", "Ganesh Murthy", "Arjun Prasad", "Sunil Joshi", "Balaji Naidu",
    "Dinesh Chawla", "Ramesh Babu", "Mahesh Deshmukh", "Naveen Kumar", "Praveen Shetty",
    "Rohan Kulkarni", "Satish Patel", "Sanjay Chauhan", "Ashok Rathore", "Kishore Iyer",
    "Subhash Meena", "Vinod Pandey", "Hemant Kadam", "Devendra Sahu", "Jagdish Khatri",
    "Raghavendra Rao", "Shankar Das", "Prakash Jha", "Anil Choudhary", "Girish Nambiar",
    "Kalyan Raman", "Nitin Salunkhe", "Umesh Chandra", "Chetan Bhagat", "Gaurav Malhotra",
    "Vijay Shinde", "Abhishek Dubey", "Siddharth Jain", "Ajay Bhatt", "Kishor Wagh",
    "Nagesh Kulkarni", "Mohan Lal", "Sudarshan Sen", "Bhaskar Roy", "Tanmay Sen",
    "Ranjit Barman", "Lalit Modi", "Kailash Mishra", "Tarun Goswami", "Suraj Bhan",
    "Pramod Sawant", "Bhupinder Singh", "Inderjit Verma", "Jaspreet Gill", "Ramanathan P",
    "Sivakumar M", "Jayanth Narayan", "Aniruddh Ghosh", "Tapan Roy", "Sourav Mukherjee",
    "Bipin Chandra", "Hitesh Shah", "Dhaval Dave", "Parthiv Patel", "Mukesh Ambani",
    "Naveen Jindal", "Sunil Mittal", "Azim Premji", "Nandan Nilekani", "Gautam Adani"
]

def find_nearest_hub(lat: float, lon: float, exclude_name: str = ""):
    best_hub = None
    min_dist = float("inf")
    for hub in LOGISTICS_HUBS:
        if hub["name"] == exclude_name:
            continue
        d = math.hypot(lat - hub["lat"], lon - hub["lon"])
        if d < min_dist:
            min_dist = d
            best_hub = hub
    return best_hub

def find_forward_hub(lat: float, lon: float, heading: float, exclude_name: str = ""):
    """Finds a destination hub located forward in the direction of heading."""
    heading_rad = math.radians(heading)
    fwd_x = math.sin(heading_rad)
    fwd_y = math.cos(heading_rad)

    candidates = []
    for hub in LOGISTICS_HUBS:
        if hub["name"] == exclude_name:
            continue
        dx = hub["lon"] - lon
        dy = hub["lat"] - lat
        dist = math.hypot(dx, dy)
        if dist < 0.05:  # Too close (<5km)
            continue
        dot = (dx * fwd_x + dy * fwd_y) / (dist or 1.0)
        candidates.append((dot, dist, hub))

    # Prefer positive dot product (forward), else largest distance hub
    candidates.sort(key=lambda c: (-c[0], c[1]))
    if candidates:
        return candidates[0][2]
    return LOGISTICS_HUBS[-1]

async def seed_journeys():
    async with async_session_maker() as session:
        # 1. Fetch all vehicles
        stmt = select(Vehicle).order_by(Vehicle.vehicle_id)
        vehicles = list((await session.execute(stmt)).scalars().all())
        print(f"Loaded {len(vehicles)} vehicles for shipment seeding.")

        now_utc = datetime.now(timezone.utc)
        updated_vehicles = 0
        updated_routes = 0

        for idx, v in enumerate(vehicles):
            driver_name = DRIVER_NAMES[idx % len(DRIVER_NAMES)]
            clean_id = v.vehicle_id.replace("FF-", "")
            shipment_id = f"SHP-IN-{clean_id}"

            v_lat = float(v.latitude) if v.latitude else 13.0
            v_lon = float(v.longitude) if v.longitude else 77.5
            v_heading = float(v.heading or 0.0)

            # Assign driver and delivery to vehicle
            v.assigned_driver = driver_name
            v.assigned_delivery = shipment_id
            updated_vehicles += 1

            # Determine realistic origin and destination
            origin_hub = find_nearest_hub(v_lat, v_lon)
            dest_hub = find_forward_hub(v_lat, v_lon, v_heading, exclude_name=origin_hub["name"])

            # Generate realistic multi-waypoint path: origin -> approach -> vehicle -> departure -> destination
            coords = [
                [round(origin_hub["lon"], 6), round(origin_hub["lat"], 6)],
                [round(origin_hub["lon"] * 0.4 + v_lon * 0.6, 6), round(origin_hub["lat"] * 0.4 + v_lat * 0.6, 6)],
                [round(v_lon, 6), round(v_lat, 6)],
                [round(v_lon * 0.6 + dest_hub["lon"] * 0.4, 6), round(v_lat * 0.6 + dest_hub["lat"] * 0.4, 6)],
                [round(dest_hub["lon"], 6), round(dest_hub["lat"], 6)],
            ]

            total_dist_km = math.hypot(dest_hub["lat"] - origin_hub["lat"], dest_hub["lon"] - origin_hub["lon"]) * 111.0
            dist_meters = round(total_dist_km * 1000.0, 1)
            duration_sec = round(total_dist_km * 72.0, 1)  # ~50 km/h average

            # Check if active route exists for this vehicle
            route_stmt = select(PlannedRoute).where(
                PlannedRoute.vehicle_id == v.vehicle_id,
                PlannedRoute.status == "ACTIVE"
            )
            existing_route = (await session.execute(route_stmt)).scalar_one_or_none()

            origin_data = {
                "name": origin_hub["name"],
                "city": origin_hub["city"],
                "type": "Point",
                "coordinates": [origin_hub["lon"], origin_hub["lat"]],
            }
            dest_data = {
                "name": dest_hub["name"],
                "city": dest_hub["city"],
                "type": "Point",
                "coordinates": [dest_hub["lon"], dest_hub["lat"]],
            }

            if existing_route:
                existing_route.shipment_id = shipment_id
                existing_route.origin = origin_data
                existing_route.destination = dest_data
                existing_route.route_coordinates = coords
                existing_route.distance_meters = dist_meters
                existing_route.estimated_duration_seconds = duration_sec
                existing_route.updated_at = now_utc
            else:
                new_route = PlannedRoute(
                    id=uuid.uuid4(),
                    vehicle_id=v.vehicle_id,
                    shipment_id=shipment_id,
                    origin=origin_data,
                    destination=dest_data,
                    route_coordinates=coords,
                    scheduled_departure=now_utc - timedelta(hours=1),
                    scheduled_eta=now_utc + timedelta(hours=3),
                    sla_deadline=now_utc + timedelta(hours=4),
                    distance_meters=dist_meters,
                    estimated_duration_seconds=duration_sec,
                    source="tomtom_seeded",
                    status="ACTIVE",
                    version=1,
                    created_at=now_utc,
                    updated_at=now_utc,
                )
                session.add(new_route)

            updated_routes += 1

        await session.commit()
        print(f"SUCCESS: Seeded {updated_vehicles} vehicles with assigned drivers & shipments, and {updated_routes} active planned routes with named Indian logistics hubs!")

    await engine.dispose()

if __name__ == "__main__":
    asyncio.run(seed_journeys())
