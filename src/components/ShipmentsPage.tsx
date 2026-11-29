import React, { useState, useMemo, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Sparkles,
  ArrowLeft,
  Share2,
  Phone,
  Check,
  Eye,
  FileText,
  AlertTriangle,
  Clock,
  Truck,
  CheckCircle2,
  ShieldCheck,
  ChevronDown,
  Search,
  X,
  MapPin,
} from 'lucide-react';
import { NavPage } from './Sidebar';
import { RouteApprovalModal, RouteApprovalData } from './dispatch/RouteApprovalModal';
import { ShareLiveTrackingModal } from './tracking/ShareLiveTrackingModal';
import {
  ensureTruckPhotoReady,
  getVehiclePhotoUrl,
  isTruckPhotoReady,
  preloadAllTruckPhotos,
} from '../utils/vehicleImages';
import {
  fleetforgeApi,
  LiveVehicle,
  LivePlannedRoute,
  LiveRouteProposal,
  LiveIncident,
  LiveAction,
  subscribeToIncidentUpdates,
} from '../services/fleetforgeApi';

export interface SimulatedLoadPlan {
  totalPositions: number;
  loadedPositions: number;
  emptyPositions: number;
  cargoWeightLb: number;
  maxCapacityLb: number;
  palletWeightsLb: number[];
  specialSlot: number | null;
  specialCargoLabel: string | null;
  steerWeightLb: number;
  driveWeightLb: number;
  trailerWeightLb: number;
  grossWeightLb: number;
  maxGrossLb: number;
  summaryText: string;
}

