import logging
from typing import AsyncGenerator, Optional, Dict, Any
from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import (
    AsyncSession,
    create_async_engine,
    async_sessionmaker,
    AsyncEngine,
)
from sqlalchemy.orm import DeclarativeBase
from sqlalchemy import text
from app.core.config import settings

logger = logging.getLogger("fleetforge.database")


class Base(DeclarativeBase):
    """Base class for all SQLAlchemy 2.0 declarative models."""
    pass


engine: Optional[AsyncEngine] = None
async_session_maker: Optional[async_sessionmaker[AsyncSession]] = None

if settings.DATABASE_URL:
    try:
        connect_args: Dict[str, Any] = {}
        if "pooler.supabase.com" in (settings.DATABASE_URL or "") or ":6543" in (settings.DATABASE_URL or ""):
            connect_args = {
                "statement_cache_size": 0,
                "prepared_statement_cache_size": 0,
            }
        engine = create_async_engine(
            settings.DATABASE_URL,
            echo=False,
            pool_size=min(settings.DATABASE_POOL_SIZE, 5),
            max_overflow=min(settings.DATABASE_MAX_OVERFLOW, 3),
            pool_timeout=settings.DATABASE_POOL_TIMEOUT,
            pool_pre_ping=settings.DATABASE_POOL_PRE_PING,
            connect_args=connect_args,
        )
        async_session_maker = async_sessionmaker(
            bind=engine,
            class_=AsyncSession,
            expire_on_commit=False,
            autoflush=False,
        )
        logger.info("Initialized asynchronous SQLAlchemy engine for PostgreSQL.")
    except Exception as exc:
        logger.error("Failed to initialize database engine: %s", exc)
        engine = None
        async_session_maker = None
else:
    logger.info("DATABASE_URL is not set. Database connectivity is unconfigured.")


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    """
    Dependency that yields an asynchronous database session.
    Rolls back on unhandled exceptions and safely closes on completion.
    """
    if async_session_maker is None or engine is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database service is unconfigured or unavailable. Set DATABASE_URL in your environment.",
        )
    async with async_session_maker() as session:
        try:
            yield session
            await session.commit()
        except Exception:
            await session.rollback()
            raise
        finally:
            await session.close()


async def get_optional_db() -> AsyncGenerator[Optional[AsyncSession], None]:
    """
    Dependency that yields an asynchronous database session if configured,
    or None if the database is unconfigured.
    """
    if async_session_maker is None or engine is None:
        yield None
        return
    async with async_session_maker() as session:
        try:
            yield session
            await session.commit()
        except Exception:
            await session.rollback()
            raise
        finally:
            await session.close()


async def check_database_health() -> Dict[str, Any]:
    """
    Probes the PostgreSQL/Supabase database connectivity using SELECT 1.
    Returns status metadata for health and readiness endpoints.
    """
    if engine is None:
        return {
            "status": "unconfigured",
            "connected": False,
            "message": "DATABASE_URL is not configured.",
        }
    try:
        async with engine.connect() as conn:
            await conn.execute(text("SELECT 1"))
        return {
            "status": "healthy",
            "connected": True,
            "message": "PostgreSQL database connection verified.",
        }
    except Exception as exc:
        logger.error("Database health check failed: %s", exc)
        return {
            "status": "unhealthy",
            "connected": False,
            "error": str(exc),
        }
