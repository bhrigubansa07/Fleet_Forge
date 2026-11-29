"""
Module 9: Analytics (app.modules.analytics)
Database-backed operational KPIs, incident recurrence, human approval rates,
and route performance metrics without fabricated statistics.
"""

from app.modules.analytics.schemas import (
    FleetMetrics,
    IncidentMetrics,
    ImpactMetrics,
    ActionMetrics,
    RoutePerformanceMetrics,
    ConsolidatedAnalyticsSummary,
)
from app.modules.analytics.service import AnalyticsService
from app.modules.analytics.router import router

__all__ = [
    "FleetMetrics",
    "IncidentMetrics",
    "ImpactMetrics",
    "ActionMetrics",
    "RoutePerformanceMetrics",
    "ConsolidatedAnalyticsSummary",
    "AnalyticsService",
    "router",
]
