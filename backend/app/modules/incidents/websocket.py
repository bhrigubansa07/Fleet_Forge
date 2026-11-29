import asyncio
import logging
from typing import Any, Dict, Set
from fastapi import WebSocket

logger = logging.getLogger("fleetforge.incidents.websocket")


class IncidentWebSocketManager:
    """
    Manages connected WebSocket clients for real-time road incident notifications.
    Broadcasts ROAD_INCIDENT and ROAD_CLEARED updates without blocking Kafka ingestion.
    """

    def __init__(self):
        self._connections: Set[WebSocket] = set()
        self._lock = asyncio.Lock()

    async def connect(self, websocket: WebSocket) -> None:
        await websocket.accept()
        async with self._lock:
            self._connections.add(websocket)
        logger.info("WebSocket client connected to /api/v1/incidents/ws (total=%d)", len(self._connections))

    async def disconnect(self, websocket: WebSocket) -> None:
        async with self._lock:
            self._connections.discard(websocket)
        logger.info("WebSocket client disconnected from /api/v1/incidents/ws (total=%d)", len(self._connections))

    @property
    def active_connection_count(self) -> int:
        return len(self._connections)

    async def broadcast(self, payload: Dict[str, Any]) -> None:
        async with self._lock:
            clients = list(self._connections)

        if not clients:
            return

        stale: list[WebSocket] = []
        for ws in clients:
            try:
                await ws.send_json(payload)
            except Exception as exc:
                logger.debug("Removing stale incident WebSocket client: %s", exc)
                stale.append(ws)

        if stale:
            async with self._lock:
                for ws in stale:
                    self._connections.discard(ws)


incident_ws_manager = IncidentWebSocketManager()
