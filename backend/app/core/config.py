from typing import List, Optional, Union
from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """
    Application settings loaded from environment variables and .env file.
    Follows 12-factor application methodology.
    """
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    # Core Application Metadata
    APP_NAME: str = "FleetForge API"
    APP_VERSION: str = "1.0.0"
    ENVIRONMENT: str = "development"
    DEBUG: bool = False
    API_V1_PREFIX: str = "/api/v1"
    HOST: str = "0.0.0.0"
    PORT: int = 8000
    LOG_LEVEL: str = "INFO"

    # CORS Settings
    CORS_ORIGINS: Union[List[str], str] = [
        "http://localhost:3000",
        "http://localhost:5173",
        "http://127.0.0.1:3000",
        "http://127.0.0.1:5173",
    ]

    @field_validator("CORS_ORIGINS", mode="before")
    @classmethod
    def assemble_cors_origins(cls, v: Union[str, List[str]]) -> List[str]:
        if isinstance(v, str):
            if v.startswith("[") and v.endswith("]"):
                import json
                try:
                    return json.loads(v)
                except Exception:
                    pass
            return [origin.strip() for origin in v.split(",") if origin.strip()]
        elif isinstance(v, list):
            return v
        return []

    # Supabase PostgreSQL Asynchronous Database Configuration
    DATABASE_URL: Optional[str] = Field(
        default=None,
        description="Async PostgreSQL connection string, e.g., postgresql+asyncpg://user:pass@host:port/db",
    )
    DATABASE_POOL_SIZE: int = 10
    DATABASE_MAX_OVERFLOW: int = 5
    DATABASE_POOL_TIMEOUT: int = 30
    DATABASE_POOL_PRE_PING: bool = True

    @field_validator("DATABASE_URL", mode="before")
    @classmethod
    def ensure_asyncpg_driver(cls, v: Optional[str]) -> Optional[str]:
        if v and v.startswith("postgres://"):
            v = v.replace("postgres://", "postgresql+asyncpg://", 1)
        elif v and v.startswith("postgresql://") and not v.startswith("postgresql+asyncpg://"):
            v = v.replace("postgresql://", "postgresql+asyncpg://", 1)
        if v and "pooler.supabase.com:5432" in v:
            v = v.replace("pooler.supabase.com:5432", "pooler.supabase.com:6543")
        return v

    # Supabase Credentials (Optional / for direct Supabase Auth/Storage SDKs)
    SUPABASE_URL: Optional[str] = None
    SUPABASE_ANON_KEY: Optional[str] = None
    SUPABASE_SERVICE_ROLE_KEY: Optional[str] = None

    # Kafka & Condense Stream Configuration
    KAFKA_BOOTSTRAP_SERVERS: Optional[str] = Field(
        default=None,
        description="Kafka bootstrap servers e.g. host1:port,host2:port",
    )
    KAFKA_TOPIC: str = Field(
        default="fleetforge_vehicle_telemetry",
        description="Telemetry ingestion topic",
    )
    KAFKA_TOPIC_PREFIX: str = Field(
        default="team.placeholder",
        description="Kafka topic namespace prefix",
    )
    KAFKA_CONSUMER_GROUP: str = Field(
        default="fleetforge_backend",
        description="Kafka consumer group ID",
    )
    KAFKA_SECURITY_PROTOCOL: str = Field(
        default="SASL_PLAINTEXT",
        description="Security protocol: PLAINTEXT, SSL, SASL_PLAINTEXT, SASL_SSL",
    )
    KAFKA_SASL_MECHANISM: str = Field(
        default="SCRAM-SHA-512",
        description="SASL mechanism: PLAIN, SCRAM-SHA-256, SCRAM-SHA-512",
    )
    KAFKA_SASL_USERNAME: Optional[str] = Field(
        default="fleetforge",
        description="SASL username for authentication",
    )
    KAFKA_SASL_PASSWORD: Optional[str] = Field(
        default=None,
        description="SASL password for authentication (read from .env)",
    )
    KAFKA_CONSUMER_ENABLED: bool = Field(
        default=False,
        description="Whether to run Kafka background consumer loop automatically",
    )
    KAFKA_AUTO_OFFSET_RESET: str = Field(
        default="latest",
        description="Kafka offset reset policy: 'latest' or 'earliest'",
    )
    KAFKA_MAX_BATCH_SIZE: int = Field(
        default=500,
        ge=1,
        le=5000,
        description="Maximum number of telemetry records fetched per ingestion batch",
    )
    KAFKA_BATCH_TIMEOUT_MS: int = Field(
        default=1000,
        ge=50,
        le=30000,
        description="Polling timeout in milliseconds for batch gathering",
    )
    KAFKA_MIN_BATCH_THRESHOLD: int = Field(
        default=50,
        ge=1,
        le=500,
        description="Minimum batch size threshold for high-volume adaptive dispatch",
    )
    KAFKA_WORKER_CONCURRENCY: int = Field(
        default=2,
        ge=1,
        le=8,
        description="Number of concurrent Kafka consumer worker tasks",
    )
    KAFKA_ROAD_INCIDENTS_TOPIC: str = Field(
        default="fleetforge_road_events_raw",
        description="Kafka topic for Road Intelligence microservice incident events",
    )
    KAFKA_ROAD_INCIDENTS_CONSUMER_GROUP: str = Field(
        default="fleetforge_backend_road_incidents",
        description="Dedicated Kafka consumer group for road incident events",
    )
    KAFKA_ROAD_INCIDENTS_ENABLED: Optional[bool] = Field(
        default=None,
        description="Override to enable/disable road incident Kafka consumer; defaults to KAFKA_CONSUMER_ENABLED",
    )
    KAFKA_ROAD_INCIDENTS_AUTO_OFFSET_RESET: str = Field(
        default="earliest",
        description="Offset reset policy for road incident consumer group on first start",
    )

    # External Road Intelligence & Traffic Monitoring Configuration (TomTom Orbis)
    TRAFFIC_PROVIDER: str = "tomtom"
    TOMTOM_API_KEY: Optional[str] = Field(
        default=None,
        description="TomTom Developer API Key for real-time traffic and routing services",
    )
    ROAD_MONITOR_ENABLED: bool = Field(
        default=False,
        description="Whether to run the background road incident monitor automatically on startup",
    )
    ROAD_MONITOR_INTERVAL_SECONDS: int = Field(
        default=60,
        ge=5,
        description="Polling interval in seconds for the background road monitor",
    )
    TOMTOM_API_VERSION: str = Field(
        default="2",
        description="TomTom Orbis API version (v2 for Orbis traffic incident details)",
    )


settings = Settings()
