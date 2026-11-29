/**
 * Centralized FleetForge Backend API & WebSocket client (11 agreed modules).
 * All endpoints and field names match the live FastAPI OpenAPI specification.
 */

export interface LiveVehicle {
  id: string;
  vehicle_id: string;
  vehicle_type: string;
  registration_number: string;
  make: string;
  model: string;
  status: string;
  current_speed: number;
  latitude: number | null;
  longitude: number | null;
  heading: number;
  assigned_driver: string | null;
  assigned_delivery: string | null;
  last_telemetry_timestamp: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface LiveIncident {
  id: string;
  incident_type: string;
  severity: string;
  status: string;
  title: string;
  description: string;
  location: { latitude: number; longitude: number; radius_meters?: number };
  latitude: number;
  longitude: number;
  radius_meters: number;
  source?: string;
  affected_vehicles: Array<{
    asset_id: string;
    distance_meters: number;
    latitude?: number;
    longitude?: number;
    speed?: number;
    heading?: number;
  }>;
  affected_vehicle_count: number;
  affected_vehicles_live: Array<{
    asset_id: string;
    vehicle_id: string;
    registration_number?: string;
    current_status?: string;
    latest_latitude?: number;
    latest_longitude?: number;
    current_speed?: number;
    heading?: number;
    snapshot_distance_meters: number;
    current_distance_meters?: number | null;
    incident_severity?: string;
  }>;
  occurred_at?: string | null;
  cleared_at?: string | null;
  cleared_reason?: string | null;
  cleared_by?: string | null;
  created_at: string;
}

export interface IncidentOverview {
  total_incidents: number;
  active_incidents: number;
  cleared_incidents: number;
  critical_incidents: number;
  high_severity_incidents: number;
  by_incident_type: Record<string, number>;
  by_severity: Record<string, number>;
}

export interface IncidentTimelineEntry {
  id: string;
  incident_id: string;
  event_type: string;
  description: string;
  actor?: string | null;
  metadata?: Record<string, any>;
  created_at: string;
}

export interface LivePlannedRoute {
  id: string;
  vehicle_id: string;
  shipment_id?: string | null;
  origin: { type?: string; coordinates?: [number, number]; name?: string; city?: string };
  destination: {
    type?: string;
    coordinates?: [number, number];
    name?: string;
    city?: string;
    stops?: Array<Record<string, any>>;
    approval_status?: string;
    approved_by?: string;
    approved_at?: string;
    route_label?: string;
    alternative_id?: string;
  };
  route_coordinates: Array<[number, number]>;
  distance_meters: number;
  estimated_duration_seconds: number;
  scheduled_departure?: string | null;
  scheduled_eta?: string | null;
  sla_deadline?: string | null;
  source: string;
  status: string;
  version: number;
  created_at: string;
  updated_at?: string;
  ordered_stops?: Array<Record<string, any>>;
  approval_status?: string | null;
  approved_by?: string | null;
  route_label?: string | null;
  alternative_id?: string | null;
}

export interface LiveRouteProposal {
  id: string;
  vehicle_id: string;
  incident_id?: string | null;
  original_route_id?: string | null;
  route_coordinates: Array<[number, number]>;
  distance_meters: number;
  estimated_duration_seconds: number;
  delay_seconds?: number;
  delta_distance_meters?: number;
  delta_duration_seconds?: number;
  explanation?: string | null;
  recommendation_score?: number;
  status: string;
  provider?: string;
  reason?: string | null;
  created_at: string;
}

export interface ReverseGeocodeResult {
  formatted_address: string;
  city: string;
  subdivision: string;
  street: string;
  postal_code: string;
  latitude: number;
  longitude: number;
}

const reverseGeocodeClientCache = new Map<string, ReverseGeocodeResult>();

export interface LiveAction {
  id: string;
  vehicle_id: string;
  incident_id?: string | null;
  shipment_id?: string | null;
  proposal_id?: string | null;
  action_type: string;
  status: string;
  autonomy_level: string;
  approval_required: boolean;
  execution_mode?: string;
  reason: string;
  policy_applied: string;
  payload?: Record<string, any>;
  created_at: string;
  updated_at?: string;
  approved_by?: string | null;
  approved_at?: string | null;
  dispatched_at?: string | null;
  acknowledged_at?: string | null;
  verified_at?: string | null;
  failure_details?: string | null;
}

export interface LiveVerification {
  id: string;
  action_id: string;
  vehicle_id: string;
  action_type: string;
  status: string;
  expected_outcome: string;
  observed_outcome?: string | null;
  failure_reason?: string | null;
  verified_at: string;
}

export type WsConnectionStatus = 'connected' | 'reconnecting' | 'disconnected';

interface CacheEntry<T> {
  data: T;
  timestamp: number;
}

const apiCache = new Map<string, CacheEntry<any>>();
const inflightRequests = new Map<string, Promise<any>>();
const DEFAULT_TTL_MS = 2500; // 2.5 seconds client cache

const API_BASE_URL = (
  ((import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_API_BASE_URL || '')
).replace(/\/+$/, '');

const WS_BASE_URL = (
  ((import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_WS_BASE_URL || '')
).replace(/\/+$/, '');

function resolveApiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  return `${API_BASE_URL}${path}`;
}

function resolveWsUrl(path: string): string {
  if (WS_BASE_URL) return `${WS_BASE_URL}${path}`;
  if (API_BASE_URL) {
    const wsOrigin = API_BASE_URL.replace(/^https:\/\//i, 'wss://').replace(/^http:\/\//i, 'ws://');
    return `${wsOrigin}${path}`;
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}${path}`;
}

export function invalidateApiCache(prefix?: string) {
  if (!prefix) {
    apiCache.clear();
    return;
  }
  for (const key of apiCache.keys()) {
    if (key.includes(prefix)) {
      apiCache.delete(key);
    }
  }
}

async function fetchJson<T>(url: string, init?: RequestInit, ttlMs = DEFAULT_TTL_MS): Promise<T | null> {
  const isGet = !init || !init.method || init.method.toUpperCase() === 'GET';

  // For non-GET mutations, clear cache and execute directly
  if (!isGet) {
    invalidateApiCache();
    try {
      const res = await fetch(resolveApiUrl(url), init);
      if (!res.ok) return null;
      return (await res.json()) as T;
    } catch {
      return null;
    }
  }

  const now = Date.now();
  const cached = apiCache.get(url);

  // If fresh in cache, return immediately
  if (cached && (now - cached.timestamp) < ttlMs) {
    return cached.data as T;
  }

  // Deduplicate concurrent in-flight requests for the exact same URL
  if (inflightRequests.has(url)) {
    return inflightRequests.get(url) as Promise<T | null>;
  }

  const promise = (async () => {
    try {
      const res = await fetch(resolveApiUrl(url), init);
      if (!res.ok) {
        if (cached) return cached.data as T;
        return null;
      }
      const data = (await res.json()) as T;
      apiCache.set(url, { data, timestamp: Date.now() });
      return data;
    } catch {
      if (cached) return cached.data as T;
      return null;
    } finally {
      inflightRequests.delete(url);
    }
  })();

  inflightRequests.set(url, promise);

  // If stale data is present in cache, return it immediately while background revalidating
  if (cached) {
    return cached.data as T;
  }

  return promise;
}

export function getCachedApiResponse<T>(url: string): T | null {
  const cached = apiCache.get(url);
  return cached ? (cached.data as T) : null;
}

export const fleetforgeApi = {
  // 1. Fleet Management
  getFleetVehicles: (limit = 100) =>
    fetchJson<{ items: LiveVehicle[]; total: number }>(`/api/v1/fleet?limit=${limit}`),
  getFleetOverview: () => fetchJson<Record<string, any>>('/api/v1/fleet/overview'),
  getVehicleDetail: (vehicleId: string) =>
    fetchJson<LiveVehicle>(`/api/v1/fleet/${encodeURIComponent(vehicleId)}`),

  // 2. Telemetry Management
  getTelemetryConsumerStatus: () =>
    fetchJson<Record<string, any>>('/api/v1/telemetry/consumer/status'),
  getVehicleTelemetryLatest: (vehicleId: string) =>
    fetchJson<Record<string, any>>(`/api/v1/telemetry/latest/${encodeURIComponent(vehicleId)}`),
  getVehicleTelemetryHistory: (vehicleId: string, limit = 30) =>
    fetchJson<Record<string, any>>(
      `/api/v1/telemetry/history/${encodeURIComponent(vehicleId)}?limit=${limit}`
    ),

  // 3. Road Intelligence
  getRoadIntelligenceStatus: () =>
    fetchJson<Record<string, any>>('/api/v1/road-intelligence/status'),
  getIncidentConsumerStatus: () =>
    fetchJson<Record<string, any>>('/api/v1/incidents/consumer/status'),

  // 4. Incident Management
  getIncidents: (limit = 50) =>
    fetchJson<{ items: LiveIncident[]; total: number }>(`/api/v1/incidents?limit=${limit}`),
  getActiveIncidents: (limit = 50) =>
    fetchJson<{ items: LiveIncident[]; total: number }>(`/api/v1/incidents/active?limit=${limit}`),
  getIncidentDetail: (incidentId: string) =>
    fetchJson<LiveIncident>(`/api/v1/incidents/${encodeURIComponent(incidentId)}`),
  getIncidentTimeline: (incidentId: string) =>
    fetchJson<IncidentTimelineEntry[]>(
      `/api/v1/incidents/${encodeURIComponent(incidentId)}/timeline`
    ),
  getIncidentsOverview: () => fetchJson<IncidentOverview>('/api/v1/incidents/overview'),
  acknowledgeIncident: (incidentId: string, actor = 'Sarah (Dispatcher)') =>
    fetchJson<LiveIncident>(`/api/v1/incidents/${encodeURIComponent(incidentId)}/acknowledge`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ acknowledged_by: actor }),
    }),
  resolveIncident: (incidentId: string, actor = 'Sarah (Dispatcher)', notes = 'Resolved via UI') =>
    fetchJson<LiveIncident>(`/api/v1/incidents/${encodeURIComponent(incidentId)}/resolve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ resolved_by: actor, resolution_notes: notes }),
    }),
  orchestrateIncident: (incidentId: string) =>
    fetchJson<Record<string, any>>(
      `/api/v1/incidents/${encodeURIComponent(incidentId)}/orchestrate`,
      { method: 'POST' }
    ),

  // 5. Fleet Impact Intelligence
  assessFleetImpact: (payload: {
    incident_id: string;
    geometry: { type: 'Point'; coordinates: [number, number] };
    incident_type: string;
    severity: string;
  }) =>
    fetchJson<Record<string, any>>('/api/v1/fleet-impact/assess', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  // 6. Route Intelligence
  getRoutesOverview: (limit = 100, includeProposalCoordinates = true) =>
    fetchJson<{
      routes: LivePlannedRoute[];
      proposals: LiveRouteProposal[];
      total_active_routes: number;
      total_proposals: number;
    }>(
      `/api/v1/routes?limit=${limit}&include_proposal_coordinates=${includeProposalCoordinates}`
    ),
  getVehicleActiveRoute: (vehicleId: string) =>
    fetchJson<LivePlannedRoute>(`/api/v1/routes/${encodeURIComponent(vehicleId)}`),
  getVehicleRouteAlternatives: (vehicleId: string) =>
    fetchJson<LiveRouteProposal[]>(`/api/v1/routes/${encodeURIComponent(vehicleId)}/alternatives`),
  calculateTomTomRoute: (payload: {
    origin_lat: number;
    origin_lon: number;
    dest_lat: number;
    dest_lon: number;
    max_alternatives?: number;
  }) =>
    fetchJson<Record<string, any>>('/api/v1/routes/calculate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  approveRouteProposal: (routeId: string) =>
    fetchJson<LivePlannedRoute>(`/api/v1/routes/${encodeURIComponent(routeId)}/approve`, {
      method: 'POST',
    }),
  activateVehicleRoute: (payload: {
    vehicle_id: string;
    shipment_id?: string | null;
    origin: Record<string, any>;
    destination: Record<string, any>;
    route_coordinates: Array<[number, number]>;
    ordered_stops?: Array<Record<string, any>>;
    distance_meters: number;
    estimated_duration_seconds: number;
    scheduled_departure?: string | null;
    scheduled_eta?: string | null;
    sla_deadline?: string | null;
    source: string;
    route_label?: string;
    alternative_id?: string;
    approval_status?: 'SELECTED' | 'APPROVED';
    approved_by?: string;
    proposal_id?: string;
  }) =>
    fetchJson<LivePlannedRoute>('/api/v1/routes/activate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  getVehicleRouteHistory: (vehicleId: string) =>
    fetchJson<LivePlannedRoute[]>(`/api/v1/routes/${encodeURIComponent(vehicleId)}/history`),
  rejectRouteProposal: (routeId: string) =>
    fetchJson<Record<string, any>>(`/api/v1/routes/${encodeURIComponent(routeId)}/reject`, {
      method: 'POST',
    }),
  reverseGeocode: async (lat: number, lon: number): Promise<ReverseGeocodeResult> => {
    const key = `${lat.toFixed(3)},${lon.toFixed(3)}`;
    if (reverseGeocodeClientCache.has(key)) {
      return reverseGeocodeClientCache.get(key)!;
    }
    try {
      const res = await fetchJson<ReverseGeocodeResult>(
        `/api/v1/routes/reverse-geocode?lat=${lat}&lon=${lon}`
      );
      if (res) {
        reverseGeocodeClientCache.set(key, res);
        return res;
      }
    } catch {
      // Fallback
    }
    return {
      formatted_address: `${lat.toFixed(4)}, ${lon.toFixed(4)}`,
      city: 'In Transit',
      subdivision: '',
      street: '',
      postal_code: '',
      latitude: lat,
      longitude: lon,
    };
  },

  // 7. Autonomous Action Engine
  getActions: (limit = 100) =>
    fetchJson<{ items: LiveAction[]; total: number }>(`/api/v1/actions?limit=${limit}`),
  getActionDetail: (actionId: string) =>
    fetchJson<LiveAction>(`/api/v1/actions/${encodeURIComponent(actionId)}`),
  approveAction: (actionId: string, approvedBy = 'Sarah (Dispatcher)') =>
    fetchJson<LiveAction>(`/api/v1/actions/${encodeURIComponent(actionId)}/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ approved_by: approvedBy }),
    }),
  dispatchAction: (actionId: string, dispatchedBy = 'Sarah (Dispatcher)') =>
    fetchJson<LiveAction>(`/api/v1/actions/${encodeURIComponent(actionId)}/dispatch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dispatched_by: dispatchedBy }),
    }),
  rejectAction: (actionId: string, rejectedBy = 'Sarah (Dispatcher)', reason = 'Rejected by operator') =>
    fetchJson<LiveAction>(`/api/v1/actions/${encodeURIComponent(actionId)}/reject`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rejected_by: rejectedBy, reason }),
    }),

  // 8. Verification Engine
  verifyAction: (actionId: string) =>
    fetchJson<LiveVerification>(`/api/v1/verification/verify/${encodeURIComponent(actionId)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    }),
  getActionVerification: (actionId: string) =>
    fetchJson<LiveVerification>(`/api/v1/verification/actions/${encodeURIComponent(actionId)}`),
  getVehicleVerifications: (vehicleId: string) =>
    fetchJson<LiveVerification[]>(`/api/v1/verification/vehicles/${encodeURIComponent(vehicleId)}`),

  // 9. Analytics Engine
  getAnalyticsSummary: () => fetchJson<Record<string, any>>('/api/v1/analytics/summary'),

  // 10. Fuel Intelligence
  getFuelFleetSummary: () => fetchJson<Record<string, any>>('/api/v1/fuel/fleet-summary'),
  getFuelAlerts: (limit = 50) =>
    fetchJson<Record<string, any>>(`/api/v1/fuel/alerts?limit=${limit}`),
  getVehicleFuelCurrent: (vehicleId: string) =>
    fetchJson<Record<string, any>>(`/api/v1/fuel/vehicles/${encodeURIComponent(vehicleId)}/current`),

  // 11. Tyre Intelligence
  getTyresFleetSummary: () => fetchJson<Record<string, any>>('/api/v1/tyres/fleet-summary'),
  getTyreAlerts: (limit = 50) =>
    fetchJson<Record<string, any>>(`/api/v1/tyres/alerts?limit=${limit}`),
  getVehicleTyresCurrent: (vehicleId: string) =>
    fetchJson<Record<string, any>>(`/api/v1/tyres/vehicles/${encodeURIComponent(vehicleId)}/current`),
};

export function subscribeToIncidentUpdates(
  onEvent: (payload: Record<string, any>) => void,
  onStatusChange?: (status: WsConnectionStatus) => void
): () => void {
  if (typeof window === 'undefined' || typeof WebSocket === 'undefined') {
    onStatusChange?.('disconnected');
    return () => {};
  }
  const wsUrl = resolveWsUrl('/api/v1/incidents/ws');
  let ws: WebSocket | null = null;
  let closed = false;
  let retryDelay = 1500;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;

  const connect = () => {
    if (closed) return;
    try {
      ws = new WebSocket(wsUrl);
      ws.onopen = () => {
        retryDelay = 1500;
        onStatusChange?.('connected');
      };
      ws.onmessage = (msg) => {
        try {
          const data = JSON.parse(msg.data);
          onEvent(data);
        } catch {
          // ignore malformed frames
        }
      };
      ws.onerror = () => {
        // close triggers reconnect
      };
      ws.onclose = () => {
        if (closed) {
          onStatusChange?.('disconnected');
          return;
        }
        onStatusChange?.('reconnecting');
        retryTimer = setTimeout(() => {
          retryDelay = Math.min(retryDelay * 1.5, 10000);
          connect();
        }, retryDelay);
      };
    } catch {
      onStatusChange?.('disconnected');
    }
  };

  connect();

  return () => {
    closed = true;
    if (retryTimer) clearTimeout(retryTimer);
    if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
      ws.close();
    }
    onStatusChange?.('disconnected');
  };
}
