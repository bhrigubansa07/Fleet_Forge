"""FleetForge Central API Router."""
from fastapi import APIRouter
from app.api.routes import health
from app.modules.fleet.router import router as fleet_router
from app.modules.telemetry.router import router as telemetry_router
from app.modules.road_intelligence.router import router as road_intelligence_router
from app.modules.incidents.router import router as incidents_router
from app.modules.fleet_impact.router import router as fleet_impact_router
from app.modules.routing.router import router as routing_router
from app.modules.actions.router import router as actions_router
from app.modules.verification.router import router as verification_router
from app.modules.analytics.router import router as analytics_router
from app.modules.fuel.router import router as fuel_router
from app.modules.tyres.router import router as tyre_router

api_router = APIRouter()

# Mount health routes (accessible at /api/v1/health and /api/v1/health/ready)
api_router.include_router(health.router)

# Mount fleet management routes (accessible under /api/v1/fleet)
api_router.include_router(fleet_router)

# Mount telemetry management routes (accessible under /api/v1/telemetry)
api_router.include_router(telemetry_router)

# Mount road intelligence routes (accessible under /api/v1/road-intelligence)
api_router.include_router(road_intelligence_router)

# Mount incident management routes (accessible under /api/v1/incidents)
api_router.include_router(incidents_router)

# Mount fleet impact routes (accessible under /api/v1/fleet-impact)
api_router.include_router(fleet_impact_router)

# Mount route intelligence routes (accessible under /api/v1/routes)
api_router.include_router(routing_router)

# Mount autonomous action routes (accessible under /api/v1/actions)
api_router.include_router(actions_router)

# Mount verification routes (accessible under /api/v1/verification)
api_router.include_router(verification_router)

# Mount analytics routes (accessible under /api/v1/analytics)
api_router.include_router(analytics_router)

# Mount fuel intelligence routes (accessible under /api/v1/fuel)
api_router.include_router(fuel_router)

# Mount tyre intelligence routes (accessible under /api/v1/tyres)
api_router.include_router(tyre_router)
