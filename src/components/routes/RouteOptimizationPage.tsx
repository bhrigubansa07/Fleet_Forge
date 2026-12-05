import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  Sparkles,
  Search,
  Bell,
  HelpCircle,
  Truck,
  Check,
  Edit3,
  Clock,
  Layers,
  Maximize2,
  Compass,
  Info,
  Building2,
  Package,
  Star,
  Home,
  CheckCircle2,
  ChevronDown,
  X,
  MapPin,
  RefreshCw,
} from 'lucide-react';
import { NavPage } from '../Sidebar';
import { EditStopsModal, RouteStop, CORRIDOR_CITY_COORDS } from './EditStopsModal';
import {
  fleetforgeApi,
  LiveVehicle,
  LivePlannedRoute,
  LiveRouteProposal,
} from '../../services/fleetforgeApi';

interface RouteOptimizationPageProps {
  onNavigate: (page: NavPage) => void;
  onBackToLanding?: () => void;
}

interface RouteAlternativeOption {
  id: string;
  label: string;
  source: 'tomtom' | 'simulated';
  distanceMeters: number;
  durationSeconds: number;
  polylineLatLngs: [number, number][];
  stops: RouteStop[];
  status: 'Proposed' | 'Approved' | 'Rejected';
  backendProposalId?: string;
}

interface ShipmentRouteBundle {
  shipmentId: string;
  vehicleId: string;
  vehicleName: string;
  driverName: string;
  originName: string;
  originCoords: [number, number];
  destinationName: string;
  destinationCoords: [number, number];
  departureTime: string;
  alternatives: [RouteAlternativeOption, RouteAlternativeOption];
  selectedAltIndex: 0 | 1;
}

// Module-level + sessionStorage caches to avoid reloading/recalculating on tab switches or page reloads
const SS_SHIPMENTS_KEY = 'ff_route_opt_shipments_v1';
const SS_BUNDLES_KEY = 'ff_route_opt_bundles_v1';

type CachedShipmentEntry = {
  shipmentId: string;
  vehicle: LiveVehicle;
  route: LivePlannedRoute;
  proposals: LiveRouteProposal[];
};