export interface OperationalShipmentDetail {
  id: string;
  vehicleId: string;
  customerName: string;
  origin: string;
  destination: string;
  status: 'at_risk' | 'delayed' | 'booked' | 'in_transit';
  statusLabel: string;
  statusBadgeClass: string;
  flagTimeAgo: string;
  window: string;
  etaNow: string;
  etaDiff: string;
  timeSaved: string;
  timeSavedVia: string;
  trailer: string;
  loadWeight: string;
  grossWeight: string;
  steerWeight: string;
  driveWeight: string;
  trailerWeight: string;
  tempBadge: string;
  loadedPositions: number | null;
  loadPlan: SimulatedLoadPlan;
  poBolNumber: string;
  pickupTimeAndDock: string;
  podType: string;
  documents: {
    bol: { name: string; status: string; isSigned: boolean };
    rateSheet: { name: string; amount: string };
    pod: { name: string; status: string; isPending: boolean };
  };
  driver: {
    name: string;
    avatar: string;
    vehicleId: string;
    dutyTime: string;
    speed: string;
    speedNote: string;
    fuelRange: string;
    reeferTemp: string;
    reeferSet: string;
  };
  gpsLocation: string;
  progressPct: number;
  remainingKm: number;
  totalKm: number;
  hasApprovedAlternateRoute: boolean;
  timelineStops: {
    origin: { name: string; time: string };
    congested: { name: string; speedDrop: string };
    detour: { label: string; timeSaved: string } | null;
    destination: { name: string; eta: string };
  };
  routeAgent: {
    confidence: string;
    timeAgo: string;
    title: string;
    whatHappened: string;
    why: string;
    recommendation: string;
    metrics: {
      timeSaved: string;
      extraDistance: string;
      windowStatus: string;
    };
    hasPendingProposal: boolean;
    proposalId?: string;
    actionId?: string;
    isApproved: boolean;
    approvedBy: string;
    approvedAt: string;
  };
  shipmentTimeline: {
    time: string;
    title: string;
    subtitle: string;
    type: 'pickup' | 'alert' | 'agent' | 'approved' | 'delivery';
  }[];
  approvalModalData: RouteApprovalData;
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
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

function computeProgress(
  lat: number | null | undefined,
  lon: number | null | undefined,
  routeCoords: Array<[number, number]> | undefined,
  distanceMeters: number | undefined
): { progressPct: number; remainingKm: number; totalKm: number } {
  const totalKm = Math.round(((distanceMeters || 0) / 1000) * 10) / 10;
  if (lat == null || lon == null || !routeCoords || routeCoords.length < 2) {
    return { progressPct: 0, remainingKm: totalKm, totalKm };
  }
  let minIdx = 0;
  let minDist = Infinity;
  for (let i = 0; i < routeCoords.length; i++) {
    const d = haversineKm(lat, lon, routeCoords[i][1], routeCoords[i][0]);
    if (d < minDist) {
      minDist = d;
      minIdx = i;
    }
  }
  const ratio = routeCoords.length > 1 ? minIdx / (routeCoords.length - 1) : 0;
  const progressPct = Math.min(100, Math.max(0, Math.round(ratio * 100)));
  const remainingKm = Math.max(0, Math.round(totalKm * (1 - ratio) * 10) / 10);
  return { progressPct, remainingKm, totalKm };
}

function fmtTime(iso?: string | null): string {
  if (!iso) return 'Not available';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Not available';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SPECIAL_CARGO_LABELS = [
  'Priority Fragile',
  'High-Value Electronics',
  'Express Fulfillment',
  'Hazmat Class 3',
  'Pharma Grade',
  'Heavy Machinery Parts',
];

function generateSimulatedLoadPlan(shipmentId: string, vehicleType: string): SimulatedLoadPlan {
  const rand = mulberry32(hashSeed(shipmentId));
  const vt = vehicleType.toLowerCase();
  const capacityOptions = vt.includes('van')
    ? [18, 20, 22]
    : vt.includes('box') || vt.includes('medium')
    ? [20, 22, 24, 26]
    : [22, 24, 26, 28, 30];

  const totalPositions = capacityOptions[Math.floor(rand() * capacityOptions.length)];
  const minLoaded = Math.max(8, Math.floor(totalPositions * 0.55));
  const maxLoaded = Math.max(minLoaded + 1, Math.floor(totalPositions * 0.95));
  const loadedPositions = minLoaded + Math.floor(rand() * (maxLoaded - minLoaded + 1));
  const emptyPositions = totalPositions - loadedPositions;

  const maxCapOptions = vt.includes('van')
    ? [28000, 32000, 34000]
    : [36000, 38000, 40000, 42000, 44000];
  const maxCapacityLb = maxCapOptions[Math.floor(rand() * maxCapOptions.length)];

  const rawWeights: number[] = [];
  for (let i = 0; i < totalPositions; i++) {
    if (i < loadedPositions) {
      rawWeights.push(480 + Math.floor(rand() * 34) * 20);
    } else {
      rawWeights.push(0);
    }
  }

  let cargoWeightLb = rawWeights.reduce((acc, w) => acc + w, 0);
  if (cargoWeightLb > maxCapacityLb - 800) {
    const scale = (maxCapacityLb - 1200) / cargoWeightLb;
    for (let i = 0; i < loadedPositions; i++) {
      rawWeights[i] = Math.max(300, Math.round((rawWeights[i] * scale) / 20) * 20);
    }
    cargoWeightLb = rawWeights.reduce((acc, w) => acc + w, 0);
  }

  const hasSpecial = rand() > 0.25;
  const specialSlot = hasSpecial ? 1 + Math.floor(rand() * loadedPositions) : null;
  const specialCargoLabel = hasSpecial
    ? SPECIAL_CARGO_LABELS[Math.floor(rand() * SPECIAL_CARGO_LABELS.length)]
    : null;

  const steerWeightLb = 10600 + Math.floor(rand() * 1300);
  const driveWeightLb = Math.round(11500 + cargoWeightLb * (0.43 + rand() * 0.06));
  const trailerWeightLb = Math.round(9200 + cargoWeightLb * (0.49 + rand() * 0.06));
  const grossWeightLb = steerWeightLb + driveWeightLb + trailerWeightLb;
  const maxGrossLb = 80000;

  return {
    totalPositions,
    loadedPositions,
    emptyPositions,
    cargoWeightLb,
    maxCapacityLb,
    palletWeightsLb: rawWeights,
    specialSlot,
    specialCargoLabel,
    steerWeightLb,
    driveWeightLb,
    trailerWeightLb,
    grossWeightLb,
    maxGrossLb,
    summaryText: `${loadedPositions} of ${totalPositions} positions · ${cargoWeightLb.toLocaleString()} of ${maxCapacityLb.toLocaleString()} lb`,
  };
}

interface ShipmentsPageProps {
  onNavigate: (page: NavPage) => void;
  onBackToLanding?: () => void;
  initialShipmentId?: string | null;
}

// Module-level caches so navigating back or switching shipments renders instantaneously
const LIST_CACHE_TTL_MS = 10_000;
const FUEL_CACHE_TTL_MS = 8_000;
const TELEMETRY_CACHE_TTL_MS = 5_000;

const shipmentListCache: {
  vehicles: LiveVehicle[];
  routes: LivePlannedRoute[];
  proposals: LiveRouteProposal[];
  incidents: LiveIncident[];
  actions: LiveAction[];
  fetchedAt: number;
} = {
  vehicles: [],
  routes: [],
  proposals: [],
  incidents: [],
  actions: [],
  fetchedAt: 0,
};

const fuelCache = new Map<string, { data: Record<string, any> | null; fetchedAt: number }>();
const telemetryCache = new Map<string, { data: Record<string, any> | null; fetchedAt: number }>();
const placeNameCache = new Map<string, string>();

const CachedTruckImage: React.FC<{
  src: string;
  alt: string;
  className?: string;
}> = ({ src, alt, className }) => {
  const [displayedSrc, setDisplayedSrc] = useState<string>(src);

  useEffect(() => {
    if (src === displayedSrc) return;
    if (isTruckPhotoReady(src)) {
      setDisplayedSrc(src);
      return;
    }
    let cancelled = false;
    ensureTruckPhotoReady(src).then(() => {
      if (!cancelled) {
        setDisplayedSrc(src);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [src, displayedSrc]);

  return (
    <img
      src={displayedSrc}
      alt={alt}
      decoding="async"
      loading="eager"
      className={className}
    />
  );
};

export const ShipmentsPage: React.FC<ShipmentsPageProps> = ({
  onNavigate,
  initialShipmentId = null,
}) => {
  const [activeShipmentId, setActiveShipmentId] = useState<string>(initialShipmentId || '');
  const [isShipmentDropdownOpen, setIsShipmentDropdownOpen] = useState<boolean>(false);
  const [shipmentSearchQuery, setShipmentSearchQuery] = useState<string>('');

  // Initialize synchronously from cache for instant rendering (no blank loading screen)
  const [vehicles, setVehicles] = useState<LiveVehicle[]>(() => shipmentListCache.vehicles);
  const [routes, setRoutes] = useState<LivePlannedRoute[]>(() => shipmentListCache.routes);
  const [proposals, setProposals] = useState<LiveRouteProposal[]>(() => shipmentListCache.proposals);
  const [incidents, setIncidents] = useState<LiveIncident[]>(() => shipmentListCache.incidents);
  const [actions, setActions] = useState<LiveAction[]>(() => shipmentListCache.actions);
  const [loading, setLoading] = useState<boolean>(() => shipmentListCache.vehicles.length === 0);

  // Per-selected-vehicle live telemetry/fuel/geocode state
  const [fuelData, setFuelData] = useState<Record<string, any> | null>(null);
  const [latestTelemetry, setLatestTelemetry] = useState<Record<string, any> | null>(null);
  const [currentPlaceName, setCurrentPlaceName] = useState<string>('');
  const [isRefreshingVehicle, setIsRefreshingVehicle] = useState<boolean>(false);
  const activeVehicleReqRef = useRef<number>(0);

  const [isApprovalModalOpen, setIsApprovalModalOpen] = useState<boolean>(false);
  const [isShareModalOpen, setIsShareModalOpen] = useState<boolean>(false);
  const [shareToast, setShareToast] = useState<string | null>(null);
  const [selectedPallet, setSelectedPallet] = useState<number | null>(null);

  // Sync when navigated from DispatchPage with a specific shipment
  useEffect(() => {
    if (initialShipmentId) {
      setActiveShipmentId(initialShipmentId);
    }
  }, [initialShipmentId]);

  const loadFleetAndShipments = async (force = false) => {
    const now = Date.now();
    if (!force && shipmentListCache.vehicles.length > 0 && now - shipmentListCache.fetchedAt < LIST_CACHE_TTL_MS) {
      setLoading(false);
      return;
    }

    // Fire independent requests in parallel; update state as each resolves instead of waiting for the slowest
    const pVeh = fleetforgeApi.getFleetVehicles(100).then((vehRes) => {
      if (vehRes?.items) {
        shipmentListCache.vehicles = vehRes.items;
        shipmentListCache.fetchedAt = Date.now();
        setVehicles(vehRes.items);
        setLoading(false);
      }
    });

    const pRoutes = fleetforgeApi.getRoutesOverview(100, false).then((routesRes) => {
      if (routesRes?.routes) {
        shipmentListCache.routes = routesRes.routes;
        setRoutes(routesRes.routes);
      }
      if (routesRes?.proposals) {
        shipmentListCache.proposals = routesRes.proposals;
        setProposals(routesRes.proposals);
      }
    });

    const pInc = fleetforgeApi.getActiveIncidents(50).then((incRes) => {
      if (incRes?.items) {
        shipmentListCache.incidents = incRes.items;
        setIncidents(incRes.items);
      }
    });

    const pAct = fleetforgeApi.getActions(100).then((actRes) => {
      if (actRes?.items) {
        shipmentListCache.actions = actRes.items;
        setActions(actRes.items);
      }
    });

    await Promise.allSettled([pVeh, pRoutes, pInc, pAct]);
    setLoading(false);
  };

  useEffect(() => {
    preloadAllTruckPhotos();
  }, []);

  useEffect(() => {
    let mounted = true;
    loadFleetAndShipments(false);
    const timer = setInterval(() => {
      if (mounted) loadFleetAndShipments(true);
    }, 10_000);
    const unsub = subscribeToIncidentUpdates(() => {
      if (mounted) loadFleetAndShipments(true);
    });
    return () => {
      mounted = false;
      clearInterval(timer);
      unsub();
    };
  }, []);

  // Build 80 data-driven shipment dossiers from live vehicles + planned_routes + incidents + actions
  const allShipments = useMemo<OperationalShipmentDetail[]>(() => {
    const routeByShipment = new Map<string, LivePlannedRoute>();
    const routeByVehicle = new Map<string, LivePlannedRoute>();
    routes.forEach((r) => {
      if (r.shipment_id) routeByShipment.set(r.shipment_id, r);
      routeByVehicle.set(r.vehicle_id, r);
    });

    const sortedVehicles = [...vehicles].sort((a, b) =>
      (a.assigned_delivery || a.vehicle_id).localeCompare(b.assigned_delivery || b.vehicle_id)
    );

    return sortedVehicles.map((v) => {
      const shpId = v.assigned_delivery || `SHP-${v.vehicle_id}`;
      const route = routeByShipment.get(shpId) || routeByVehicle.get(v.vehicle_id);

      const affectingIncident = incidents.find(
        (inc) =>
          inc.affected_vehicles_live?.some((av) => av.vehicle_id === v.vehicle_id) ||
          (inc.latitude != null &&
            inc.longitude != null &&
            v.latitude != null &&
            v.longitude != null &&
            haversineKm(v.latitude, v.longitude, inc.latitude, inc.longitude) * 1000 <=
              (inc.radius_meters || 2000))
      );

      const vehicleProposal = proposals.find((p) => p.vehicle_id === v.vehicle_id);
      const vehicleAction = actions.find(
        (a) => a.vehicle_id === v.vehicle_id || a.shipment_id === shpId
      );

      const isAffected = Boolean(affectingIncident);
      const isCritical = v.status === 'CRITICAL' || affectingIncident?.severity === 'CRITICAL';
      const isDelayed = v.status === 'WARNING' || v.status === 'STOPPED';

      const status: OperationalShipmentDetail['status'] = isAffected
        ? 'at_risk'
        : isCritical || isDelayed
        ? 'delayed'
        : 'in_transit';

      const statusLabel = isAffected
        ? 'At Risk'
        : isCritical
        ? 'Critical'
        : isDelayed
        ? 'Delayed'
        : v.status === 'MOVING'
        ? 'In Transit'
        : v.status || 'Active';

      const statusBadgeClass = isAffected
        ? 'bg-[#FFF8E6] text-[#B45309] border border-[#FDE68A]'
        : isCritical
        ? 'bg-red-50 text-[#F0484A] border border-red-200'
        : isDelayed
        ? 'bg-amber-50 text-amber-700 border border-amber-200'
        : 'bg-[#E8F8CE] text-[#3B6506] border border-[#C4F03A]';

      const originName = route?.origin?.name || route?.origin?.city || 'Not available';
      const destName = route?.destination?.name || route?.destination?.city || 'Not available';

      const { progressPct, remainingKm, totalKm } = computeProgress(
        v.latitude,
        v.longitude,
        route?.route_coordinates,
        route?.distance_meters
      );

      const depTime = fmtTime(route?.scheduled_departure);
      const slaTime = fmtTime(route?.sla_deadline);
      const windowStr =
        route?.scheduled_departure && route?.sla_deadline
          ? `${depTime}–${slaTime}`
          : 'Not available';

      const etaStr = fmtTime(route?.scheduled_eta);
      const deltaMin = vehicleProposal?.delta_duration_seconds
        ? Math.round(vehicleProposal.delta_duration_seconds / 60)
        : null;

      const gpsStr =
        v.latitude != null && v.longitude != null
          ? `${v.latitude.toFixed(4)}, ${v.longitude.toFixed(4)}`
          : 'Not available';

      const isApproved =
        vehicleAction?.status === 'APPROVED' ||
        vehicleAction?.status === 'DISPATCHED' ||
        vehicleAction?.status === 'VERIFIED' ||
        vehicleProposal?.status === 'APPROVED' ||
        route?.approval_status === 'APPROVED' ||
        route?.destination?.approval_status === 'APPROVED';

      // Build real timeline events from actual DB records only
      const timeline: OperationalShipmentDetail['shipmentTimeline'] = [];
      if (route?.scheduled_departure || route?.created_at) {
        timeline.push({
          time: fmtTime(route.scheduled_departure || route.created_at),
          title: `Route assigned (${route.source})`,
          subtitle: `${originName.split(',')[0]} → ${destName.split(',')[0]} (${totalKm} km)`,
          type: 'pickup',
        });
      }
      if (v.last_telemetry_timestamp) {
        timeline.push({
          time: fmtTime(v.last_telemetry_timestamp),
          title: `Live GPS telemetry · ${Math.round(v.current_speed ?? 0)} km/h`,
          subtitle: `Position ${gpsStr} · Driver: ${v.assigned_driver || 'Unassigned'}`,
          type: 'pickup',
        });
      }
      if (affectingIncident) {
        timeline.push({
          time: fmtTime(affectingIncident.occurred_at),
          title: `${affectingIncident.incident_type} (${affectingIncident.severity})`,
          subtitle: affectingIncident.description || affectingIncident.title || 'Active corridor incident',
          type: 'alert',
        });
      }
      if (vehicleProposal) {
        timeline.push({
          time: fmtTime(vehicleProposal.created_at),
          title: 'Route Intelligence bypass proposed',
          subtitle: vehicleProposal.explanation || 'Alternative route calculated',
          type: 'agent',
        });
      }
      if (vehicleAction) {
        timeline.push({
          time: fmtTime(vehicleAction.approved_at || vehicleAction.created_at),
          title: `Action ${vehicleAction.action_type} · ${vehicleAction.status}`,
          subtitle: vehicleAction.approved_by
            ? `Approved by ${vehicleAction.approved_by}`
            : vehicleAction.reason || 'Autonomous Action Engine',
          type: isApproved ? 'approved' : 'agent',
        });
      }
      if (route?.scheduled_eta) {
        timeline.push({
          time: etaStr,
          title: 'Scheduled ETA',
          subtitle: `${destName.split(',')[0]} · ${remainingKm} km remaining`,
          type: 'delivery',
        });
      }

      const routeAgentTitle = affectingIncident
        ? `${affectingIncident.incident_type} impacting ${v.vehicle_id}`
        : vehicleProposal
        ? `Alternative route available for ${shpId}`
        : `Active route nominal · ${originName.split(',')[0]} → ${destName.split(',')[0]}`;

      const routeAgentWhat = affectingIncident
        ? `${affectingIncident.description || affectingIncident.incident_type} (${affectingIncident.severity}) detected near ${gpsStr}.`
        : `Vehicle ${v.vehicle_id} is ${v.status} at ${Math.round(v.current_speed ?? 0)} km/h (${progressPct}% complete, ${remainingKm} km remaining).`;

      const routeAgentWhy = affectingIncident
        ? `Vehicle is within ${affectingIncident.radius_meters || 2000}m impact radius of active incident.`
        : `Route ${route?.source || 'corridor'} is clear with no active road incidents.`;

      const routeAgentRec = vehicleProposal
        ? vehicleProposal.explanation || 'Alternative route ready for review.'
        : affectingIncident
        ? 'Monitor incident or trigger Route Intelligence alternative calculation.'
        : 'Continue on current planned route.';

      return {
        id: shpId,
        vehicleId: v.vehicle_id,
        customerName: `${v.make} ${v.model} · ${v.vehicle_id}`,
        origin: originName,
        destination: destName,
        status,
        statusLabel,
        statusBadgeClass,
        flagTimeAgo: v.last_telemetry_timestamp ? fmtTime(v.last_telemetry_timestamp) : 'Live',
        window: windowStr,
        etaNow: etaStr,
        etaDiff:
          deltaMin != null
            ? `${deltaMin >= 0 ? '+' : ''}${deltaMin} min vs plan`
            : totalKm > 0
            ? `${remainingKm} km left`
            : 'Not available',
        timeSaved:
          deltaMin != null
            ? `${Math.abs(deltaMin)} min`
            : 'Not available',
        timeSavedVia: vehicleProposal ? 'Alternative route' : 'No detour needed',
        trailer: `${v.vehicle_type} · ${v.registration_number || v.vehicle_id}`,
        loadWeight: 'Not available',
        grossWeight: 'Not available',
        steerWeight: 'Not available',
        driveWeight: 'Not available',
        trailerWeight: 'Not available',
        tempBadge: 'Reefer: Not available',
        loadedPositions: null,
        loadPlan: generateSimulatedLoadPlan(shpId, v.vehicle_type),
        poBolNumber: `PO-${shpId} / BOL-${shpId}`,
        pickupTimeAndDock: route ? `${originName.split(',')[0]} · ${depTime}` : 'Not available',
        podType: 'Pending delivery',
        documents: {
          bol: { name: `BOL-${shpId}.pdf`, status: 'Pending', isSigned: false },
          rateSheet: { name: `RATE-${shpId}.pdf`, amount: 'Unavailable' },
          pod: { name: `POD-${shpId}.pdf`, status: 'Pending delivery', isPending: true },
        },
        driver: {
          name: v.assigned_driver || 'Unassigned',
          avatar: '/avatar-marcus.png',
          vehicleId: v.vehicle_id,
          dutyTime: `${v.status} · ${v.vehicle_id}`,
          speed: v.current_speed != null ? `${Math.round(v.current_speed)} km/h` : 'Not available',
          speedNote: v.heading != null ? `Heading ${Math.round(v.heading)}°` : '',
          fuelRange: 'Loading...',
          reeferTemp: 'Not available',
          reeferSet: 'Dry/Heavy freight',
        },
        gpsLocation: gpsStr,
        progressPct,
        remainingKm,
        totalKm,
        hasApprovedAlternateRoute: Boolean(
          vehicleProposal?.status === 'APPROVED' ||
            vehicleProposal?.status === 'ACTIVE' ||
            (route && route.version > 1) ||
            ((vehicleAction?.action_type === 'REROUTE' ||
              vehicleAction?.action_type === 'APPROVE_REROUTE') &&
              isApproved)
        ),
        timelineStops: {
          origin: { name: originName.split(',')[0], time: depTime },
          congested: {
            name: affectingIncident ? affectingIncident.incident_type : 'Corridor',
            speedDrop: affectingIncident ? affectingIncident.severity : `${progressPct}% done`,
          },
          detour: vehicleProposal
            ? {
                label: 'Alternative Route',
                timeSaved: deltaMin != null ? `${deltaMin >= 0 ? '+' : ''}${deltaMin}m` : 'Ready',
              }
            : null,
          destination: { name: destName.split(',')[0], eta: etaStr },
        },
        routeAgent: {
          confidence: vehicleProposal?.recommendation_score
            ? `${Math.round(vehicleProposal.recommendation_score)}% SCORE`
            : 'LIVE TELEMETRY',
          timeAgo: v.last_telemetry_timestamp ? fmtTime(v.last_telemetry_timestamp) : 'Live',
          title: routeAgentTitle,
          whatHappened: routeAgentWhat,
          why: routeAgentWhy,
          recommendation: routeAgentRec,
          metrics: {
            timeSaved: deltaMin != null ? `${deltaMin >= 0 ? '+' : ''}${deltaMin} min` : 'Not available',
            extraDistance:
              vehicleProposal?.delta_distance_meters != null
                ? `${(vehicleProposal.delta_distance_meters / 1000).toFixed(1)} km`
                : 'Not available',
            windowStatus: route?.sla_deadline ? `SLA ${slaTime}` : 'Not available',
          },
          hasPendingProposal: Boolean(vehicleProposal || (vehicleAction && !isApproved)),
          proposalId: vehicleProposal?.id,
          actionId: vehicleAction?.id,
          isApproved,
          approvedBy: vehicleAction?.approved_by || 'Dispatcher',
          approvedAt: fmtTime(vehicleAction?.approved_at),
        },
        shipmentTimeline: timeline,
        approvalModalData: {
          shipmentId: shpId,
          customerName: v.assigned_driver || v.vehicle_id,
          origin: originName,
          destination: destName,
          currentHighway: originName.split(',')[0],
          currentEta: etaStr,
          currentDistance: totalKm > 0 ? `${totalKm} km` : 'Not available',
          currentDelayMins: deltaMin || 0,
          currentStatusNote: statusLabel,
          proposedHighway: 'Alternative Route',
          proposedEta: etaStr,
          proposedDistance:
            vehicleProposal?.distance_meters != null
              ? `${(vehicleProposal.distance_meters / 1000).toFixed(1)} km`
              : 'Not available',
          proposedStatusNote: vehicleProposal ? 'Proposed' : 'Active',
          expectedImpact: routeAgentRec,
          additionalDistance:
            vehicleProposal?.delta_distance_meters != null
              ? `${(vehicleProposal.delta_distance_meters / 1000).toFixed(1)} km`
              : 'Not available',
          customerImpact: route?.sla_deadline ? `SLA ${slaTime}` : 'Not available',
          driverName: v.assigned_driver || 'Unassigned',
          driverDriveTimeRemaining: v.status,
          reasoning: routeAgentWhat,
        },
      };
    });
  }, [vehicles, routes, proposals, incidents, actions]);

  // Select default shipment once loaded
  useEffect(() => {
    if (!activeShipmentId && allShipments.length > 0) {
      setActiveShipmentId(allShipments[0].id);
    }
  }, [allShipments, activeShipmentId]);

  const activeShipment = useMemo(() => {
    return (
      allShipments.find((s) => s.id === activeShipmentId) ||
      allShipments[0] ||
      null
    );
  }, [allShipments, activeShipmentId]);

  const selectedVehicleId = activeShipment?.vehicleId || null;

  // Fetch per-selected-vehicle Fuel, Latest Telemetry, and Reverse Geocode independently with caching & stale-request guard
  useEffect(() => {
    if (!selectedVehicleId) return;
    const vid = selectedVehicleId;
    const reqId = ++activeVehicleReqRef.current;
    const now = Date.now();

    // 1. Synchronously hydrate from cache (or clear to prevent cross-shipment data leakage)
    const cachedFuel = fuelCache.get(vid);
    const cachedTel = telemetryCache.get(vid);
    setFuelData(cachedFuel ? cachedFuel.data : null);
    setLatestTelemetry(cachedTel ? cachedTel.data : null);

    const v = vehicles.find((item) => item.vehicle_id === vid);
    const geoKey =
      v?.latitude != null && v?.longitude != null
        ? `${v.latitude.toFixed(3)},${v.longitude.toFixed(3)}`
        : null;
    setCurrentPlaceName(geoKey ? placeNameCache.get(geoKey) || '' : '');

    const fuelFresh = cachedFuel && now - cachedFuel.fetchedAt < FUEL_CACHE_TTL_MS;
    const telFresh = cachedTel && now - cachedTel.fetchedAt < TELEMETRY_CACHE_TTL_MS;
    const geoFresh = !geoKey || placeNameCache.has(geoKey);

    if (fuelFresh && telFresh && geoFresh) {
      setIsRefreshingVehicle(false);
      return;
    }

    setIsRefreshingVehicle(true);
    let pending = 0;
    const finishOne = () => {
      pending -= 1;
      if (pending <= 0 && reqId === activeVehicleReqRef.current) {
        setIsRefreshingVehicle(false);
      }
    };

    if (!fuelFresh) {
      pending += 1;
      fleetforgeApi
        .getVehicleFuelCurrent(vid)
        .catch(() => null)
        .then((fuel) => {
          fuelCache.set(vid, { data: fuel, fetchedAt: Date.now() });
          if (reqId === activeVehicleReqRef.current) {
            setFuelData(fuel);
          }
        })
        .finally(finishOne);
    }

    if (!telFresh) {
      pending += 1;
      fleetforgeApi
        .getVehicleTelemetryLatest(vid)
        .catch(() => null)
        .then((tel) => {
          telemetryCache.set(vid, { data: tel, fetchedAt: Date.now() });
          if (reqId === activeVehicleReqRef.current) {
            setLatestTelemetry(tel);
          }
        })
        .finally(finishOne);
    }

    if (!geoFresh && v?.latitude != null && v?.longitude != null && geoKey) {
      pending += 1;
      fleetforgeApi
        .reverseGeocode(v.latitude, v.longitude)
        .then((geo) => {
          if (geo) {
            const place =
              geo.street && geo.city
                ? `${geo.street}, ${geo.city}`
                : geo.subdivision
                ? `${geo.subdivision}, ${geo.city}`
                : geo.formatted_address;
            placeNameCache.set(geoKey, place);
            if (reqId === activeVehicleReqRef.current) {
              setCurrentPlaceName(place);
            }
          }
        })
        .finally(finishOne);
    }
  }, [selectedVehicleId]);

  // Filtered shipments for dropdown search
  const filteredShipments = useMemo(() => {
    if (!shipmentSearchQuery.trim()) return allShipments;
    const q = shipmentSearchQuery.toLowerCase();
    return allShipments.filter(
      (s) =>
        s.id.toLowerCase().includes(q) ||
        s.vehicleId.toLowerCase().includes(q) ||
        s.driver.name.toLowerCase().includes(q) ||
        s.origin.toLowerCase().includes(q) ||
        s.destination.toLowerCase().includes(q) ||
        s.statusLabel.toLowerCase().includes(q)
    );
  }, [allShipments, shipmentSearchQuery]);

  const handleSelectShipment = (shipment: OperationalShipmentDetail) => {
    setActiveShipmentId(shipment.id);
    setSelectedPallet(shipment.loadPlan.specialSlot);
    setIsShipmentDropdownOpen(false);
    setShipmentSearchQuery('');
  };

  const handleModalApprove = async () => {
    if (!activeShipment) return;
    if (activeShipment.routeAgent.proposalId) {
      await fleetforgeApi.approveRouteProposal(activeShipment.routeAgent.proposalId);
    } else {
      if (activeShipment.routeAgent.actionId) {
        await fleetforgeApi.approveAction(activeShipment.routeAgent.actionId);
      }
      const activeRoute = routes.find(
        (r) => r.shipment_id === activeShipment.id || r.vehicle_id === activeShipment.vehicleId
      );
      if (activeRoute && activeRoute.route_coordinates?.length >= 2) {
        await fleetforgeApi.activateVehicleRoute({
          vehicle_id: activeRoute.vehicle_id,
          shipment_id: activeRoute.shipment_id || activeShipment.id,
          origin: activeRoute.origin,
          destination: activeRoute.destination,
          route_coordinates: activeRoute.route_coordinates,
          ordered_stops: activeRoute.ordered_stops || activeRoute.destination?.stops || [],
          distance_meters: activeRoute.distance_meters,
          estimated_duration_seconds: activeRoute.estimated_duration_seconds,
          scheduled_departure: activeRoute.scheduled_departure,
          scheduled_eta: activeRoute.scheduled_eta,
          sla_deadline: activeRoute.sla_deadline,
          source: activeRoute.source,
          route_label: activeRoute.route_label || activeRoute.destination?.route_label || undefined,
          alternative_id: activeRoute.alternative_id || activeRoute.destination?.alternative_id || undefined,
          approval_status: 'APPROVED',
          approved_by: 'Sarah (Dispatcher)',
        });
      }
    }
    await loadFleetAndShipments();
    setShareToast(`✓ Approved route update for ${activeShipment.id}`);
    setTimeout(() => setShareToast(null), 4000);
  };

  const fuelDisplay = fuelData?.current_fuel_pct != null
    ? `${Number(fuelData.current_fuel_pct).toFixed(1)}% · ${
        fuelData.estimated_range_km != null ? `${Math.round(fuelData.estimated_range_km)} km` : 'Range N/A'
      }`
    : latestTelemetry?.fuel_level != null
    ? `${Number(latestTelemetry.fuel_level).toFixed(1)}%`
    : isRefreshingVehicle
    ? 'Refreshing...'
    : 'Not available';

  const liveSpeedDisplay =
    latestTelemetry?.speed_kmh != null
      ? `${Math.round(latestTelemetry.speed_kmh)} km/h`
      : activeShipment?.driver.speed || 'Not available';

  const liveGpsDisplay =
    latestTelemetry?.latitude != null && latestTelemetry?.longitude != null
      ? `${Number(latestTelemetry.latitude).toFixed(4)}, ${Number(latestTelemetry.longitude).toFixed(4)}`
      : activeShipment?.gpsLocation || 'Not available';

  if (loading && !activeShipment) {
    return (
      <main className="flex-1 min-w-0 flex flex-col px-4 sm:px-6 lg:px-7 py-2.5 sm:py-3 overflow-y-auto bg-white">
        <div className="w-full max-w-[1620px] mx-auto flex flex-col gap-3 animate-pulse">
          <div className="flex items-center justify-between py-2">
            <div className="h-8 w-64 rounded-xl bg-neutral-100" />
            <div className="h-8 w-48 rounded-full bg-neutral-100" />
          </div>
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-3">
            <div className="xl:col-span-8 h-[340px] rounded-[24px] bg-[#F4F4F2]" />
            <div className="xl:col-span-4 h-[340px] rounded-[24px] bg-[#F4F4F2]" />
          </div>
        </div>
      </main>
    );
  }

  if (!activeShipment) {
    return (
      <main className="flex-1 min-w-0 flex items-center justify-center p-8 bg-white">
        <div className="text-xs font-mono text-neutral-500">No active shipments found.</div>
      </main>
    );
  }

  return (
    <main className="flex-1 min-w-0 flex flex-col px-4 sm:px-6 lg:px-7 py-2.5 sm:py-3 overflow-y-auto bg-white">
      <div className="w-full max-w-[1620px] mx-auto flex flex-col gap-2.5 sm:gap-3">
        {/* HEADER */}
        <header className="flex flex-col md:flex-row items-start md:items-center justify-between gap-2.5 pb-0.5">
          <div className="flex items-center gap-3">
            <button
              onClick={() => onNavigate('overview')}
              className="w-8 h-8 rounded-full border border-neutral-200/90 bg-white flex items-center justify-center text-neutral-600 hover:text-neutral-900 hover:bg-neutral-50 transition-colors shadow-xs cursor-pointer"
              title="Back to Overview"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>

            <div>
              <div className="text-[10px] font-mono tracking-wider uppercase text-neutral-400 font-semibold">
                SHIPMENTS ({allShipments.length}) / {activeShipment.vehicleId} / {activeShipment.id}
              </div>

              {/* Shipment ID Heading + Searchable Dropdown (4 visible options, scrollable) */}
              <div className="relative inline-block mt-0.5">
                <button
                  type="button"
                  onClick={() => {
                    const willOpen = !isShipmentDropdownOpen;
                    setIsShipmentDropdownOpen(willOpen);
                    if (willOpen) setShipmentSearchQuery('');
                  }}
                  className="group flex items-center gap-2 text-left cursor-pointer focus:outline-none"
                  title="Click to switch shipment"
                >
                  <h1 className="text-2xl sm:text-[27px] font-normal tracking-tight text-[#111113] group-hover:text-[#6C3BFF] transition-colors font-sans flex items-center gap-2 leading-tight">
                    <span>Shipment {activeShipment.id}</span>
                    <ChevronDown
                      className={`w-5 h-5 text-neutral-400 group-hover:text-[#6C3BFF] transition-transform ${
                        isShipmentDropdownOpen ? 'rotate-180 text-[#6C3BFF]' : ''
                      }`}
                    />
                  </h1>
                </button>

                {/* Searchable Shipment Dropdown — 4 items visible at a time, independently scrollable */}
                {isShipmentDropdownOpen && (
                  <div className="absolute top-full left-0 mt-2 z-50 w-[350px] sm:w-[400px] bg-white rounded-2xl border border-neutral-200 shadow-xl overflow-hidden p-2 flex flex-col gap-2">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-2.5" />
                      <input
                        type="text"
                        value={shipmentSearchQuery}
                        onChange={(e) => setShipmentSearchQuery(e.target.value)}
                        placeholder={`Search ${allShipments.length} shipments by ID, vehicle, driver, route...`}
                        className="w-full pl-8 pr-7 py-1.5 text-xs bg-neutral-50 border border-neutral-200 rounded-lg focus:outline-none focus:border-[#6C3BFF] focus:bg-white transition-colors"
                        autoFocus
                      />
                      {shipmentSearchQuery && (
                        <button
                          type="button"
                          onClick={() => setShipmentSearchQuery('')}
                          className="absolute right-2.5 top-2 text-neutral-400 hover:text-neutral-600 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </div>

                    {/* Fixed height showing ~4 shipment options at a time, scrollable for all 80 */}
                    <div className="max-h-[244px] overflow-y-auto space-y-1 divide-y divide-neutral-100 pr-0.5">
                      {filteredShipments.map((s) => {
                        const isSelected = s.id === activeShipment.id;
                        return (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => handleSelectShipment(s)}
                            className={`w-full p-2.5 rounded-xl text-left transition-all flex flex-col gap-1 cursor-pointer min-h-[56px] ${
                              isSelected
                                ? 'bg-[#FAF7FE] border border-[#6C3BFF]/40 text-[#111113]'
                                : 'hover:bg-neutral-50 border border-transparent'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className="font-mono font-bold text-xs text-[#111113] shrink-0">{s.id}</span>
                                <span className="text-xs text-neutral-300">·</span>
                                <span className="text-xs font-semibold text-[#111113] truncate">
                                  {s.vehicleId} · {s.driver.name}
                                </span>
                              </div>
                              <span className={`text-[9.5px] font-bold px-2 py-0.5 rounded-full shrink-0 ${s.statusBadgeClass}`}>
                                {s.statusLabel}
                              </span>
                            </div>

                            <div className="text-[11px] text-neutral-500 flex items-center justify-between gap-2">
                              <span className="truncate">
                                {s.origin.split(',')[0]} → {s.destination.split(',')[0]}
                              </span>
                              <span className="font-mono text-neutral-400 text-[10px] shrink-0">
                                {s.driver.speed}
                              </span>
                            </div>
                          </button>
                        );
                      })}

                      {filteredShipments.length === 0 && (
                        <div className="py-6 text-center text-xs text-neutral-400">
                          No matching shipments found
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Header Right Actions */}
          <div className="flex items-center flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => setIsShareModalOpen(true)}
              className="flex items-center gap-1.5 bg-white border border-neutral-200/90 hover:bg-neutral-50 text-neutral-700 text-xs font-semibold px-3.5 py-1.5 rounded-full shadow-xs transition-colors cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5 text-neutral-500" />
              <span>Share tracking</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('tracking')}
              className="flex items-center gap-1.5 bg-white border border-neutral-200/90 hover:bg-neutral-50 text-neutral-700 text-xs font-semibold px-3.5 py-1.5 rounded-full shadow-xs transition-colors cursor-pointer"
            >
              <MapPin className="w-3.5 h-3.5 text-[#6C3BFF]" />
              <span>Live Tracking</span>
            </button>

            <button
              type="button"
              onClick={() => setIsApprovalModalOpen(true)}
              className="flex items-center gap-1.5 bg-[#111113] hover:bg-neutral-800 text-white text-xs font-semibold px-4 py-1.5 rounded-full shadow-xs transition-colors cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Inspect Route</span>
            </button>
          </div>
        </header>

        {/* 2-COLUMN SHIPMENT DETAILS GRID */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 sm:gap-3.5">
          {/* LEFT COLUMN (col-span-8) */}
          <div className="xl:col-span-8 flex flex-col gap-3">
            {/* Card 1: Route & Vehicle Hero Section */}
            <div className="bg-[#F4F4F2] border border-[#E7E7E4] rounded-[22px] sm:rounded-[24px] p-4 sm:p-4.5 shadow-xs flex flex-col justify-between relative overflow-hidden">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5">
                <div>
                  <div className="inline-flex items-center gap-1.5 bg-[#0F1026] text-[#A78BFA] text-[9.5px] font-mono font-bold px-2 py-0.5 rounded-full mb-1 select-none">
                    <Sparkles className="w-2.5 h-2.5 fill-[#A78BFA]" />
                    <span>LIVE TELEMETRY · {activeShipment.flagTimeAgo}</span>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-xl sm:text-[21px] font-bold tracking-tight text-[#111113]">
                      {activeShipment.origin.split(',')[0]} → {activeShipment.destination.split(',')[0]}
                    </h2>
                    <span className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full ${activeShipment.statusBadgeClass}`}>
                      <span>{activeShipment.statusLabel}</span>
                    </span>
                  </div>
                  <div className="text-[10.5px] text-neutral-500 mt-0.5 font-medium flex items-center gap-1.5 flex-wrap">
                    <span>{activeShipment.id}</span>
                    <span>·</span>
                    <span>{activeShipment.customerName}</span>
                    <span>·</span>
                    <span className="inline-flex items-center gap-1 text-[#111113]">
                      <MapPin className="w-3 h-3 text-[#6C3BFF]" />
                      {currentPlaceName || liveGpsDisplay}
                    </span>
                  </div>
                </div>

                {/* Top Right Delivery Window & ETA Metrics */}
                <div className="flex items-center gap-5 sm:gap-6 px-1 shrink-0">
                  <div>
                    <div className="text-[9px] font-mono uppercase tracking-wider text-neutral-400 font-semibold mb-0.5">
                      WINDOW
                    </div>
                    <div className="text-[15px] sm:text-[16px] font-bold tracking-tight text-[#111113]">
                      {activeShipment.window}
                    </div>
                  </div>
                  <div>
                    <div className="text-[9px] font-mono uppercase tracking-wider text-neutral-400 font-semibold mb-0.5">
                      ETA
                    </div>
                    <div className="text-[18px] sm:text-[20px] font-bold tracking-tight text-[#111113] leading-none">
                      {activeShipment.etaNow}
                    </div>
                    <div className="text-[9.5px] font-medium text-neutral-500 mt-0.5">
                      {activeShipment.etaDiff}
                    </div>
                  </div>
                  <div>
                    <div className="text-[9px] font-mono uppercase tracking-wider text-neutral-400 font-semibold mb-0.5">
                      PROGRESS
                    </div>
                    <div className="text-[18px] sm:text-[20px] font-bold tracking-tight text-[#6C3BFF] leading-none">
                      {activeShipment.progressPct}%
                    </div>
                    <div className="text-[9.5px] font-medium text-[#6C3BFF] mt-0.5">
                      {activeShipment.remainingKm} km left
                    </div>
                  </div>
                </div>
              </div>

              {/* Truck Showcase — Reusing Exact Dashboard Truck Information Container Layout */}
              <div className="my-1">
                {/* Desktop / Tablet: Exact Dashboard Callout + SVG Connector Layout */}
                <div className="hidden md:block relative w-full max-w-[920px] mx-auto h-[255px] select-none">
                  {/* Driver Info Top Left */}
                  <div className="absolute top-[2px] left-[10px] z-10 flex items-center gap-2">
                    <img
                      src={activeShipment.driver.avatar}
                      alt={activeShipment.driver.name}
                      className="w-7 h-7 rounded-full object-cover border border-neutral-200 shadow-xs"
                    />
                    <div>
                      <div className="text-[11.5px] font-bold text-[#111113] leading-tight">
                        {activeShipment.driver.name}
                      </div>
                      <div className="text-[9.5px] text-neutral-400 leading-tight">
                        {activeShipment.driver.dutyTime}
                      </div>
                    </div>
                  </div>

                  {/* Callout Box 1: SPEED */}
                  <div className="absolute top-[42px] left-[10px] z-10 w-[188px]">
                    <div className="bg-white/95 backdrop-blur-xs border border-neutral-200/90 rounded-xl px-3.5 py-2.5 shadow-xs text-left whitespace-nowrap">
                      <div className="text-[9px] font-mono uppercase text-neutral-400 font-semibold tracking-wider">
                        SPEED
                      </div>
                      <div className="text-[12px] font-bold text-[#111113] flex items-center gap-1 mt-0.5 truncate">
                        <span>{liveSpeedDisplay}</span>
                        {activeShipment.driver.speedNote && (
                          <span className="text-[#2563EB] font-medium text-[10px] truncate">
                            • {activeShipment.driver.speedNote}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Callout Box 2: FUEL · RANGE */}
                  <div className="absolute top-[118px] left-[10px] z-10 w-[188px]">
                    <div className="bg-white/95 backdrop-blur-xs border border-neutral-200/90 rounded-xl px-3.5 py-2.5 shadow-xs text-left whitespace-nowrap">
                      <div className="text-[9px] font-mono uppercase text-neutral-400 font-semibold tracking-wider">
                        FUEL · RANGE
                      </div>
                      <div className="text-[12px] font-bold text-[#111113] mt-0.5 truncate">
                        {fuelDisplay}
                      </div>
                    </div>
                  </div>

                  {/* Callout Box 3: REEFER */}
                  <div className="absolute top-[10px] right-[10px] z-10 w-[198px]">
                    <div className="bg-white/95 backdrop-blur-xs border border-neutral-200/90 rounded-xl px-3.5 py-2.5 shadow-xs text-left whitespace-nowrap">
                      <div className="text-[9px] font-mono uppercase text-neutral-400 font-semibold tracking-wider">
                        REEFER
                      </div>
                      <div className="text-[12px] font-bold text-[#111113] mt-0.5 truncate">
                        {activeShipment.driver.reeferTemp}
                      </div>
                    </div>
                  </div>

                  {/* Callout Box 4: LOAD */}
                  <div className="absolute top-[118px] right-[10px] z-10 w-[198px]">
                    <div className="bg-white/95 backdrop-blur-xs border border-neutral-200/90 rounded-xl px-3.5 py-2.5 shadow-xs text-left whitespace-nowrap">
                      <div className="text-[9px] font-mono uppercase text-neutral-400 font-semibold tracking-wider">
                        LOAD
                      </div>
                      <div className="text-[12px] font-bold text-[#111113] mt-0.5 truncate">
                        {activeShipment.loadPlan.loadedPositions} / {activeShipment.loadPlan.totalPositions} pallets •{' '}
                        {activeShipment.loadPlan.cargoWeightLb.toLocaleString()} lb
                      </div>
                    </div>
                  </div>

                  {/* Centered Truck Image (Transparent Cutout matching Dashboard Hero) */}
                  <div className="absolute left-[220px] right-[220px] top-[6px] bottom-[4px] flex items-center justify-center pointer-events-none">
                    <CachedTruckImage
                      src={getVehiclePhotoUrl(activeShipment.vehicleId)}
                      alt={`${activeShipment.trailer}`}
                      className="w-full h-full object-contain select-none drop-shadow-xs"
                    />
                  </div>

                  {/* SVG Connecting Lines & Solid Black Locator Dots */}
                  <svg
                    className="absolute inset-0 w-full h-full pointer-events-none"
                    viewBox="0 0 920 255"
                    preserveAspectRatio="none"
                    fill="none"
                  >
                    {/* Line 1: SPEED box to truck */}
                    <path d="M 198 70 L 270 105" stroke="#CBD5E1" strokeWidth="1.3" />
                    <circle cx="270" cy="105" r="3.5" fill="#111113" />

                    {/* Line 2: FUEL box to truck */}
                    <path d="M 198 146 L 270 175" stroke="#CBD5E1" strokeWidth="1.3" />
                    <circle cx="270" cy="175" r="3.5" fill="#111113" />

                    {/* Line 3: REEFER box to truck */}
                    <circle cx="650" cy="95" r="3.5" fill="#111113" />
                    <path d="M 650 95 L 685 38 L 712 38" stroke="#CBD5E1" strokeWidth="1.3" />

                    {/* Line 4: LOAD box to truck */}
                    <circle cx="650" cy="146" r="3.5" fill="#111113" />
                    <path d="M 650 146 L 712 146" stroke="#CBD5E1" strokeWidth="1.3" />
                  </svg>
                </div>

                {/* Mobile Fallback: Clean Non-Overlapping Grid */}
                <div className="md:hidden flex flex-col gap-2.5">
                  <div className="w-full h-[170px] flex items-center justify-center">
                    <CachedTruckImage
                      src={getVehiclePhotoUrl(activeShipment.vehicleId)}
                      alt={activeShipment.trailer}
                      className="w-full h-full object-contain drop-shadow-xs"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="bg-white/95 border border-neutral-200/90 rounded-xl px-3 py-2 shadow-xs">
                      <div className="text-[9px] font-mono uppercase text-neutral-400 font-semibold">SPEED</div>
                      <div className="text-xs font-bold text-[#111113] mt-0.5">{liveSpeedDisplay}</div>
                    </div>
                    <div className="bg-white/95 border border-neutral-200/90 rounded-xl px-3 py-2 shadow-xs">
                      <div className="text-[9px] font-mono uppercase text-neutral-400 font-semibold">FUEL · RANGE</div>
                      <div className="text-xs font-bold text-[#111113] mt-0.5">{fuelDisplay}</div>
                    </div>
                    <div className="bg-white/95 border border-neutral-200/90 rounded-xl px-3 py-2 shadow-xs">
                      <div className="text-[9px] font-mono uppercase text-neutral-400 font-semibold">REEFER</div>
                      <div className="text-xs font-bold text-[#111113] mt-0.5">{activeShipment.driver.reeferTemp}</div>
                    </div>
                    <div className="bg-white/95 border border-neutral-200/90 rounded-xl px-3 py-2 shadow-xs">
                      <div className="text-[9px] font-mono uppercase text-neutral-400 font-semibold">LOAD</div>
                      <div className="text-xs font-bold text-[#111113] mt-0.5">
                        {activeShipment.loadPlan.loadedPositions}/{activeShipment.loadPlan.totalPositions} ·{' '}
                        {activeShipment.loadPlan.cargoWeightLb.toLocaleString()} lb
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Bottom Source-to-Destination Route Diagram (Exact Dashboard Design) */}
              {(() => {
                const clampedPct = Math.min(84, Math.max(12, activeShipment.progressPct));
                const showDetourArc = activeShipment.hasApprovedAlternateRoute;
                const isIncidentAhead = activeShipment.status === 'at_risk';

                return (
                  <div className="border-t border-neutral-200/60 pt-7 pb-2 mt-0.5">
                    <div className="relative w-full max-w-[680px] mx-auto h-[42px]">
                      {/* Track Base Line */}
                      <div className="relative h-[2.5px] w-full bg-neutral-300/80 rounded-full">
                        {/* Covered segment (black) */}
                        <div
                          className="absolute left-0 h-[2.5px] bg-[#111113] rounded-full transition-all duration-500"
                          style={{ width: `${clampedPct}%` }}
                        />

                        {/* Active Incident / Congested segment (red) — only when at_risk */}
                        {isIncidentAhead && (
                          <div
                            className="absolute h-[3.5px] -top-[0.5px] bg-[#F0484A] rounded-full shadow-xs"
                            style={{ left: `${clampedPct}%`, width: `${Math.min(30, 92 - clampedPct)}%` }}
                          />
                        )}
                      </div>

                      {/* Purple Curved/Dashed Detour Arc + Floating Pill — ONLY when vehicle has an actual approved or active alternate route */}
                      {showDetourArc && (
                        <>
                          <svg
                            className="absolute left-[26%] w-[48%] h-12 -top-10 pointer-events-none"
                            viewBox="0 0 200 60"
                            fill="none"
                          >
                            <path
                              d="M 5 48 C 50 2, 150 2, 195 48"
                              stroke="#6C3BFF"
                              strokeWidth="1.8"
                              strokeDasharray="3.5 3.5"
                            />
                          </svg>

                          <div className="absolute left-[50%] -top-11 -translate-x-1/2 z-10 bg-[#0F1026] text-white text-[9.5px] font-mono px-2.5 py-0.5 rounded-full shadow-md flex items-center gap-1.5 whitespace-nowrap">
                            <div className="w-1.5 h-1.5 rounded-full bg-[#6C3BFF]" />
                            <span>{activeShipment.timelineStops.detour?.label || 'Alternate route'}</span>
                            <span className="text-neutral-400">•</span>
                            <span className="text-[#A78BFA] font-bold">
                              {activeShipment.timelineStops.detour?.timeSaved || 'Active'}
                            </span>
                          </div>
                        </>
                      )}

                      {/* Source / Origin Marker & Label */}
                      <div className="absolute left-0 -translate-x-1/2 -top-[5px] flex flex-col items-center">
                        <div className="w-2.5 h-2.5 rounded-full bg-[#111113] ring-4 ring-[#F4F4F2]" />
                        <span className="text-[10px] font-bold text-[#111113] mt-1.5 whitespace-nowrap max-w-[140px] truncate">
                          {activeShipment.timelineStops.origin.name}
                        </span>
                        <span className="text-[8.5px] text-neutral-400">
                          {activeShipment.timelineStops.origin.time}
                        </span>
                      </div>

                      {/* Live Vehicle Icon */}
                      <div
                        className="absolute -translate-x-1/2 -top-[11px] w-6 h-6 rounded-full bg-[#111113] text-white flex items-center justify-center shadow-md z-20 ring-3 ring-[#F4F4F2] transition-all duration-500"
                        style={{ left: `${clampedPct}%` }}
                      >
                        <Truck className="w-3.5 h-3.5" />
                      </div>

                      {/* Midpoint Status / Remaining Label Under Segment */}
                      <div
                        className="absolute -translate-x-1/2 top-2.5 flex flex-col items-center"
                        style={{ left: `${Math.min(72, Math.max(28, clampedPct + 12))}%` }}
                      >
                        <span className="text-[9.5px] font-semibold text-[#111113] whitespace-nowrap">
                          {isIncidentAhead
                            ? activeShipment.timelineStops.congested.name
                            : `${activeShipment.progressPct}% • ${activeShipment.remainingKm} km left`}
                        </span>
                        {isIncidentAhead && (
                          <span className="text-[8.5px] font-bold text-[#F0484A] mt-0.5">
                            {activeShipment.timelineStops.congested.speedDrop}
                          </span>
                        )}
                      </div>

                      {/* Destination Marker & Label */}
                      <div className="absolute right-0 translate-x-1/2 -top-[6px] flex flex-col items-center">
                        <div className="w-3 h-3 rounded-full border-2 border-[#111113] bg-white ring-4 ring-[#F4F4F2]" />
                        <span className="text-[10px] font-bold text-[#111113] mt-1.5 whitespace-nowrap max-w-[140px] truncate">
                          {activeShipment.timelineStops.destination.name}
                        </span>
                        <span className={`text-[8.5px] font-bold ${isIncidentAhead ? 'text-[#F0484A]' : 'text-[#6C3BFF]'}`}>
                          ETA {activeShipment.timelineStops.destination.eta}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* Card 2: Load Plan + PO/BOL Documentation */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              {/* Load Plan (col-span-9) — Deterministic Seeded Simulated Load Plan */}
              <div className="md:col-span-9 bg-[#F4F4F2] border border-[#E7E7E4] rounded-[22px] p-3 sm:p-3.5 shadow-xs flex flex-col justify-between gap-2.5">
                <div className="flex-1 flex flex-col justify-between min-h-0">
                  <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-neutral-200/60">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-xs sm:text-[13px] font-bold text-[#111113]">
                          Load plan · {activeShipment.trailer}
                        </h3>
                        <span className="text-[9px] font-mono uppercase tracking-wider px-1.5 py-0.5 rounded bg-white border border-neutral-200 text-neutral-500 font-semibold">
                          Simulated
                        </span>
                      </div>
                      <p className="text-[10px] text-neutral-500 mt-0.5 font-medium">
                        {activeShipment.loadPlan.summaryText} · {activeShipment.loadPlan.emptyPositions} empty
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1.5 bg-[#F5F0FF] text-[#6C3BFF] text-[10px] font-bold px-2 py-0.5 rounded-full border border-[#E9D5FF]/60 select-none shrink-0">
                      <ShieldCheck className="w-3 h-3 text-[#6C3BFF]" />
                      <span>
                        {activeShipment.loadPlan.specialCargoLabel || activeShipment.tempBadge}
                      </span>
                    </span>
                  </div>

                  {/* Responsive Full-Width 2-Row Pallet Grid */}
                  {(() => {
                    const lp = activeShipment.loadPlan;
                    const half = Math.max(1, Math.ceil(lp.totalPositions / 2));
                    const renderSlot = (num: number) => {
                      const weight = lp.palletWeightsLb[num - 1] || 0;
                      const isLoaded = num <= lp.loadedPositions;
                      const isSpecial = num === lp.specialSlot;
                      const isSelected = selectedPallet === num;

                      if (isSpecial || isSelected) {
                        return (
                          <button
                            key={num}
                            type="button"
                            onClick={() => setSelectedPallet(isSelected ? null : num)}
                            title={`Slot ${num}: ${weight} lb${isSpecial && lp.specialCargoLabel ? ` (${lp.specialCargoLabel})` : ''}`}
                            className={`w-full h-full min-h-[46px] rounded-lg flex flex-col items-center justify-center font-mono bg-[#6C3BFF] text-white hover:opacity-95 transition-all cursor-pointer shadow-xs ${
                              isSelected ? 'ring-2 ring-[#6C3BFF]/45 scale-[1.02]' : ''
                            }`}
                          >
                            <span className="text-[9.5px] font-bold opacity-85 leading-none">
                              {String(num).padStart(2, '0')}
                            </span>
                            <span className="text-[11px] font-bold leading-none mt-1">
                              {weight}
                            </span>
                          </button>
                        );
                      }

                      if (isLoaded) {
                        return (
                          <button
                            key={num}
                            type="button"
                            onClick={() => setSelectedPallet(num)}
                            title={`Slot ${num}: ${weight} lb`}
                            className="w-full h-full min-h-[46px] rounded-lg flex flex-col items-center justify-center font-mono bg-[#111113] text-white hover:opacity-90 hover:scale-[1.01] transition-all cursor-pointer shadow-xs"
                          >
                            <span className="text-[9.5px] font-bold opacity-80 leading-none">
                              {String(num).padStart(2, '0')}
                            </span>
                            <span className="text-[11px] font-bold leading-none mt-1">
                              {weight}
                            </span>
                          </button>
                        );
                      }

                      return (
                        <div
                          key={num}
                          title={`Slot ${num}: Empty`}
                          className="w-full h-full min-h-[46px] rounded-lg border border-dashed border-neutral-300 bg-white/85 flex items-center justify-center text-[10.5px] font-bold font-mono text-neutral-400 select-none"
                        >
                          {String(num).padStart(2, '0')}
                        </div>
                      );
                    };

                    return (
                      <div className="my-2 flex-1 flex flex-col justify-center gap-1.5 sm:gap-2 min-h-[104px]">
                        <div
                          className="grid flex-1 gap-1.5 sm:gap-2"
                          style={{ gridTemplateColumns: `repeat(${half}, minmax(0, 1fr))` }}
                        >
                          {Array.from({ length: half }, (_, i) => i + 1).map(renderSlot)}
                        </div>
                        <div
                          className="grid flex-1 gap-1.5 sm:gap-2"
                          style={{ gridTemplateColumns: `repeat(${half}, minmax(0, 1fr))` }}
                        >
                          {Array.from({ length: lp.totalPositions - half }, (_, i) => i + 1 + half).map(renderSlot)}
                        </div>
                      </div>
                    );
                  })()}

                  {/* Legend below loading grid */}
                  <div className="flex items-center gap-3.5 text-[9.5px] text-neutral-500 font-medium flex-wrap">
                    <div className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-[#111113]" />
                      <span>Loaded ({activeShipment.loadPlan.loadedPositions})</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-[#6C3BFF]" />
                      <span>
                        {activeShipment.loadPlan.specialCargoLabel
                          ? `${activeShipment.loadPlan.specialCargoLabel} (Slot ${activeShipment.loadPlan.specialSlot})`
                          : 'Selected cargo'}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full border border-neutral-400 bg-white" />
                      <span>Empty ({activeShipment.loadPlan.emptyPositions})</span>
                    </div>
                  </div>
                </div>

                {/* Axle Weight Distribution */}
                <div className="bg-white rounded-xl p-2 px-3 sm:px-4 border border-neutral-200/60 shadow-2xs mt-1">
                  <div className="grid grid-cols-4 gap-2 text-left">
                    <div>
                      <div className="text-[8px] font-mono uppercase text-neutral-400 font-semibold">STEER</div>
                      <div className="text-xs font-bold text-[#111113] mt-0.5">
                        {activeShipment.loadPlan.steerWeightLb.toLocaleString()} lb
                      </div>
                      <div className="h-[2.5px] w-10 bg-[#111113] rounded-full mt-1" />
                    </div>
                    <div>
                      <div className="text-[8px] font-mono uppercase text-neutral-400 font-semibold">DRIVE</div>
                      <div className="text-xs font-bold text-[#111113] mt-0.5">
                        {activeShipment.loadPlan.driveWeightLb.toLocaleString()} lb
                      </div>
                      <div className="h-[2.5px] w-12 bg-[#111113] rounded-full mt-1" />
                    </div>
                    <div>
                      <div className="text-[8px] font-mono uppercase text-neutral-400 font-semibold">TRAILER</div>
                      <div className="text-xs font-bold text-[#111113] mt-0.5">
                        {activeShipment.loadPlan.trailerWeightLb.toLocaleString()} lb
                      </div>
                      <div className="h-[2.5px] w-11 bg-[#111113] rounded-full mt-1" />
                    </div>
                    <div>
                      <div className="text-[8px] font-mono uppercase text-neutral-400 font-semibold">GROSS</div>
                      <div className="text-xs font-bold text-emerald-700 mt-0.5">
                        {activeShipment.loadPlan.grossWeightLb.toLocaleString()} / {activeShipment.loadPlan.maxGrossLb.toLocaleString()}
                      </div>
                      <div className="h-[2.5px] w-14 bg-[#84CC16] rounded-full mt-1" />
                    </div>
                  </div>
                </div>
              </div>

              {/* PO / BOL & Documents (col-span-3) — Unique to each shipment */}
              <div className="md:col-span-3 bg-[#F4F4F2] border border-[#E7E7E4] rounded-[22px] p-3 sm:p-3.5 shadow-xs flex flex-col justify-between">
                <div>
                  <div className="text-[8.5px] font-mono uppercase text-neutral-400 font-semibold">PO / BOL</div>
                  <div className="text-xs font-bold text-[#111113] mt-0.5 truncate">{activeShipment.poBolNumber}</div>

                  <div className="mt-1.5 pt-1.5 border-t border-neutral-200/60 space-y-1 text-xs">
                    <div>
                      <div className="text-[8px] font-mono uppercase text-neutral-400 font-semibold">PICKUP</div>
                      <div className="text-neutral-800 font-semibold text-[11px] mt-0.5 truncate">{activeShipment.pickupTimeAndDock}</div>
                    </div>
                    <div>
                      <div className="text-[8px] font-mono uppercase text-neutral-400 font-semibold">POD</div>
                      <div className="text-neutral-600 font-semibold text-[11px] mt-0.5">{activeShipment.podType}</div>
                    </div>
                  </div>
                </div>

                <div className="mt-1.5 pt-1.5 border-t border-neutral-200/60 space-y-1">
                  <div className="text-[8px] font-mono uppercase text-neutral-400 font-semibold">
                    DOCUMENTS · 3
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-white border border-neutral-200/70 shadow-2xs text-xs">
                      <FileText className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                      <div className="flex-1 truncate">
                        <div className="text-[10px] font-bold text-neutral-800 truncate">{activeShipment.documents.bol.name}</div>
                        <div className="text-[8.5px] text-amber-600">{activeShipment.documents.bol.status}</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-white border border-neutral-200/70 shadow-2xs text-xs">
                      <FileText className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
                      <div className="flex-1 truncate">
                        <div className="text-[10px] font-bold text-neutral-800 truncate">{activeShipment.documents.rateSheet.name}</div>
                        <div className="text-[8.5px] text-neutral-400">{activeShipment.documents.rateSheet.amount}</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-white border border-neutral-200/70 shadow-2xs text-xs">
                      <FileText className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                      <div className="flex-1 truncate">
                        <div className="text-[10px] font-bold text-neutral-800 truncate">{activeShipment.documents.pod.name}</div>
                        <div className="text-[8.5px] text-amber-600 font-medium">{activeShipment.documents.pod.status}</div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* RIGHT COLUMN: ROUTE AGENT & SHIPMENT TIMELINE (col-span-4) */}
          <div className="xl:col-span-4 flex flex-col gap-3">
            {/* Route Agent Card */}
            <div className="bg-white border border-neutral-200/90 rounded-[22px] sm:rounded-[24px] shadow-xs flex flex-col justify-between overflow-hidden">
              <div className="p-4 sm:p-4.5 pb-2.5">
                <div className="flex items-center justify-between pb-1.5 border-b border-neutral-100">
                  <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#6C3BFF]">
                    <div className="w-3.5 h-3.5 rounded-full bg-[#111113] border border-[#6C3BFF]/60 flex items-center justify-center text-[#6C3BFF]">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#6C3BFF] animate-pulse" />
                    </div>
                    <span>Route Agent</span>
                  </div>
                  <span className="text-[9.5px] font-mono text-neutral-400 font-semibold">
                    {activeShipment.routeAgent.confidence} · {activeShipment.routeAgent.timeAgo}
                  </span>
                </div>

                <h3 className="text-sm sm:text-[14px] font-bold text-[#111113] mt-2">
                  {activeShipment.routeAgent.title}
                </h3>

                <div className="mt-2 space-y-1.5 text-xs">
                  <div>
                    <div className="text-[8.5px] font-mono uppercase text-neutral-400 font-semibold tracking-wider">
                      STATUS
                    </div>
                    <p className="text-[10.5px] text-neutral-600 mt-0.2 leading-relaxed">
                      {activeShipment.routeAgent.whatHappened}
                    </p>
                  </div>

                  <div>
                    <div className="text-[8.5px] font-mono uppercase text-neutral-400 font-semibold tracking-wider">
                      CORRIDOR ASSESSMENT
                    </div>
                    <p className="text-[10.5px] text-neutral-600 mt-0.2 leading-relaxed">
                      {activeShipment.routeAgent.why}
                    </p>
                  </div>

                  <div>
                    <div className="text-[8.5px] font-mono uppercase text-neutral-400 font-semibold tracking-wider">
                      RECOMMENDATION
                    </div>
                    <p className="text-[10.5px] text-neutral-600 mt-0.2 leading-relaxed">
                      {activeShipment.routeAgent.recommendation}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 mt-2.5 p-2 rounded-xl bg-[#F5F5F3] border border-neutral-200/50 text-center">
                  <div>
                    <div className="text-xs font-bold text-neutral-800">{activeShipment.routeAgent.metrics.timeSaved}</div>
                    <div className="text-[8.5px] text-neutral-400 mt-0.5 font-medium">ETA Delta</div>
                  </div>
                  <div>
                    <div className="text-xs font-bold text-neutral-800">{activeShipment.routeAgent.metrics.extraDistance}</div>
                    <div className="text-[8.5px] text-neutral-400 mt-0.5 font-medium">Dist Delta</div>
                  </div>
                  <div>
                    <div className="text-xs font-bold text-emerald-600">{activeShipment.routeAgent.metrics.windowStatus}</div>
                    <div className="text-[8.5px] text-neutral-400 mt-0.5 font-medium">Window</div>
                  </div>
                </div>
              </div>

              <div className="px-4 sm:px-4.5 pb-3.5 pt-0.5">
                {activeShipment.routeAgent.isApproved ? (
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center gap-2 bg-[#F4EEFF] border border-[#E9D5FF]/80 rounded-[16px] px-3 py-2 text-[11px] text-[#5B21B6] font-medium shadow-2xs leading-tight">
                      <Check className="w-3.5 h-3.5 text-[#6C3BFF] stroke-[2.8] shrink-0" />
                      <span>
                        Approved by {activeShipment.routeAgent.approvedBy} at {activeShipment.routeAgent.approvedAt}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsApprovalModalOpen(true)}
                      className="inline-flex items-center gap-1.5 bg-white border border-neutral-200/90 hover:bg-neutral-50 text-[#111113] text-xs font-semibold px-3.5 py-1.5 rounded-full shadow-2xs transition-colors cursor-pointer w-fit"
                    >
                      <Eye className="w-3.5 h-3.5 text-neutral-600" />
                      <span>View route</span>
                    </button>
                  </div>
                ) : activeShipment.routeAgent.hasPendingProposal ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setIsApprovalModalOpen(true)}
                      className="flex-1 bg-[#111113] hover:bg-neutral-800 text-white text-xs font-semibold py-1.5 px-3 rounded-xl transition-colors cursor-pointer flex items-center justify-center gap-1.5 shadow-xs"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Approve reroute</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsApprovalModalOpen(true)}
                      className="border border-neutral-200 text-neutral-700 text-xs font-medium py-1.5 px-3 rounded-xl hover:bg-neutral-50 transition-colors cursor-pointer flex items-center gap-1 shadow-2xs"
                    >
                      <Eye className="w-3.5 h-3.5 text-neutral-500" />
                      <span>View route</span>
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setIsApprovalModalOpen(true)}
                    className="inline-flex items-center gap-1.5 bg-white border border-neutral-200/90 hover:bg-neutral-50 text-[#111113] text-xs font-semibold px-3.5 py-1.5 rounded-full shadow-2xs transition-colors cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5 text-neutral-600" />
                    <span>View active route</span>
                  </button>
                )}
              </div>
            </div>

            {/* Shipment Timeline Card (Real Events Only) */}
            <div className="bg-[#F4F4F2] border border-[#E7E7E4] rounded-[22px] sm:rounded-[24px] p-3.5 sm:p-4 shadow-xs">
              <div className="flex items-center justify-between pb-1.5 border-b border-neutral-200/60">
                <h3 className="text-xs sm:text-[13px] font-bold text-[#111113]">Shipment timeline</h3>
                <span className="text-[9px] font-mono text-neutral-400 font-semibold">LIVE RECORDS</span>
              </div>

              <div className="mt-2.5 space-y-2.5 relative before:absolute before:left-2.5 before:top-2 before:bottom-2 before:w-[1px] before:bg-neutral-300">
                {activeShipment.shipmentTimeline.map((event, idx) => {
                  let badge = (
                    <div className="w-5 h-5 rounded-full bg-[#10B981] text-white flex items-center justify-center shrink-0 shadow-xs ring-2 ring-[#F4F4F2]">
                      <CheckCircle2 className="w-3 h-3 stroke-[2.5]" />
                    </div>
                  );
                  if (event.type === 'alert') {
                    badge = (
                      <div className="w-5 h-5 rounded-full bg-[#EF4444] text-white flex items-center justify-center shrink-0 shadow-xs ring-2 ring-[#F4F4F2]">
                        <AlertTriangle className="w-3 h-3 stroke-[2.5]" />
                      </div>
                    );
                  } else if (event.type === 'agent') {
                    badge = (
                      <div className="w-5 h-5 rounded-full bg-[#111113] text-[#A78BFA] flex items-center justify-center shrink-0 border border-[#6C3BFF]/40 shadow-xs ring-2 ring-[#F4F4F2]">
                        <Sparkles className="w-2.5 h-2.5 fill-[#A78BFA]" />
                      </div>
                    );
                  } else if (event.type === 'approved') {
                    badge = (
                      <div className="w-5 h-5 rounded-full bg-[#6C3BFF] text-white flex items-center justify-center shrink-0 shadow-xs ring-2 ring-[#F4F4F2]">
                        <Check className="w-3 h-3 stroke-[2.8]" />
                      </div>
                    );
                  } else if (event.type === 'delivery') {
                    badge = (
                      <div className="w-5 h-5 rounded-full border-2 border-neutral-300 bg-white text-neutral-400 flex items-center justify-center shrink-0 shadow-xs ring-2 ring-[#F4F4F2]">
                        <Clock className="w-2.5 h-2.5 text-neutral-400" />
                      </div>
                    );
                  }

                  return (
                    <div key={idx} className="flex items-start gap-2.5 relative z-10">
                      {badge}
                      <div className="min-w-0 flex-1">
                        <div className="text-[9px] font-mono text-neutral-400 font-semibold">{event.time}</div>
                        <div className="text-[11.5px] font-bold text-[#111113] leading-tight">{event.title}</div>
                        <div className="text-[10.5px] text-neutral-500 mt-0.2 leading-tight truncate">
                          {event.subtitle}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Route Approval Modal */}
      <RouteApprovalModal
        isOpen={isApprovalModalOpen}
        onClose={() => setIsApprovalModalOpen(false)}
        data={activeShipment.approvalModalData}
        onApprove={handleModalApprove}
        onReject={() => setIsApprovalModalOpen(false)}
      />

      {/* Share Tracking Modal */}
      <ShareLiveTrackingModal
        isOpen={isShareModalOpen}
        onClose={() => setIsShareModalOpen(false)}
        shipmentId={activeShipment.id}
        customerName={activeShipment.driver.name}
        initialTrackingUrl={`track.fleetforge.io/s/${activeShipment.id}`}
        hasReeferTelemetry={false}
        onSendSuccess={(data) => {
          const names = data.recipients.map((r) => r.name.split(' ')[0]).join(' and ') || 'recipient';
          setShareToast(`Live tracking link shared with ${names} · Logged to Inbox`);
          setTimeout(() => setShareToast(null), 4500);
        }}
      />

      <AnimatePresence>
        {shareToast && (
          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.96 }}
            className="fixed bottom-6 right-6 z-50 bg-[#111113] text-white px-4 py-2.5 rounded-2xl shadow-xl flex items-center gap-2.5 text-xs font-medium border border-white/10"
          >
            <div className="w-5 h-5 rounded-full bg-[#10B981] text-white flex items-center justify-center shrink-0">
              <Check className="w-3 h-3 stroke-[3]" />
            </div>
            <span>{shareToast}</span>
            <button
              type="button"
              onClick={() => setShareToast(null)}
              className="text-neutral-400 hover:text-white ml-1 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  );
};
