import logging
import time
from contextlib import asynccontextmanager
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import settings
from app.core.database import engine, async_session_maker
from app.core.kafka_consumer import create_concurrent_kafka_consumer
from app.modules.incidents.kafka_consumer import RoadIncidentKafkaConsumer
from app.modules.telemetry.kafka_handler import create_kafka_ingestion_handler
from app.api.router import api_router

# Configure structured logging
logging.basicConfig(
    level=getattr(logging, settings.LOG_LEVEL.upper(), logging.INFO),
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    datefmt="%Y-%m-%dT%H:%M:%S%z",
)
logger = logging.getLogger("fleetforge")


@asynccontextmanager
async def lifespan(app: FastAPI):
    """
    Application lifespan manager handling startup and shutdown events.
    Cleanly manages database connection pools and background resources.
    """
    logger.info(
        "Starting %s v%s in %s mode",
        settings.APP_NAME,
        settings.APP_VERSION,
        settings.ENVIRONMENT,
    )

    # Initialize concurrent two-worker Kafka telemetry consumer with scoped persistence handler
    ingest_handler = create_kafka_ingestion_handler()
    kafka_consumer = create_concurrent_kafka_consumer(ingest_handler=ingest_handler)
    app.state.kafka_consumer = kafka_consumer

    if settings.KAFKA_CONSUMER_ENABLED:
        if async_session_maker is None or engine is None:
            logger.error(
                "CRITICAL: Cannot start Kafka telemetry consumer. "
                "DATABASE_URL is not configured. Production Kafka ingestion requires a live PostgreSQL database."
            )
        elif kafka_consumer.is_configured:
            await kafka_consumer.start()
        else:
            logger.warning("Kafka consumer enabled but Kafka configuration is incomplete.")

    # Initialize dedicated Road Intelligence incident consumer (independent from telemetry)
    road_incident_consumer = RoadIncidentKafkaConsumer()
    app.state.road_incident_consumer = road_incident_consumer
    road_enabled = (
        settings.KAFKA_ROAD_INCIDENTS_ENABLED
        if settings.KAFKA_ROAD_INCIDENTS_ENABLED is not None
        else settings.KAFKA_CONSUMER_ENABLED
    )
    if road_enabled:
        if async_session_maker is None or engine is None:
            logger.error(
                "CRITICAL: Cannot start RoadIncidentKafkaConsumer. DATABASE_URL is not configured."
            )
        elif road_incident_consumer.is_configured:
            await road_incident_consumer.start()
        else:
            logger.warning("Road incident Kafka consumer enabled but Kafka configuration is incomplete.")

    yield

    logger.info("Shutting down %s", settings.APP_NAME)
    if hasattr(app.state, "road_incident_consumer") and app.state.road_incident_consumer:
        await app.state.road_incident_consumer.stop()
    if hasattr(app.state, "kafka_consumer") and app.state.kafka_consumer:
        await app.state.kafka_consumer.stop()
    if engine is not None:
        await engine.dispose()
        logger.info("Disposed database connection pool.")


app = FastAPI(
    title=settings.APP_NAME,
    version=settings.APP_VERSION,
    description="FleetForge — AI-Powered Fleet Intelligence & Autonomous Incident-Response Platform",
    docs_url="/docs",
    redoc_url="/redoc",
    openapi_url=f"{settings.API_V1_PREFIX}/openapi.json",
    lifespan=lifespan,
)

# Configure CORS Middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_origin_regex=r"https://.*\.vercel\.app",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def add_process_time_and_log(request: Request, call_next):
    """Structured logging middleware tracking request timing and status."""
    start_time = time.perf_counter()
    response = await call_next(request)
    process_time = time.perf_counter() - start_time
    response.headers["X-Process-Time"] = f"{process_time:.4f}s"
    logger.info(
        "%s %s -> status=%d duration=%.4fs",
        request.method,
        request.url.path,
        response.status_code,
        process_time,
    )
    return response


# Mount central API router under /api/v1
app.include_router(api_router, prefix=settings.API_V1_PREFIX)


@app.get("/", tags=["Root"])
async def root():
    """Root endpoint providing service metadata and API discovery links."""
    return {
        "service": settings.APP_NAME,
        "version": settings.APP_VERSION,
        "environment": settings.ENVIRONMENT,
        "api_docs": "/docs",
        "health_check": f"{settings.API_V1_PREFIX}/health",
        "readiness_check": f"{settings.API_V1_PREFIX}/health/ready",
    }