function readSessionShipments(): CachedShipmentEntry[] {
  try {
    const raw = sessionStorage.getItem(SS_SHIPMENTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeSessionShipments(list: CachedShipmentEntry[]): void {
  try {
    sessionStorage.setItem(SS_SHIPMENTS_KEY, JSON.stringify(list));
  } catch {
    // ignore quota errors
  }
}

function readSessionBundles(): Map<string, ShipmentRouteBundle> {
  const map = new Map<string, ShipmentRouteBundle>();
  try {
    const raw = sessionStorage.getItem(SS_BUNDLES_KEY);
    if (!raw) return map;
    const entries = JSON.parse(raw);
    if (Array.isArray(entries)) {
      for (const [k, v] of entries) {
        if (typeof k === 'string' && v) map.set(k, v);
      }
    }
  } catch {
    // ignore
  }
  return map;
}

function writeSessionBundles(map: Map<string, ShipmentRouteBundle>): void {
  try {
    sessionStorage.setItem(SS_BUNDLES_KEY, JSON.stringify(Array.from(map.entries())));
  } catch {
    // ignore quota errors
  }
}

let cachedTenShipments: CachedShipmentEntry[] = readSessionShipments();
const bundleCache = readSessionBundles();
const geocodeStopCache = new Map<string, string>();

function downsampleLatLngs(coords: Array<[number, number]>, maxPoints = 180): [number, number][] {
  if (!coords || coords.length === 0) return [];
  const latLngs: [number, number][] = coords.map(([lon, lat]) => [lat, lon]);
  if (latLngs.length <= maxPoints) return latLngs;
  const step = (latLngs.length - 1) / (maxPoints - 1);
  const out: [number, number][] = [];
  for (let i = 0; i < maxPoints - 1; i++) {
    out.push(latLngs[Math.round(i * step)]);
  }
  out.push(latLngs[latLngs.length - 1]);
  return out;
}

function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function formatDuration(seconds: number): string {
  const mins = Math.max(1, Math.round(seconds / 60));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h}h ${m}m` : `${m} min`;
}

function formatEtaFromOffset(baseIso: string | null | undefined, offsetSeconds: number): string {
  const base = baseIso ? new Date(baseIso) : new Date();
  const dt = new Date((Number.isNaN(base.getTime()) ? Date.now() : base.getTime()) + offsetSeconds * 1000);
  return dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

async function resolveCityLabel(lat: number, lon: number, fallbackIdx: number): Promise<string> {
  const key = `${lat.toFixed(2)},${lon.toFixed(2)}`;
  const cached = geocodeStopCache.get(key);
  if (cached) return cached;

  // Fast local lookup against known corridor cities (<0.25 deg) before hitting network reverse-geocode
  let bestCity: string | null = null;
  let bestDist = 0.25;
  for (const [cityName, [cLat, cLon]] of Object.entries(CORRIDOR_CITY_COORDS)) {
    const d = Math.hypot(lat - cLat, lon - cLon);
    if (d < bestDist) {
      bestDist = d;
      bestCity = cityName;
    }
  }
  if (bestCity) {
    geocodeStopCache.set(key, bestCity);
    return bestCity;
  }

  try {
    const res = await fleetforgeApi.reverseGeocode(lat, lon);
    const label =
      res.city && res.subdivision
        ? `${res.subdivision}, ${res.city}`
        : res.city || res.subdivision || res.street || `Waypoint ${fallbackIdx}`;
    geocodeStopCache.set(key, label);
    return label;
  } catch {
    return `Corridor Stop ${fallbackIdx}`;
  }
}

async function extractIntermediateStops(
  polylineLatLngs: [number, number][],
  totalDurationSeconds: number,
  departureIso: string | null | undefined,
  altTag: string,
  stopCount = 8
): Promise<RouteStop[]> {
  if (polylineLatLngs.length < 2) return [];
  const fractions = Array.from({ length: stopCount }, (_, i) => (i + 1) / (stopCount + 1));

  const sampled = fractions.map((f) => {
    const idx = Math.min(
      polylineLatLngs.length - 1,
      Math.max(0, Math.round(f * (polylineLatLngs.length - 1)))
    );
    return { f, coords: polylineLatLngs[idx] };
  });

  const names = await Promise.all(
    sampled.map((s, idx) => resolveCityLabel(s.coords[0], s.coords[1], idx + 1))
  );

  return sampled.map((s, idx) => {
    const etaStr = formatEtaFromOffset(departureIso, s.f * totalDurationSeconds);
    const winEnd = formatEtaFromOffset(departureIso, s.f * totalDurationSeconds + 1800);
    return {
      id: `${altTag}-stop-${idx + 1}`,
      order: idx + 1,
      customer: `Stop ${idx + 1}`,
      location: names[idx],
      window: `${etaStr} – ${winEnd}`,
      eta: etaStr,
      lat: s.coords[0],
      lon: s.coords[1],
      isViolet: idx === 1 || idx === 3 || idx === 6,
    };
  });
}

function buildSimulatedAlternative(
  primaryLatLngs: [number, number][],
  primaryDist: number,
  primaryDur: number
): { latLngs: [number, number][]; dist: number; dur: number } {
  // Deterministic lateral offset along midpoint to represent a secondary bypass corridor
  const n = primaryLatLngs.length;
  const shifted: [number, number][] = primaryLatLngs.map(([lat, lon], idx) => {
    const t = n > 1 ? idx / (n - 1) : 0;
    const bell = Math.sin(t * Math.PI);
    return [lat + bell * 0.045, lon + bell * 0.055];
  });
  return {
    latLngs: shifted,
    dist: Math.round(primaryDist * 1.07),
    dur: Math.round(primaryDur * 1.09),
  };
}

export const RouteOptimizationPage: React.FC<RouteOptimizationPageProps> = ({ onNavigate }) => {
  const [shipmentsList, setShipmentsList] = useState(cachedTenShipments);
  const [selectedShipmentId, setSelectedShipmentId] = useState<string>(
    cachedTenShipments[0]?.shipmentId || ''
  );
  const [activeBundle, setActiveBundle] = useState<ShipmentRouteBundle | null>(
    cachedTenShipments[0] ? bundleCache.get(cachedTenShipments[0].shipmentId) || null : null
  );
  const [isLoadingShipments, setIsLoadingShipments] = useState(cachedTenShipments.length === 0);
  const [isCalculatingRoutes, setIsCalculatingRoutes] = useState(false);

  // Stop selection & editing state
  const [selectedStopId, setSelectedStopId] = useState<string | null>(null);
  const [isEditStopsOpen, setIsEditStopsOpen] = useState(false);
  const [isRecalculating, setIsRecalculating] = useState(false);

  // Dropdown & UI state
  const [isRouteDropdownOpen, setIsRouteDropdownOpen] = useState(false);
  const [routeSearchQuery, setRouteSearchQuery] = useState('');
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [mapReady, setMapReady] = useState(false);

  // Map refs
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const primaryPolylineRef = useRef<L.Polyline | null>(null);
  const secondaryPolylineRef = useRef<L.Polyline | null>(null);
  const markersRef = useRef<L.Marker[]>([]);
  const activeCalcSeqRef = useRef<number>(0);
  const routeSubmitLockRef = useRef<boolean>(false);

  // 1. Load 10 Shipments from live backend (render cached immediately, always sync latest active routes from Supabase)
  useEffect(() => {
    if (cachedTenShipments.length === 10) {
      setIsLoadingShipments(false);
      if (!selectedShipmentId) {
        setSelectedShipmentId(cachedTenShipments[0].shipmentId);
      }
    }

    let mounted = true;
    async function loadTenShipments() {
      if (cachedTenShipments.length !== 10) {
        setIsLoadingShipments(true);
      }
      try {
        const [vehRes, routesRes] = await Promise.all([
          fleetforgeApi.getFleetVehicles(100),
          fleetforgeApi.getRoutesOverview(100, false),
        ]);

        if (!mounted) return;

        const vehicles = vehRes?.items ?? [];
        const routes = routesRes?.routes ?? [];
        const proposals = routesRes?.proposals ?? [];

        const routeByShp = new Map<string, LivePlannedRoute>();
        const routeByVeh = new Map<string, LivePlannedRoute>();
        routes.forEach((r) => {
          if (r.shipment_id) routeByShp.set(r.shipment_id, r);
          routeByVeh.set(r.vehicle_id, r);
        });

        const candidates: typeof cachedTenShipments = [];
        const seenCorridors = new Set<string>();

        const sortedVehicles = [...vehicles].sort((a, b) =>
          (a.assigned_delivery || a.vehicle_id).localeCompare(b.assigned_delivery || b.vehicle_id)
        );

        for (const v of sortedVehicles) {
          const shpId = v.assigned_delivery;
          if (!shpId) continue;
          const r = routeByShp.get(shpId) || routeByVeh.get(v.vehicle_id);
          if (!r?.origin?.coordinates || !r?.destination?.coordinates) continue;

          // Prioritize distinct long-haul corridors first for rich 7-8 stop routes
          const corridorKey = `${r.origin.city || ''}->${r.destination.city || ''}`;
          if (seenCorridors.has(corridorKey) && candidates.length < 10) continue;
          seenCorridors.add(corridorKey);

          candidates.push({
            shipmentId: shpId,
            vehicle: v,
            route: r,
            proposals: proposals.filter((p) => p.vehicle_id === v.vehicle_id),
          });
          if (candidates.length >= 10) break;
        }

        // Fill up to 10 if fewer than 10 unique corridors
        if (candidates.length < 10) {
          for (const v of sortedVehicles) {
            const shpId = v.assigned_delivery;
            if (!shpId || candidates.some((c) => c.shipmentId === shpId)) continue;
            const r = routeByShp.get(shpId) || routeByVeh.get(v.vehicle_id);
            if (!r?.origin?.coordinates || !r?.destination?.coordinates) continue;
            candidates.push({
              shipmentId: shpId,
              vehicle: v,
              route: r,
              proposals: proposals.filter((p) => p.vehicle_id === v.vehicle_id),
            });
            if (candidates.length >= 10) break;
          }
        }

        candidates.forEach((c) => {
          const prev = cachedTenShipments.find((p) => p.shipmentId === c.shipmentId);
          if (prev && (prev.route.id !== c.route.id || prev.route.updated_at !== c.route.updated_at)) {
            bundleCache.delete(c.shipmentId);
          }
        });
        cachedTenShipments = candidates;
        writeSessionShipments(candidates);
        writeSessionBundles(bundleCache);
        setShipmentsList(candidates);
        if (candidates.length > 0) {
          setSelectedShipmentId((prev) => prev || candidates[0].shipmentId);
        }
      } finally {
        if (mounted) setIsLoadingShipments(false);
      }
    }

    loadTenShipments();
    return () => {
      mounted = false;
    };
  }, []);

  // 2. Calculate or hydrate 2 TomTom route alternatives + 7-8 stops for selected shipment
  useEffect(() => {
    if (!selectedShipmentId || shipmentsList.length === 0) return;

    const cached = bundleCache.get(selectedShipmentId);
    if (cached) {
      setActiveBundle(cached);
      setSelectedStopId(null);
      setIsCalculatingRoutes(false);
      return;
    }

    const entry = shipmentsList.find((s) => s.shipmentId === selectedShipmentId);
    if (!entry) return;

    const reqId = ++activeCalcSeqRef.current;
    setIsCalculatingRoutes(true);
    setSelectedStopId(null);

    const originCoords: [number, number] = [
      entry.route.origin.coordinates![1],
      entry.route.origin.coordinates![0],
    ];
    const destCoords: [number, number] = [
      entry.route.destination.coordinates![1],
      entry.route.destination.coordinates![0],
    ];
    const originName = entry.route.origin.name || entry.route.origin.city || 'Origin Hub';
    const destName = entry.route.destination.name || entry.route.destination.city || 'Destination Hub';
    const depIso = entry.route.scheduled_departure || entry.route.created_at;

    async function computeAlternatives() {
      try {
        const calc = await fleetforgeApi.calculateTomTomRoute({
          origin_lat: originCoords[0],
          origin_lon: originCoords[1],
          dest_lat: destCoords[0],
          dest_lon: destCoords[1],
          max_alternatives: 1,
        });

        const primaryRaw = calc?.primary_route;
        const altRaw = calc?.alternative_routes?.[0];

        const pLatLngs = primaryRaw?.coordinates?.length
          ? downsampleLatLngs(primaryRaw.coordinates, 180)
          : downsampleLatLngs(entry!.route.route_coordinates, 60);
        const pDist = primaryRaw?.distance_meters ?? entry!.route.distance_meters;
        const pDur = primaryRaw?.travel_time_seconds ?? entry!.route.estimated_duration_seconds;

        let aLatLngs: [number, number][];
        let aDist: number;
        let aDur: number;
        let aSource: 'tomtom' | 'simulated' = 'tomtom';

        if (altRaw?.coordinates?.length) {
          aLatLngs = downsampleLatLngs(altRaw.coordinates, 180);
          aDist = altRaw.distance_meters;
          aDur = altRaw.travel_time_seconds;
        } else {
          const sim = buildSimulatedAlternative(pLatLngs, pDist, pDur);
          aLatLngs = sim.latLngs;
          aDist = sim.dist;
          aDur = sim.dur;
          aSource = 'simulated';
        }

        const [pStops, aStops] = await Promise.all([
          extractIntermediateStops(pLatLngs, pDur, depIso, `${selectedShipmentId}-alt1`, 8),
          extractIntermediateStops(aLatLngs, aDur, depIso, `${selectedShipmentId}-alt2`, 8),
        ]);

        const backendProp = entry!.proposals[0];
        const savedAltId = entry!.route.alternative_id || entry!.route.destination?.alternative_id;
        const savedApproval = entry!.route.approval_status || entry!.route.destination?.approval_status;
        const savedStops = (entry!.route.ordered_stops?.length
          ? entry!.route.ordered_stops
          : entry!.route.destination?.stops) as RouteStop[] | undefined;

        const r1Id = `${selectedShipmentId}-R1`;
        const r2Id = `${selectedShipmentId}-R2`;
        const isR1Active = savedAltId === r1Id;
        const isR2Active = savedAltId === r2Id || (!savedAltId && entry!.route.source === 'tomtom_bypass');

        const alt1: RouteAlternativeOption = {
          id: r1Id,
          label: 'Route 1 · Fastest Corridor',
          source: primaryRaw ? 'tomtom' : 'simulated',
          distanceMeters: isR1Active && entry!.route.distance_meters ? entry!.route.distance_meters : pDist,
          durationSeconds: isR1Active && entry!.route.estimated_duration_seconds ? entry!.route.estimated_duration_seconds : pDur,
          polylineLatLngs:
            isR1Active && entry!.route.route_coordinates?.length >= 2
              ? downsampleLatLngs(entry!.route.route_coordinates, 60)
              : pLatLngs,
          stops: isR1Active && savedStops?.length ? savedStops : pStops,
          status: isR1Active && savedApproval === 'APPROVED' ? 'Approved' : 'Proposed',
        };

        const alt2: RouteAlternativeOption = {
          id: r2Id,
          label: aSource === 'tomtom' ? 'Route 2 · Alternative Route' : 'Route 2 · Simulated Bypass',
          source: aSource,
          distanceMeters: isR2Active && entry!.route.distance_meters ? entry!.route.distance_meters : aDist,
          durationSeconds: isR2Active && entry!.route.estimated_duration_seconds ? entry!.route.estimated_duration_seconds : aDur,
          polylineLatLngs:
            isR2Active && entry!.route.route_coordinates?.length >= 2
              ? downsampleLatLngs(entry!.route.route_coordinates, 60)
              : aLatLngs,
          stops: isR2Active && savedStops?.length ? savedStops : aStops,
          status:
            (isR2Active && savedApproval === 'APPROVED') || backendProp?.status === 'APPROVED'
              ? 'Approved'
              : backendProp?.status === 'REJECTED'
              ? 'Rejected'
              : 'Proposed',
          backendProposalId: backendProp?.id,
        };

        const bundle: ShipmentRouteBundle = {
          shipmentId: entry!.shipmentId,
          vehicleId: entry!.vehicle.vehicle_id,
          vehicleName: `${entry!.vehicle.make} ${entry!.vehicle.model} (${entry!.vehicle.vehicle_id})`,
          driverName: entry!.vehicle.assigned_driver || 'Unassigned',
          originName,
          originCoords,
          destinationName: destName,
          destinationCoords: destCoords,
          departureTime: formatEtaFromOffset(depIso, 0),
          alternatives: [alt1, alt2],
          selectedAltIndex: isR2Active ? 1 : 0,
        };

        bundleCache.set(selectedShipmentId, bundle);
        writeSessionBundles(bundleCache);
        if (reqId === activeCalcSeqRef.current) {
          setActiveBundle(bundle);
          setIsCalculatingRoutes(false);
        }
      } catch {
        // Fallback deterministic route if TomTom API call fails
        const fallbackLatLngs = downsampleLatLngs(entry!.route.route_coordinates, 60);
        const pDist = entry!.route.distance_meters || 120000;
        const pDur = entry!.route.estimated_duration_seconds || 7200;
        const sim = buildSimulatedAlternative(fallbackLatLngs, pDist, pDur);
        const [pStops, aStops] = await Promise.all([
          extractIntermediateStops(fallbackLatLngs, pDur, depIso, `${selectedShipmentId}-alt1`, 7),
          extractIntermediateStops(sim.latLngs, sim.dur, depIso, `${selectedShipmentId}-alt2`, 7),
        ]);
        const bundle: ShipmentRouteBundle = {
          shipmentId: entry!.shipmentId,
          vehicleId: entry!.vehicle.vehicle_id,
          vehicleName: `${entry!.vehicle.make} ${entry!.vehicle.model} (${entry!.vehicle.vehicle_id})`,
          driverName: entry!.vehicle.assigned_driver || 'Unassigned',
          originName,
          originCoords,
          destinationName: destName,
          destinationCoords: destCoords,
          departureTime: formatEtaFromOffset(depIso, 0),
          alternatives: [
            {
              id: `${selectedShipmentId}-R1`,
              label: 'Route 1 · Primary Corridor',
              source: 'simulated',
              distanceMeters: pDist,
              durationSeconds: pDur,
              polylineLatLngs: fallbackLatLngs,
              stops: pStops,
              status: 'Proposed',
            },
            {
              id: `${selectedShipmentId}-R2`,
              label: 'Route 2 · Simulated Bypass',
              source: 'simulated',
              distanceMeters: sim.dist,
              durationSeconds: sim.dur,
              polylineLatLngs: sim.latLngs,
              stops: aStops,
              status: 'Proposed',
            },
          ],
          selectedAltIndex: 0,
        };
        bundleCache.set(selectedShipmentId, bundle);
        writeSessionBundles(bundleCache);
        if (reqId === activeCalcSeqRef.current) {
          setActiveBundle(bundle);
          setIsCalculatingRoutes(false);
        }
      }
    }

    computeAlternatives();
  }, [selectedShipmentId, shipmentsList]);

  // Initialize Leaflet Map
  useEffect(() => {
    if (!mapContainerRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [14.6, 77.6],
      zoom: 7,
      zoomControl: false,
      attributionControl: false,
    });

    mapInstanceRef.current = map;

    L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}',
      { maxZoom: 16 }
    ).addTo(map);

    L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
      { maxZoom: 16, pane: 'overlayPane' }
    ).addTo(map);

    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize();
    });
    resizeObserver.observe(mapContainerRef.current);

    setMapReady(true);

    return () => {
      resizeObserver.disconnect();
      map.remove();
      mapInstanceRef.current = null;
    };
  }, []);

  // Synchronize Map Polylines & Markers whenever activeBundle or selectedAltIndex or selectedStopId changes
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapReady || !activeBundle) return;

    // Clear previous polylines & markers
    if (primaryPolylineRef.current) {
      map.removeLayer(primaryPolylineRef.current);
      primaryPolylineRef.current = null;
    }
    if (secondaryPolylineRef.current) {
      map.removeLayer(secondaryPolylineRef.current);
      secondaryPolylineRef.current = null;
    }
    markersRef.current.forEach((m) => map.removeLayer(m));
    markersRef.current = [];

    const selectedAlt = activeBundle.alternatives[activeBundle.selectedAltIndex];
    const otherAlt = activeBundle.alternatives[activeBundle.selectedAltIndex === 0 ? 1 : 0];

    // 1. Draw unselected alternative as dashed grey line
    if (otherAlt.polylineLatLngs.length > 1) {
      secondaryPolylineRef.current = L.polyline(otherAlt.polylineLatLngs, {
        color: '#94A3B8',
        weight: 3,
        dashArray: '6, 6',
        opacity: 0.75,
        smoothFactor: 1,
      }).addTo(map);
    }

    // 2. Draw selected alternative as solid purple line
    if (selectedAlt.polylineLatLngs.length > 1) {
      primaryPolylineRef.current = L.polyline(selectedAlt.polylineLatLngs, {
        color: '#6C3BFF',
        weight: 4,
        opacity: 0.95,
        smoothFactor: 1,
      }).addTo(map);
    }

    // 3. Origin Marker (A - Dark/Green Home Pin)
    const originMarker = L.marker(activeBundle.originCoords, {
      icon: L.divIcon({
        className: 'route-origin-marker',
        html: `
          <div class="relative flex flex-col items-center cursor-pointer">
            <div class="w-7 h-7 rounded-full bg-[#10B981] border-2 border-white text-white font-bold text-xs flex items-center justify-center shadow-md">A</div>
          </div>
        `,
        iconSize: [28, 28],
        iconAnchor: [14, 14],
      }),
      zIndexOffset: 500,
    })
      .bindTooltip(`Origin: ${activeBundle.originName}`, { direction: 'top', offset: [0, -12] })
      .addTo(map);
    markersRef.current.push(originMarker);

    // 4. Destination Marker (B - Purple Flag Pin)
    const destMarker = L.marker(activeBundle.destinationCoords, {
      icon: L.divIcon({
        className: 'route-dest-marker',
        html: `
          <div class="relative flex flex-col items-center cursor-pointer">
            <div class="w-7 h-7 rounded-full bg-[#111113] border-2 border-white text-white font-bold text-xs flex items-center justify-center shadow-md">B</div>
          </div>
        `,
        iconSize: [28, 28],
        iconAnchor: [14, 14],
      }),
      zIndexOffset: 500,
    })
      .bindTooltip(`Destination: ${activeBundle.destinationName}`, { direction: 'top', offset: [0, -12] })
      .addTo(map);
    markersRef.current.push(destMarker);

    // 5. All 7-8 Intermediate Stops as Numbered Markers
    selectedAlt.stops.forEach((stop, idx) => {
      if (stop.lat == null || stop.lon == null) return;
      const isSelected = selectedStopId === stop.id;
      const bg = isSelected ? 'bg-[#6C3BFF] scale-125 ring-4 ring-[#6C3BFF]/30' : stop.isViolet ? 'bg-[#6C3BFF]' : 'bg-[#111113]';
      const marker = L.marker([stop.lat, stop.lon], {
        icon: L.divIcon({
          className: 'route-stop-marker',
          html: `
            <div class="w-6 h-6 rounded-full ${bg} border-2 border-white text-white font-mono text-[10px] font-bold flex items-center justify-center shadow-md transition-transform cursor-pointer">
              ${idx + 1}
            </div>
          `,
          iconSize: [24, 24],
          iconAnchor: [12, 12],
        }),
        zIndexOffset: isSelected ? 900 : 300,
      })
        .bindTooltip(`#${idx + 1} ${stop.location} (${stop.eta})`, {
          direction: 'top',
          offset: [0, -10],
          permanent: isSelected,
        })
        .on('click', () => {
          setSelectedStopId(stop.id);
        })
        .addTo(map);
      markersRef.current.push(marker);
    });

    // 6. Fit bounds to selected route
    const boundsPts: [number, number][] = [
      activeBundle.originCoords,
      ...selectedAlt.polylineLatLngs,
      activeBundle.destinationCoords,
    ];
    if (boundsPts.length >= 2) {
      map.fitBounds(L.latLngBounds(boundsPts), { padding: [46, 46], maxZoom: 12 });
    }
  }, [activeBundle, activeBundle?.selectedAltIndex, selectedStopId, mapReady]);

  // Helper to persist a route alternative to Supabase as the vehicle's active PlannedRoute
  const persistRouteToBackend = async (
    bundle: ShipmentRouteBundle,
    alt: RouteAlternativeOption,
    approvalStatus: 'SELECTED' | 'APPROVED'
  ) => {
    const entry = shipmentsList.find((s) => s.shipmentId === bundle.shipmentId);
    const routeCoordinatesLonLat: Array<[number, number]> = alt.polylineLatLngs.map(([lat, lon]) => [lon, lat]);
    const saved = await fleetforgeApi.activateVehicleRoute({
      vehicle_id: bundle.vehicleId,
      shipment_id: bundle.shipmentId,
      origin: {
        ...(entry?.route?.origin || {}),
        name: bundle.originName,
        coordinates: [bundle.originCoords[1], bundle.originCoords[0]],
      },
      destination: {
        ...(entry?.route?.destination || {}),
        name: bundle.destinationName,
        coordinates: [bundle.destinationCoords[1], bundle.destinationCoords[0]],
      },
      route_coordinates: routeCoordinatesLonLat,
      ordered_stops: alt.stops,
      distance_meters: alt.distanceMeters,
      estimated_duration_seconds: alt.durationSeconds,
      scheduled_eta: new Date(Date.now() + alt.durationSeconds * 1000).toISOString(),
      source: alt.source === 'tomtom' ? (alt.id.endsWith('-R2') ? 'tomtom_bypass' : 'tomtom') : 'simulated_bypass',
      route_label: alt.label,
      alternative_id: alt.id,
      approval_status: approvalStatus,
      approved_by: approvalStatus === 'APPROVED' ? 'Sarah (Dispatcher)' : undefined,
      proposal_id: alt.backendProposalId,
    });
    if (saved) {
      cachedTenShipments = cachedTenShipments.map((c) =>
        c.shipmentId === bundle.shipmentId ? { ...c, route: saved } : c
      );
      setShipmentsList((prev) =>
        prev.map((c) => (c.shipmentId === bundle.shipmentId ? { ...c, route: saved } : c))
      );
    }
    return saved;
  };

  // Switch between Alternative 1 and Alternative 2 and save as active route
  const handleSelectAlternative = async (idx: 0 | 1) => {
    if (!activeBundle || activeBundle.selectedAltIndex === idx || routeSubmitLockRef.current) return;
    routeSubmitLockRef.current = true;
    const updated: ShipmentRouteBundle = { ...activeBundle, selectedAltIndex: idx };
    bundleCache.set(updated.shipmentId, updated);
    setActiveBundle(updated);
    setSelectedStopId(null);

    const selected = updated.alternatives[idx];
    try {
      await persistRouteToBackend(
        updated,
        selected,
        selected.status === 'Approved' ? 'APPROVED' : 'SELECTED'
      );
      setToastMessage(`Saved ${selected.label} as active route for ${updated.vehicleId}`);
      setTimeout(() => setToastMessage(null), 3000);
    } catch (err) {
      console.error('Failed to persist selected route alternative', err);
    } finally {
      routeSubmitLockRef.current = false;
    }
  };

  // Recalculate route after editing/reordering/adding/removing stops
  const handleSaveAndRecalculateStops = async (editedStops: RouteStop[]) => {
    if (!activeBundle) return;
    setIsRecalculating(true);

    const normalizedStops = editedStops.map((s, idx) => {
      const known = CORRIDOR_CITY_COORDS[s.location];
      const lat = s.lat ?? known?.[0] ?? activeBundle.originCoords[0] + (idx + 1) * 0.15;
      const lon = s.lon ?? known?.[1] ?? activeBundle.originCoords[1] + (idx + 1) * 0.1;
      return {
        ...s,
        order: idx + 1,
        lat,
        lon,
      };
    });

    const waypoints: [number, number][] = [
      activeBundle.originCoords,
      ...normalizedStops.map((s) => [s.lat!, s.lon!] as [number, number]),
      activeBundle.destinationCoords,
    ];

    // Recalculate segments via TomTom when <= 4 waypoints or stitch segments cleanly
    let newPolyline: [number, number][] = [];
    let totalDist = 0;
    let totalDur = 0;

    try {
      const segmentPromises = [];
      for (let i = 0; i < waypoints.length - 1; i++) {
        segmentPromises.push(
          fleetforgeApi
            .calculateTomTomRoute({
              origin_lat: waypoints[i][0],
              origin_lon: waypoints[i][1],
              dest_lat: waypoints[i + 1][0],
              dest_lon: waypoints[i + 1][1],
              max_alternatives: 0,
            })
            .catch(() => null)
        );
      }
      const segments = await Promise.all(segmentPromises);

      segments.forEach((seg, i) => {
        const p = seg?.primary_route;
        if (p?.coordinates?.length) {
          const pts = downsampleLatLngs(p.coordinates, 30);
          newPolyline.push(...pts);
          totalDist += p.distance_meters || 0;
          totalDur += p.travel_time_seconds || 0;
        } else {
          const d = haversineMeters(
            waypoints[i][0],
            waypoints[i][1],
            waypoints[i + 1][0],
            waypoints[i + 1][1]
          );
          newPolyline.push(waypoints[i], waypoints[i + 1]);
          totalDist += d * 1.18;
          totalDur += (d * 1.18) / 14.5;
        }
      });
    } catch {
      newPolyline = waypoints;
      for (let i = 0; i < waypoints.length - 1; i++) {
        const d = haversineMeters(
          waypoints[i][0],
          waypoints[i][1],
          waypoints[i + 1][0],
          waypoints[i + 1][1]
        );
        totalDist += d * 1.18;
        totalDur += (d * 1.18) / 14.5;
      }
    }

    const updatedStops = normalizedStops.map((s, idx) => {
      const f = (idx + 1) / (normalizedStops.length + 1);
      return {
        ...s,
        eta: formatEtaFromOffset(null, f * totalDur),
      };
    });

    const newAlts: [RouteAlternativeOption, RouteAlternativeOption] = [...activeBundle.alternatives] as [
      RouteAlternativeOption,
      RouteAlternativeOption,
    ];
    newAlts[activeBundle.selectedAltIndex] = {
      ...newAlts[activeBundle.selectedAltIndex],
      distanceMeters: totalDist,
      durationSeconds: totalDur,
      polylineLatLngs: newPolyline,
      stops: updatedStops,
      status: 'Proposed',
    };

    const updatedBundle: ShipmentRouteBundle = {
      ...activeBundle,
      alternatives: newAlts,
    };
    bundleCache.set(updatedBundle.shipmentId, updatedBundle);
    setActiveBundle(updatedBundle);
    setIsRecalculating(false);
    setToastMessage(
      `Recalculated ${updatedStops.length} stops · ${(totalDist / 1000).toFixed(1)} km · ${formatDuration(totalDur)}`
    );
    setTimeout(() => setToastMessage(null), 3500);
  };

  // Approve / Reject selected alternative
  const handleUpdateRouteStatus = async (status: 'Approved' | 'Rejected') => {
    if (!activeBundle || routeSubmitLockRef.current) return;
    const alt = activeBundle.alternatives[activeBundle.selectedAltIndex];
    if (alt.status === status) return;
    routeSubmitLockRef.current = true;

    try {
      if (status === 'Approved') {
        await persistRouteToBackend(activeBundle, alt, 'APPROVED');
      } else if (alt.backendProposalId) {
        await fleetforgeApi.rejectRouteProposal(alt.backendProposalId);
      }
    } catch (err) {
      console.error('Failed to persist route approval/rejection', err);
    } finally {
      routeSubmitLockRef.current = false;
    }

    const newAlts: [RouteAlternativeOption, RouteAlternativeOption] = [...activeBundle.alternatives] as [
      RouteAlternativeOption,
      RouteAlternativeOption,
    ];
    newAlts[activeBundle.selectedAltIndex] = {
      ...alt,
      status,
    };

    const updated: ShipmentRouteBundle = {
      ...activeBundle,
      alternatives: newAlts,
    };
    bundleCache.set(updated.shipmentId, updated);
    setActiveBundle(updated);
    setToastMessage(
      status === 'Approved'
        ? `Approved ${alt.label} for ${activeBundle.shipmentId}`
        : `Rejected ${alt.label} for ${activeBundle.shipmentId}`
    );
    setTimeout(() => setToastMessage(null), 3500);
  };

  const filteredShipments = useMemo(() => {
    if (!routeSearchQuery.trim()) return shipmentsList;
    const q = routeSearchQuery.toLowerCase();
    return shipmentsList.filter(
      (s) =>
        s.shipmentId.toLowerCase().includes(q) ||
        s.vehicle.vehicle_id.toLowerCase().includes(q) ||
        (s.route.origin.name || '').toLowerCase().includes(q) ||
        (s.route.destination.name || '').toLowerCase().includes(q)
    );
  }, [shipmentsList, routeSearchQuery]);

  const selectedAlt = activeBundle?.alternatives[activeBundle.selectedAltIndex] || null;
  const otherAlt = activeBundle?.alternatives[activeBundle.selectedAltIndex === 0 ? 1 : 0] || null;

  const distDeltaKm =
    selectedAlt && otherAlt
      ? (selectedAlt.distanceMeters - otherAlt.distanceMeters) / 1000
      : 0;
  const durDeltaMin =
    selectedAlt && otherAlt
      ? Math.round((selectedAlt.durationSeconds - otherAlt.durationSeconds) / 60)
      : 0;

  const selectedStop = selectedAlt?.stops.find((s) => s.id === selectedStopId) || null;

  return (
    <main className="flex-1 min-w-0 flex flex-col px-4 sm:px-6 lg:px-7 py-2.5 sm:py-3 overflow-y-auto bg-white">
      <div className="w-full max-w-[1620px] mx-auto flex flex-col gap-3">
        {/* HEADER */}
        <header className="flex flex-col md:flex-row items-start md:items-center justify-between gap-2.5 pb-1 border-b border-neutral-100">
          <div>
            <div className="text-[10px] font-mono tracking-wider uppercase text-neutral-400 font-semibold">
              OPERATIONS / ROUTE OPTIMIZATION · {shipmentsList.length} SHIPMENTS
            </div>
            <h1 className="text-2xl sm:text-[26px] font-normal tracking-tight text-[#111113] mt-0.5 leading-tight font-sans">
              Route optimization
            </h1>
          </div>

          <div className="flex items-center flex-wrap gap-2.5">
            <div className="relative flex items-center bg-[#F3F4F6] rounded-full pl-3.5 pr-3 h-9 text-[12px] text-[#111113] w-48 sm:w-60">
              <Search className="w-3.5 h-3.5 text-neutral-400 mr-2 shrink-0" />
              <input
                type="text"
                value={routeSearchQuery}
                onChange={(e) => setRouteSearchQuery(e.target.value)}
                onFocus={() => setIsRouteDropdownOpen(true)}
                placeholder="Search shipment, city..."
                className="bg-transparent border-none outline-none text-xs text-[#111113] placeholder-neutral-400 w-full font-sans"
              />
            </div>

            <button
              type="button"
              onClick={() => setIsEditStopsOpen(true)}
              disabled={!selectedAlt}
              className="flex items-center gap-1.5 bg-white border border-neutral-200/90 hover:bg-neutral-50 text-neutral-700 text-xs font-semibold px-3.5 h-9 rounded-full shadow-2xs transition-colors cursor-pointer disabled:opacity-50"
            >
              <Edit3 className="w-3.5 h-3.5 text-neutral-500" />
              <span>Edit stops</span>
            </button>

            <button
              type="button"
              onClick={() => handleUpdateRouteStatus('Approved')}
              disabled={!selectedAlt}
              className="flex items-center gap-1.5 bg-[#111113] hover:bg-neutral-800 text-white text-xs font-semibold px-4 h-9 rounded-full shadow-xs transition-colors cursor-pointer disabled:opacity-50"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Approve route</span>
            </button>

            <button className="w-9 h-9 rounded-full border border-neutral-200/90 bg-white flex items-center justify-center text-neutral-700 hover:bg-neutral-50 transition-colors cursor-pointer shadow-2xs">
              <Bell className="w-4 h-4" />
            </button>

            <button className="w-9 h-9 rounded-full border border-neutral-200/90 bg-white flex items-center justify-center text-neutral-700 hover:bg-neutral-50 transition-colors cursor-pointer shadow-2xs">
              <HelpCircle className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* MAIN 2-COLUMN WORKSPACE (Moved straight up — Live Route Intelligence container removed) */}
        <div className="flex flex-col lg:flex-row gap-3.5 items-stretch w-full min-h-[760px]">
          {/* LEFT PANEL (~33%) */}
          <div className="w-full lg:w-[33%] shrink-0 flex flex-col bg-[#F9FAFB] rounded-[22px] p-3.5 sm:p-4 border border-neutral-200/70 shadow-2xs gap-3">
            {/* 1. SHIPMENT SELECTOR */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setIsRouteDropdownOpen((prev) => !prev)}
                className="w-full flex items-center justify-between text-left cursor-pointer focus:outline-none group"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <h2 className="text-sm sm:text-[15px] font-bold text-[#111113] group-hover:text-[#6C3BFF] transition-colors truncate">
                      {activeBundle
                        ? `${activeBundle.shipmentId} · ${activeBundle.originName.split(',')[0]} → ${activeBundle.destinationName.split(',')[0]}`
                        : isLoadingShipments
                        ? 'Loading 10 shipments...'
                        : selectedShipmentId}
                    </h2>
                    <ChevronDown
                      className={`w-4 h-4 text-neutral-400 shrink-0 transition-transform ${
                        isRouteDropdownOpen ? 'rotate-180 text-[#6C3BFF]' : ''
                      }`}
                    />
                  </div>
                  {activeBundle && (
                    <div className="flex items-center gap-2 text-[11px] text-neutral-500 mt-0.5 font-medium">
                      <span className="font-bold text-[#111113]">{activeBundle.vehicleId}</span>
                      <span>·</span>
                      <span>{activeBundle.driverName}</span>
                      <span>·</span>
                      <span>Dep {activeBundle.departureTime}</span>
                    </div>
                  )}
                </div>
              </button>

              {/* 10-Shipment Dropdown */}
              {isRouteDropdownOpen && (
                <div className="absolute top-full left-0 mt-2 z-50 w-full bg-white rounded-2xl border border-neutral-200 shadow-xl p-2 flex flex-col gap-1.5">
                  <div className="max-h-[260px] overflow-y-auto space-y-1 divide-y divide-neutral-100">
                    {filteredShipments.map((s) => {
                      const isSel = s.shipmentId === selectedShipmentId;
                      return (
                        <button
                          key={s.shipmentId}
                          type="button"
                          onClick={() => {
                            setSelectedShipmentId(s.shipmentId);
                            setIsRouteDropdownOpen(false);
                          }}
                          className={`w-full p-2.5 rounded-xl text-left transition-all flex items-center justify-between gap-2 cursor-pointer ${
                            isSel
                              ? 'bg-[#FAF7FE] border border-[#6C3BFF]/40 text-[#111113]'
                              : 'hover:bg-neutral-50 border border-transparent'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="font-mono font-bold text-xs text-[#111113]">
                              {s.shipmentId} · {s.vehicle.vehicle_id}
                            </div>
                            <div className="text-[11px] text-neutral-500 truncate mt-0.5">
                              <span className="font-semibold text-neutral-700">
                                {(s.route.origin.name || s.route.origin.city || 'Origin').split(',')[0]}
                              </span>{' '}
                              →{' '}
                              <span className="font-semibold text-neutral-700">
                                {(s.route.destination.name || s.route.destination.city || 'Destination').split(',')[0]}
                              </span>
                            </div>
                          </div>
                          {isSel && <Check className="w-3.5 h-3.5 text-[#6C3BFF] shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* 2. TWO ROUTE ALTERNATIVES SELECTOR */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-neutral-400 font-bold">
                <span>ROUTE ALTERNATIVES (2)</span>
                {isCalculatingRoutes && (
                  <span className="text-[#6C3BFF] flex items-center gap-1">
                    <RefreshCw className="w-3 h-3 animate-spin" />
                    Calculating Route Intelligence...
                  </span>
                )}
              </div>

              {activeBundle ? (
                <div className="grid grid-cols-1 gap-2">
                  {activeBundle.alternatives.map((alt, idx) => {
                    const isSelected = activeBundle.selectedAltIndex === idx;
                    const peer = activeBundle.alternatives[idx === 0 ? 1 : 0];
                    const dKm = (alt.distanceMeters - peer.distanceMeters) / 1000;
                    const dMin = Math.round((alt.durationSeconds - peer.durationSeconds) / 60);

                    return (
                      <button
                        key={alt.id}
                        type="button"
                        onClick={() => handleSelectAlternative(idx as 0 | 1)}
                        className={`w-full text-left p-2.5 rounded-xl border transition-all cursor-pointer ${
                          isSelected
                            ? 'bg-white border-2 border-[#6C3BFF] shadow-xs'
                            : 'bg-white/70 border-neutral-200/80 hover:border-neutral-300'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className={`w-2 h-2 rounded-full shrink-0 ${
                                isSelected ? 'bg-[#6C3BFF]' : 'bg-neutral-400'
                              }`}
                            />
                            <span className="text-xs font-bold text-[#111113] truncate">{alt.label}</span>
                          </div>
                          <span
                            className={`text-[9.5px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                              alt.status === 'Approved'
                                ? 'bg-[#E8F8CE] text-[#3B6506]'
                                : alt.status === 'Rejected'
                                ? 'bg-red-50 text-[#F0484A]'
                                : 'bg-[#EEE9FF] text-[#6C3BFF]'
                            }`}
                          >
                            {alt.status}
                          </span>
                        </div>

                        <div className="flex items-center justify-between mt-1.5 text-[11px]">
                          <div className="font-mono">
                            <strong className="text-[#111113]">
                              {(alt.distanceMeters / 1000).toFixed(1)} km
                            </strong>{' '}
                            ·{' '}
                            <strong className="text-[#111113]">{formatDuration(alt.durationSeconds)}</strong>{' '}
                            · <span className="text-neutral-500">{alt.stops.length} stops</span>
                          </div>
                          <span
                            className={`font-mono text-[10px] font-bold ${
                              dMin <= 0 ? 'text-emerald-700' : 'text-amber-700'
                            }`}
                          >
                            {dKm >= 0 ? '+' : ''}
                            {dKm.toFixed(1)} km · {dMin >= 0 ? '+' : ''}
                            {dMin}m
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="p-4 rounded-xl bg-white border border-neutral-200/80 text-xs text-neutral-400 text-center">
                  {isCalculatingRoutes ? 'Fetching Route Intelligence alternatives...' : 'Select a shipment'}
                </div>
              )}
            </div>

            {/* Selected Stop Detail Banner (if user clicked a stop or marker) */}
            {selectedStop && (
              <div className="p-2.5 rounded-xl bg-[#F5F0FF] border border-[#E9D5FF] flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <div className="text-[9.5px] font-mono font-bold text-[#6C3BFF] uppercase">
                    SELECTED STOP #{selectedStop.order}
                  </div>
                  <div className="font-bold text-[#111113] truncate">{selectedStop.location}</div>
                  <div className="text-[10px] text-neutral-600 font-mono">
                    ETA {selectedStop.eta} ·{' '}
                    {selectedStop.lat != null && selectedStop.lon != null
                      ? `${selectedStop.lat.toFixed(3)}, ${selectedStop.lon.toFixed(3)}`
                      : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedStopId(null)}
                  className="text-neutral-400 hover:text-neutral-700 p-1 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* 3. INTERMEDIATE CITIES / STOPS LIST (7-8 Stops in Geographical Order) */}
            <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-neutral-400 font-bold pt-1 border-t border-neutral-200/60">
              <span>INTERMEDIATE STOPS ({selectedAlt?.stops.length || 0})</span>
              <button
                type="button"
                onClick={() => setIsEditStopsOpen(true)}
                className="text-[#6C3BFF] hover:underline cursor-pointer normal-case font-sans font-semibold"
              >
                Edit / Reorder
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-1 pr-1 divide-y divide-neutral-200/50 max-h-[380px]">
              {selectedAlt?.stops.map((stop, idx) => {
                const orderNum = idx + 1;
                const isSelected = selectedStopId === stop.id;
                const badgeBg = isSelected || stop.isViolet ? 'bg-[#6C3BFF]' : 'bg-[#111113]';

                return (
                  <div
                    key={stop.id}
                    onClick={() => setSelectedStopId(isSelected ? null : stop.id)}
                    className={`flex items-center justify-between py-2 text-xs px-2 rounded-lg transition-colors cursor-pointer ${
                      isSelected ? 'bg-[#FAF7FE] border border-[#6C3BFF]/40' : 'hover:bg-neutral-100/70'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-5 h-5 rounded-full ${badgeBg} text-white font-mono text-[10px] font-bold flex items-center justify-center shrink-0`}
                      >
                        {orderNum}
                      </span>
                      <div className="min-w-0">
                        <div className="font-bold text-[#111113] text-[12px] truncate">{stop.location}</div>
                        <div className="text-[10px] text-neutral-400 truncate">Window {stop.window}</div>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="font-mono text-[11px] font-bold text-[#111113]">{stop.eta}</div>
                      <div className="text-[9px] text-neutral-400 font-mono">ETA</div>
                    </div>
                  </div>
                );
              })}

              {activeBundle && (
                <div className="flex items-center justify-between py-2.5 text-xs text-neutral-600 font-medium px-2 border-t border-neutral-200">
                  <div className="flex items-center gap-2 min-w-0">
                    <Home className="w-3.5 h-3.5 text-[#111113] shrink-0" />
                    <span className="text-[11.5px] font-bold text-[#111113] truncate">
                      Dest: {activeBundle.destinationName.split(',')[0]}
                    </span>
                  </div>
                  <div className="font-mono text-[11px] font-bold text-[#6C3BFF] shrink-0">
                    {selectedAlt ? formatEtaFromOffset(null, selectedAlt.durationSeconds) : '--'}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* RIGHT PANEL: INTERACTIVE LEAFLET ROUTE MAP (~67%) */}
          <div className="w-full lg:w-[67%] flex-1 relative rounded-[22px] border border-neutral-200/90 shadow-2xs overflow-hidden min-h-[580px] bg-neutral-100">
            <div ref={mapContainerRef} className="w-full h-full min-h-[580px] z-0" />

            {/* Top Left Route Legend */}
            {selectedAlt && otherAlt && (
              <div className="absolute top-4 left-4 z-[400] flex items-center gap-3 bg-white/95 backdrop-blur-md px-3.5 py-1.5 rounded-full border border-neutral-200/90 shadow-md text-xs">
                <div className="flex items-center gap-1.5 text-[#6C3BFF] font-bold">
                  <span className="w-4 h-0.5 bg-[#6C3BFF]" />
                  <span>
                    Selected ({selectedAlt.source === 'tomtom' ? 'Route Intelligence' : 'Simulated'}) ·{' '}
                    {(selectedAlt.distanceMeters / 1000).toFixed(1)} km
                  </span>
                </div>
                <span className="text-neutral-300">|</span>
                <div className="flex items-center gap-1.5 text-neutral-500">
                  <span className="w-4 border-t-2 border-dashed border-neutral-400" />
                  <span className="font-medium">
                    Alternative · {(otherAlt.distanceMeters / 1000).toFixed(1)} km
                  </span>
                </div>
              </div>
            )}

            {/* Top Right Map Control Buttons */}
            <div className="absolute top-4 right-4 z-[400] flex flex-col gap-1.5 bg-white/95 backdrop-blur-md p-1 rounded-xl border border-neutral-200/90 shadow-md text-neutral-600">
              <button
                type="button"
                onClick={() => mapInstanceRef.current?.zoomIn()}
                className="w-7 h-7 flex items-center justify-center hover:bg-neutral-100 rounded-lg cursor-pointer text-xs font-bold"
                title="Zoom in"
              >
                +
              </button>
              <button
                type="button"
                onClick={() => mapInstanceRef.current?.zoomOut()}
                className="w-7 h-7 flex items-center justify-center hover:bg-neutral-100 rounded-lg cursor-pointer text-xs font-bold"
                title="Zoom out"
              >
                −
              </button>
              <div className="w-full h-[1px] bg-neutral-100" />
              <button
                type="button"
                onClick={() => {
                  if (mapInstanceRef.current && activeBundle && selectedAlt) {
                    const pts: [number, number][] = [
                      activeBundle.originCoords,
                      ...selectedAlt.polylineLatLngs,
                      activeBundle.destinationCoords,
                    ];
                    mapInstanceRef.current.fitBounds(L.latLngBounds(pts), {
                      padding: [46, 46],
                      maxZoom: 12,
                    });
                  }
                }}
                className="w-7 h-7 flex items-center justify-center hover:bg-neutral-100 rounded-lg cursor-pointer"
                title="Fit route bounds"
              >
                <Compass className="w-3.5 h-3.5 text-neutral-500" />
              </button>
              <button className="w-7 h-7 flex items-center justify-center hover:bg-neutral-100 rounded-lg cursor-pointer" title="Layers">
                <Layers className="w-3.5 h-3.5 text-neutral-500" />
              </button>
              <button className="w-7 h-7 flex items-center justify-center hover:bg-neutral-100 rounded-lg cursor-pointer" title="Fullscreen">
                <Maximize2 className="w-3.5 h-3.5 text-neutral-500" />
              </button>
            </div>

            {/* Floating Route Agent Comparison Card (Bottom Right) */}
            {selectedAlt && otherAlt && (
              <div className="absolute bottom-5 right-5 z-[400] w-[340px] sm:w-[370px] bg-white/95 backdrop-blur-md rounded-2xl p-4 border border-neutral-200/90 shadow-2xl flex flex-col gap-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-[14px] font-bold text-[#111113]">
                      {selectedAlt.label}
                    </h3>
                    <div className="flex items-center gap-1.5 text-[9.5px] font-mono uppercase tracking-wider text-[#6C3BFF] font-bold mt-0.5">
                      <Sparkles className="w-3 h-3 text-[#6C3BFF]" />
                      <span>
                        {selectedAlt.source === 'tomtom' ? 'LIVE ROUTE OPTIMIZATION' : 'SIMULATED DEMO ROUTE'} ·{' '}
                        {selectedAlt.status.toUpperCase()}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Comparison Table */}
                <div className="border border-neutral-100 rounded-xl overflow-hidden divide-y divide-neutral-100 bg-[#FAFAFA]/70 text-[11px]">
                  <div className="grid grid-cols-4 px-2.5 py-1 text-[9.5px] font-mono uppercase tracking-wider text-neutral-400 font-bold bg-neutral-100/50">
                    <div>METRIC</div>
                    <div className="text-right">OTHER</div>
                    <div className="text-right">SELECTED</div>
                    <div className="text-right">DELTA</div>
                  </div>

                  <div className="grid grid-cols-4 px-2.5 py-1.5 items-center">
                    <div className="font-medium text-neutral-700">Distance</div>
                    <div className="text-right text-neutral-600 font-mono">
                      {(otherAlt.distanceMeters / 1000).toFixed(1)} km
                    </div>
                    <div className="text-right font-bold text-[#111113] font-mono">
                      {(selectedAlt.distanceMeters / 1000).toFixed(1)} km
                    </div>
                    <div
                      className={`text-right font-bold font-mono ${
                        distDeltaKm <= 0 ? 'text-emerald-700' : 'text-amber-700'
                      }`}
                    >
                      <span className={`px-1.5 py-0.5 rounded ${distDeltaKm <= 0 ? 'bg-emerald-50' : 'bg-amber-50'}`}>
                        {distDeltaKm >= 0 ? '+' : ''}
                        {distDeltaKm.toFixed(1)} km
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-4 px-2.5 py-1.5 items-center">
                    <div className="font-medium text-neutral-700">Drive time</div>
                    <div className="text-right text-neutral-600 font-mono">
                      {formatDuration(otherAlt.durationSeconds)}
                    </div>
                    <div className="text-right font-bold text-[#111113] font-mono">
                      {formatDuration(selectedAlt.durationSeconds)}
                    </div>
                    <div
                      className={`text-right font-bold font-mono ${
                        durDeltaMin <= 0 ? 'text-emerald-700' : 'text-amber-700'
                      }`}
                    >
                      <span className={`px-1.5 py-0.5 rounded ${durDeltaMin <= 0 ? 'bg-emerald-50' : 'bg-amber-50'}`}>
                        {durDeltaMin >= 0 ? '+' : ''}
                        {durDeltaMin}m
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-4 px-2.5 py-1.5 items-center">
                    <div className="font-medium text-neutral-700">Stops</div>
                    <div className="text-right text-neutral-600 font-mono">{otherAlt.stops.length}</div>
                    <div className="text-right font-bold text-[#111113] font-mono">{selectedAlt.stops.length}</div>
                    <div className="text-right font-bold text-neutral-500 font-mono">Ordered</div>
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="flex items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => handleUpdateRouteStatus('Approved')}
                    className="flex-1 py-2 px-3 bg-[#111113] hover:bg-neutral-800 text-white rounded-xl font-bold text-[11.5px] transition-colors flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
                  >
                    <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                    <span>{selectedAlt.status === 'Approved' ? 'Approved' : 'Approve route'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsEditStopsOpen(true)}
                    className="py-2 px-3 bg-white hover:bg-neutral-50 text-neutral-800 border border-neutral-200/90 rounded-xl font-semibold text-[11.5px] transition-colors cursor-pointer"
                  >
                    {isRecalculating ? 'Recalc...' : 'Edit stops'}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleUpdateRouteStatus('Rejected')}
                    className="py-2 px-2.5 text-neutral-500 hover:text-[#F0484A] text-[11px] font-medium transition-colors cursor-pointer"
                  >
                    Reject
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Floating Success Toast */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-[1200] flex items-center gap-2 px-4 py-2.5 bg-[#111113] text-white text-xs font-semibold rounded-2xl shadow-2xl border border-neutral-700">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Edit Stops Modal */}
      {selectedAlt && (
        <EditStopsModal
          isOpen={isEditStopsOpen}
          onClose={() => setIsEditStopsOpen(false)}
          currentStops={selectedAlt.stops}
          routeId={activeBundle?.shipmentId || 'SHP'}
          onSaveRoute={handleSaveAndRecalculateStops}
        />
      )}
    </main>
  );
};
