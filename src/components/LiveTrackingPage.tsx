import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Sparkles,
  Search,
  Bell,
  HelpCircle,
  Share2,
  Phone,
  MessageSquare,
  AlertTriangle,
  X,
  RotateCw,
  Eye,
  Check,
  CheckCircle2,
  Clock,
  Layers,
  Compass,
  SlidersHorizontal,
  Truck,
} from 'lucide-react';
import { NavPage } from './Sidebar';
import { LiveFleetMap } from './map/LiveFleetMap';
import { ShareLiveTrackingModal, SharedTrackingData } from './tracking/ShareLiveTrackingModal';
import { RouteApprovalModal, RouteApprovalData } from './dispatch/RouteApprovalModal';
import { fleetforgeApi, getCachedApiResponse, LiveVehicle, LiveIncident, LivePlannedRoute, subscribeToIncidentUpdates } from '../services/fleetforgeApi';
import { getVehiclePhotoUrl } from '../utils/vehicleImages';

interface LiveTrackingPageProps {
  onNavigate: (page: NavPage) => void;
  onBackToLanding?: () => void;
  onSelectShipment?: (id: string) => void;
}

interface VehicleData {
  id: string;
  type: string;
  trailer: string;
  statusBadge: string;
  statusBg: string;
  driverName: string;
  driverDuty: string;
  avatar: string;
  image: string;
  speed: string;
  speedDelta: string;
  speedDeltaColor?: string;
  reefer: string;
  reeferStatus: string;
  fuel: string;
  fuelRange: string;
  hoursLeft: string;
  breakDue: string;
  origin: string;
  eta: string;
  progressPct: string;
  miles: string;
  window: string;
  routeAgentTitle: string;
  routeAgentNote: string;
  currentRoad: string;
  statusPill: string;
  statusPillBg: string;
}

const VEHICLES: Record<string, VehicleData> = {
  'V-204': {
    id: 'V-204',
    type: 'Sleeper tractor',
    trailer: "53' reefer · Oakland DC → Acme Sacramento",
    statusBadge: 'At Risk',
    statusBg: 'bg-amber-50 text-amber-700 border-amber-200',
    driverName: 'Marcus Johnson',
    driverDuty: 'CDL-A · 6h 12m on duty today',
    avatar: '/avatar-marcus.png',
    image: '/dashboard-truck.png',
    speed: '38 mph',
    speedDelta: '-24% vs plan',
    speedDeltaColor: 'text-[#F0484A]',
    reefer: '34.1°F',
    reeferStatus: 'Set 34°F · in range',
    fuel: '64%',
    fuelRange: '412 mi range',
    hoursLeft: '4h 48m',
    breakDue: 'Break due 1:46 PM',
    origin: 'Oakland DC · 09:48',
    eta: 'ETA 3:18 PM',
    progressPct: '62%',
    miles: '50 of 81 mi',
    window: 'Window 3:00–3:30 PM',
    routeAgentTitle: 'Reroute approved by Sarah Bennett',
    routeAgentNote:
      'Marcus is switching to I-680 via Walnut Creek. New ETA 3:18 PM, inside the 3:00–3:30 window. Acme Retail has the update.',
    currentRoad: 'I-680 · Benicia',
    statusPill: 'In Transit',
    statusPillBg: 'bg-[#F5F2FF] text-[#6C3BFF] border border-[#E0D7FE]',
  },
  'V-118': {
    id: 'V-118',
    type: 'Day cab tractor',
    trailer: "53' dry van · Stockton DC → Atlas Tracy",
    statusBadge: 'Delayed',
    statusBg: 'bg-red-50 text-[#F0484A] border-red-200',
    driverName: 'Emily Rodriguez',
    driverDuty: 'CDL-A · 5h 40m on duty today',
    avatar: '/avatar-emily.png',
    image: '/clean-truck.png',
    speed: '0 mph',
    speedDelta: 'Dwell 42 min',
    speedDeltaColor: 'text-neutral-500',
    reefer: 'Ambient',
    reeferStatus: 'Dry load',
    fuel: '54%',
    fuelRange: '380 mi range',
    hoursLeft: '5h 20m',
    breakDue: 'Break taken at Tracy',
    origin: 'Stockton DC · 10:05',
    eta: 'ETA 1:05 PM',
    progressPct: '18%',
    miles: '14 of 78 mi',
    window: 'Window 12:30–1:00 PM',
    routeAgentTitle: 'Dock congestion at Tracy DC',
    routeAgentNote:
      'Door delay detected. Emily has a dock appointment at 13:30 in Tracy that overlaps this drop.',
    currentRoad: 'Tracy DC',
    statusPill: 'Delayed · 22 min',
    statusPillBg: 'bg-red-50 text-[#F0484A] border border-red-200',
  },
  'V-162': {
    id: 'V-162',
    type: 'Sleeper tractor',
    trailer: "53' reefer · Richmond DC → Fremont",
    statusBadge: 'In Transit',
    statusBg: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    driverName: 'Daniel Carter',
    driverDuty: 'CDL-A · 4h 10m on duty today',
    avatar: '/avatar-luis.png',
    image: '/vehicle-v162.jpg',
    speed: '54 mph',
    speedDelta: 'On plan',
    speedDeltaColor: 'text-emerald-600',
    reefer: '33.8°F',
    reeferStatus: 'Set 34°F · in range',
    fuel: '78%',
    fuelRange: '520 mi range',
    hoursLeft: '6h 50m',
    breakDue: 'Break due 3:30 PM',
    origin: 'Richmond DC · 10:40',
    eta: 'ETA 12:45 PM',
    progressPct: '71%',
    miles: '42 of 59 mi',
    window: 'Window 12:30–1:15 PM',
    routeAgentTitle: 'Optimal corridor on I-880 S',
    routeAgentNote: 'Speed stable at 54 mph. Customer dock alerted for 12:45 PM arrival.',
    currentRoad: 'I-880 S · Hayward',
    statusPill: 'In Transit',
    statusPillBg: 'bg-[#F5F2FF] text-[#6C3BFF] border border-[#E0D7FE]',
  },
  'V-231': {
    id: 'V-231',
    type: 'Sleeper tractor',
    trailer: "53' flatbed · Oakland Port → Sacramento",
    statusBadge: 'Arriving',
    statusBg: 'bg-blue-50 text-blue-700 border-blue-200',
    driverName: 'Andre Williams',
    driverDuty: 'CDL-A · 7h 05m on duty today',
    avatar: '/avatar-marcus.png',
    image: '/vehicle-v231.jpg',
    speed: '22 mph',
    speedDelta: 'Arriving',
    speedDeltaColor: 'text-blue-600',
    reefer: 'N/A',
    reeferStatus: 'Flatbed steel',
    fuel: '22%',
    fuelRange: '140 mi range',
    hoursLeft: '3h 55m',
    breakDue: 'Service due at Westbay',
    origin: 'Oakland Port · 08:30',
    eta: 'ETA 12:12 PM',
    progressPct: '94%',
    miles: '76 of 81 mi',
    window: 'Window 11:45–12:15 PM',
    routeAgentTitle: 'Final mile approach',
    routeAgentNote: 'Tire pressure sensor normal. Destination staging bay 4 reserved.',
    currentRoad: 'West Sacramento',
    statusPill: 'Out for Delivery',
    statusPillBg: 'bg-blue-50 text-blue-700 border border-blue-200',
  },
  'V-077': {
    id: 'V-077',
    type: 'Box truck 26',
    trailer: "26' reefer · Concord → Benicia",
    statusBadge: 'In Transit',
    statusBg: 'bg-purple-50 text-purple-700 border-purple-200',
    driverName: 'Robert Kim',
    driverDuty: 'CDL-B · 3h 15m on duty today',
    avatar: '/avatar-emily.png',
    image: '/vehicle-v077.jpg',
    speed: '47 mph',
    speedDelta: 'Reefer 36.8°F',
    speedDeltaColor: 'text-neutral-500',
    reefer: '36.8°F',
    reeferStatus: 'Set 36°F · stable',
    fuel: '82%',
    fuelRange: '460 mi range',
    hoursLeft: '7h 45m',
    breakDue: 'Break due 4:00 PM',
    origin: 'Concord DC · 11:15',
    eta: 'ETA 1:40 PM',
    progressPct: '55%',
    miles: '24 of 44 mi',
    window: 'Window 1:30–2:00 PM',
    routeAgentTitle: 'Reefer cycle monitored',
    routeAgentNote: 'Compressor cycling on schedule. Temperature steady within 1.0°F tolerance.',
    currentRoad: 'SR-4 W · Concord',
    statusPill: 'In Transit',
    statusPillBg: 'bg-[#F5F2FF] text-[#6C3BFF] border border-[#E0D7FE]',
  },
  'V-305': {
    id: 'V-305',
    type: 'Sleeper tractor',
    trailer: "53' dry van · Fairfield → Davis",
    statusBadge: 'In Transit',
    statusBg: 'bg-neutral-50 text-neutral-700 border-neutral-200',
    driverName: 'Tyler Brooks',
    driverDuty: 'CDL-A · 2h 50m on duty today',
    avatar: '/avatar-luis.png',
    image: '/vehicle-v212.jpg',
    speed: '51 mph',
    speedDelta: 'On plan',
    speedDeltaColor: 'text-emerald-600',
    reefer: 'Ambient',
    reeferStatus: 'Dry load',
    fuel: '70%',
    fuelRange: '440 mi range',
    hoursLeft: '8h 10m',
    breakDue: 'Break due 5:15 PM',
    origin: 'Fairfield · 10:45',
    eta: 'ETA 2:15 PM',
    progressPct: '38%',
    miles: '28 of 74 mi',
    window: 'Window 2:00–2:45 PM',
    routeAgentTitle: 'I-80 W traffic clear',
    routeAgentNote: 'No bottlenecks reported past Dixon corridor. Monitored continuously.',
    currentRoad: 'I-80 W · Fairfield',
    statusPill: 'In Transit',
    statusPillBg: 'bg-[#F5F2FF] text-[#6C3BFF] border border-[#E0D7FE]',
  },
};

export const LiveTrackingPage: React.FC<LiveTrackingPageProps> = ({
  onNavigate,
}) => {
  const [viewMode, setViewMode] = useState<'map' | 'split' | 'list'>('map');
  const [selectedVehicle, setSelectedVehicle] = useState<string | null>(null);
  const [filterMode, setFilterMode] = useState<'all' | 'moving' | 'alerts' | 'at_risk' | 'stopped'>('all');
  const [mapFilter, setMapFilter] = useState<'all' | 'drivers' | 'shipments' | 'delayed' | 'at_risk' | 'completed'>('all');
  const [showDetailPanel, setShowDetailPanel] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');

  // Modals state
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  const [isApprovalModalOpen, setIsApprovalModalOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [liveBackendVehicles, setLiveBackendVehicles] = useState<LiveVehicle[]>(
    () => getCachedApiResponse<{ items: LiveVehicle[]; total: number }>('/api/v1/fleet?limit=100')?.items ?? []
  );
  const [liveIncidents, setLiveIncidents] = useState<LiveIncident[]>(
    () => getCachedApiResponse<{ items: LiveIncident[]; total: number }>('/api/v1/incidents/active?limit=50')?.items ?? []
  );
  const [liveRoutes, setLiveRoutes] = useState<LivePlannedRoute[]>(
    () => getCachedApiResponse<{ routes: LivePlannedRoute[] }>('/api/v1/routes?limit=100&include_proposal_coordinates=false')?.routes ?? []
  );
  const [placeNames, setPlaceNames] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!selectedVehicle) return;
    const sel = liveBackendVehicles.find((v) => v.vehicle_id === selectedVehicle);
    if (sel && sel.latitude != null && sel.longitude != null && !placeNames[sel.vehicle_id]) {
      fleetforgeApi.reverseGeocode(sel.latitude, sel.longitude).then((res) => {
        if (res) {
          const place =
            res.street && res.city
              ? `${res.street}, ${res.city}`
              : res.subdivision
              ? `${res.subdivision}, ${res.city}`
              : res.formatted_address;
          setPlaceNames((prev) => ({ ...prev, [sel.vehicle_id]: place }));
        }
      });
    }
  }, [selectedVehicle, liveBackendVehicles, placeNames]);

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      const [vehRes, incRes, routesRes] = await Promise.all([
        fleetforgeApi.getFleetVehicles(100),
        fleetforgeApi.getActiveIncidents(50),
        fleetforgeApi.getRoutesOverview(100, false),
      ]);
      if (!mounted) return;
      if (vehRes?.items) setLiveBackendVehicles(vehRes.items);
      if (incRes?.items) setLiveIncidents(incRes.items);
      if (routesRes?.routes) setLiveRoutes(routesRes.routes);
    };
    load();
    const timer = setInterval(load, 15000);
    const unsub = subscribeToIncidentUpdates(() => load());
    return () => {
      mounted = false;
      clearInterval(timer);
      unsub();
    };
  }, []);

  const affectedVehicleIds = new Set<string>();
  liveIncidents.forEach((inc) => {
    inc.affected_vehicles_live?.forEach((av) => affectedVehicleIds.add(av.vehicle_id));
  });

  const routeByVehicle = new Map(liveRoutes.map((r) => [r.vehicle_id, r]));

  const liveMappedVehicles: VehicleData[] = liveBackendVehicles.map((v) => {
    const activeRoute = routeByVehicle.get(v.vehicle_id);
    const isRouteApproved =
      activeRoute?.approval_status === 'APPROVED' ||
      activeRoute?.destination?.approval_status === 'APPROVED';
    const isAffected = affectedVehicleIds.has(v.vehicle_id);
    const isCritical = v.status === 'CRITICAL' || isAffected;
    const isWarn = v.status === 'WARNING';
    const routeOrigin = activeRoute?.origin?.city || activeRoute?.origin?.name?.split(',')[0];
    const routeDest = activeRoute?.destination?.city || activeRoute?.destination?.name?.split(',')[0];
    return {
      id: v.vehicle_id,
      type: `${v.make} ${v.model} · ${v.vehicle_type}`,
      trailer: v.registration_number || v.vehicle_id,
      statusBadge: isAffected ? 'At Risk' : isCritical ? 'Delayed' : isWarn ? 'Delayed' : v.status,
      statusBg: isAffected || isCritical
        ? 'bg-red-50 text-[#F0484A] border-red-200'
        : isWarn
          ? 'bg-amber-50 text-amber-700 border-amber-200'
          : 'bg-[#E8F8CE] text-[#3B6506] border-[#C4F03A]',
      driverName: v.assigned_driver || `${v.make} ${v.model}`,
      driverDuty: v.status,
      avatar: '/avatar-marcus.png',
      image: getVehiclePhotoUrl(v.vehicle_id),
      speed: `${Math.round(v.current_speed ?? 0)} km/h`,
      speedDelta: isAffected ? 'Incident' : `${Math.round(v.heading ?? 0)}°`,
      speedDeltaColor: isAffected ? 'text-[#F0484A]' : 'text-neutral-500',
      reefer: v.vehicle_type,
      reeferStatus: 'Telemetry active',
      fuel: 'Live',
      fuelRange: 'Fuel Intel',
      hoursLeft: '--',
      breakDue: v.last_telemetry_timestamp
        ? new Date(v.last_telemetry_timestamp).toLocaleTimeString()
        : 'Pending',
      origin: routeOrigin && routeDest ? `${routeOrigin} → ${routeDest}` : (v.assigned_delivery || v.registration_number),
      eta: activeRoute?.scheduled_eta
        ? new Date(activeRoute.scheduled_eta).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        : v.last_telemetry_timestamp
        ? new Date(v.last_telemetry_timestamp).toLocaleTimeString()
        : '--',
      progressPct: isAffected ? '72%' : '100%',
      miles: activeRoute?.distance_meters
        ? `${(activeRoute.distance_meters / 1000).toFixed(1)} km`
        : v.latitude != null && v.longitude != null
          ? `${v.latitude.toFixed(3)}, ${v.longitude.toFixed(3)}`
          : 'No GPS',
      window: v.status,
      routeAgentTitle: isRouteApproved
        ? `Approved: ${activeRoute?.route_label || activeRoute?.destination?.route_label || 'Active Route'}`
        : isAffected
        ? 'Active Road Incident Nearby'
        : activeRoute
        ? `Active Route · ${activeRoute.source}`
        : 'Live Telemetry Active',
      routeAgentNote: isAffected
        ? 'Vehicle is inside an active road incident impact radius. Check Exceptions or Route Optimization.'
        : `Speed ${Math.round(v.current_speed ?? 0)} km/h · Heading ${Math.round(v.heading ?? 0)}°`,
      currentRoad:
        placeNames[v.vehicle_id] ||
        (v.latitude != null && v.longitude != null
          ? `${v.latitude.toFixed(4)}, ${v.longitude.toFixed(4)}`
          : 'Awaiting GPS'),
      statusPill: isAffected ? 'Incident' : v.status,
      statusPillBg: isAffected
        ? 'bg-red-50 text-[#F0484A]'
        : isWarn
          ? 'bg-amber-50 text-amber-700'
          : 'bg-[#E8F8CE] text-[#3B6506]',
    };
  });

  const current = selectedVehicle
    ? liveMappedVehicles.find((v) => v.id === selectedVehicle) || null
    : null;

  const approvalData: RouteApprovalData | null = current
    ? {
        shipmentId: current.origin,
        customerName: current.driverName,
        origin: current.origin,
        destination: current.window,
        currentHighway: current.currentRoad,
        currentEta: current.eta,
        currentDistance: current.miles,
        currentDelayMins: 0,
        currentStatusNote: current.statusBadge,
        proposedHighway: 'Alternative Route',
        proposedEta: current.eta,
        proposedDistance: current.miles,
        proposedStatusNote: 'Live',
        expectedImpact: 'Assessed via Route Intelligence',
        additionalDistance: '--',
        customerImpact: '--',
        driverName: current.driverName,
        driverDriveTimeRemaining: current.driverDuty,
        reasoning: current.routeAgentNote,
      }
    : null;

  const handleShareSuccess = (data: SharedTrackingData) => {
    const names = data.recipients.map((r) => r.name.split(' ')[0]).join(' and ') || 'recipient';
    setToastMessage(`Live tracking link shared with ${names} · Logged to Inbox`);
    setTimeout(() => setToastMessage(null), 4500);
  };

  // Filter list
  const vehicleList = liveMappedVehicles.filter((v) => {
    if (filterMode === 'moving' && v.speed === '0 km/h') return false;
    if (filterMode === 'alerts' && v.statusBadge !== 'Delayed' && v.statusBadge !== 'At Risk') return false;
    if (filterMode === 'at_risk' && v.statusBadge !== 'At Risk') return false;
    if (filterMode === 'stopped' && v.speed !== '0 km/h') return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        v.driverName.toLowerCase().includes(q) ||
        v.id.toLowerCase().includes(q) ||
        v.trailer.toLowerCase().includes(q) ||
        v.currentRoad.toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <main className="flex-1 min-w-0 flex flex-col px-3 sm:px-5 lg:px-6 py-3.5 sm:py-4 overflow-y-auto bg-white">
      <div className="w-full max-w-[1720px] mx-auto flex flex-col gap-3">
        
        {/* ================================================================
            HEADER: OPERATIONS / LIVE TRACKING
           ================================================================ */}
        <header className="flex flex-col md:flex-row items-start md:items-center justify-between gap-3 pb-1 border-b border-neutral-100/80">
          <div>
            <div className="text-[10px] font-mono tracking-wider uppercase text-neutral-400 font-semibold">
              OPERATIONS / LIVE TRACKING
            </div>
            <h1 className="text-2xl sm:text-[27px] font-medium tracking-tight text-[#111113] mt-0.5 leading-tight font-sans">
              Live tracking
            </h1>
          </div>

          {/* Header Controls */}
          <div className="flex items-center flex-wrap gap-2.5">
            {/* Search */}
            <div className="relative flex items-center bg-[#F3F4F6] rounded-full pl-3.5 pr-3 py-1.5 text-xs text-[#111113] w-48 sm:w-60">
              <Search className="w-3.5 h-3.5 text-neutral-400 mr-2 pointer-events-none shrink-0" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search shipments, drivers..."
                className="bg-transparent border-none outline-none text-xs text-[#111113] placeholder-neutral-400 w-full font-sans"
              />
              <span className="text-[9.5px] font-mono text-neutral-400 pointer-events-none select-none pl-1 shrink-0">
                ⌘K
              </span>
            </div>

            {/* View Switcher: Map | Split | List */}
            <div className="flex items-center bg-neutral-100 rounded-full p-0.5 text-xs font-medium">
              <button
                type="button"
                onClick={() => setViewMode('map')}
                className={`px-3 py-1 rounded-full transition-all cursor-pointer ${
                  viewMode === 'map'
                    ? 'bg-white text-[#111113] font-bold shadow-xs'
                    : 'text-neutral-500 hover:text-neutral-900'
                }`}
              >
                Map
              </button>
              <button
                type="button"
                onClick={() => setViewMode('split')}
                className={`px-3 py-1 rounded-full transition-all cursor-pointer ${
                  viewMode === 'split'
                    ? 'bg-white text-[#111113] font-bold shadow-xs'
                    : 'text-neutral-500 hover:text-neutral-900'
                }`}
              >
                Split
              </button>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={`px-3 py-1 rounded-full transition-all cursor-pointer ${
                  viewMode === 'list'
                    ? 'bg-white text-[#111113] font-bold shadow-xs'
                    : 'text-neutral-500 hover:text-neutral-900'
                }`}
              >
                List
              </button>
            </div>

            {/* Monitoring Pill */}
            <div className="flex items-center gap-1.5 bg-white border border-neutral-200/80 rounded-full px-3 py-1.5 shadow-xs text-xs select-none">
              <div className="w-4 h-4 rounded-full bg-[#0F1026] flex items-center justify-center text-[#6C3BFF]">
                <Sparkles className="w-2.5 h-2.5 fill-[#6C3BFF]" />
              </div>
              <span className="text-neutral-700 text-[11px] font-medium">Monitoring 1,284</span>
              <span className="text-neutral-300">|</span>
              <button
                type="button"
                onClick={() => onNavigate('agents')}
                className="text-[#6C3BFF] text-[11px] font-semibold hover:underline cursor-pointer"
              >
                3 approvals
              </button>
            </div>

            {/* Share ETA Link Action Button */}
            <button
              type="button"
              onClick={() => setIsShareModalOpen(true)}
              className="flex items-center gap-1.5 bg-white border border-neutral-200/90 hover:bg-neutral-50 text-neutral-800 text-xs font-semibold px-3.5 py-1.5 rounded-full shadow-xs transition-colors cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5 text-neutral-600" />
              <span>Share ETA link</span>
            </button>

            {/* Notifications */}
            <button
              type="button"
              className="relative w-8 h-8 rounded-full border border-neutral-200/80 bg-white flex items-center justify-center text-neutral-700 hover:bg-neutral-50 transition-colors cursor-pointer shadow-xs"
            >
              <Bell className="w-4 h-4" />
              <span className="absolute -top-1 -right-0.5 bg-[#F0484A] text-white text-[8px] font-bold rounded-full w-3.5 h-3.5 flex items-center justify-center shadow-xs">
                12
              </span>
            </button>

            {/* Help */}
            <button
              type="button"
              className="w-8 h-8 rounded-full border border-neutral-200/80 bg-white flex items-center justify-center text-neutral-700 hover:bg-neutral-50 transition-colors cursor-pointer shadow-xs"
            >
              <HelpCircle className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* ================================================================
            MAIN CONTENT AREA
           ================================================================ */}
        {viewMode === 'list' ? (
          /* -------------------------------------------------------------
              FULL-WIDTH LIST VIEW
             ------------------------------------------------------------- */
          <div className="bg-white border border-neutral-200/90 rounded-2xl p-4 shadow-xs overflow-x-auto">
            <div className="flex items-center justify-between pb-3 border-b border-neutral-100">
              <div>
                <h2 className="text-base font-bold text-[#111113]">Fleet Vehicles on the Road</h2>
                <p className="text-xs text-neutral-400">
                  {liveBackendVehicles.length || 80} active vehicles in transit · Live Fleet Corridor
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsShareModalOpen(true)}
                  className="px-3 py-1.5 rounded-full bg-[#6C3BFF] text-white text-xs font-semibold hover:bg-[#5828E8] transition-colors cursor-pointer flex items-center gap-1.5"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>Share tracking</span>
                </button>
              </div>
            </div>

            <table className="w-full text-left text-xs mt-3">
              <thead>
                <tr className="border-b border-neutral-100 text-neutral-400 text-[10px] font-mono uppercase tracking-wider">
                  <th className="pb-2 font-semibold">Vehicle & Driver</th>
                  <th className="pb-2 font-semibold">Route & Trailer</th>
                  <th className="pb-2 font-semibold">Status</th>
                  <th className="pb-2 font-semibold">Speed & Telemetry</th>
                  <th className="pb-2 font-semibold">Progress</th>
                  <th className="pb-2 font-semibold">Location</th>
                  <th className="pb-2 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {vehicleList.map((v) => (
                  <tr
                    key={v.id}
                    onClick={() => {
                      setSelectedVehicle(v.id);
                      setViewMode('map');
                      setShowDetailPanel(true);
                    }}
                    className={`hover:bg-neutral-50/80 transition-colors cursor-pointer ${
                      selectedVehicle === v.id ? 'bg-[#F5F2FF]/40' : ''
                    }`}
                  >
                    <td className="py-3">
                      <div className="flex items-center gap-2.5">
                        <img src={v.avatar} alt={v.driverName} className="w-7 h-7 rounded-full object-cover" />
                        <div>
                          <div className="font-bold text-[#111113]">{v.driverName}</div>
                          <div className="text-[10px] text-neutral-400">{v.id}</div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 text-neutral-600 max-w-[240px] truncate">{v.trailer}</td>
                    <td className="py-3">
                      <span className={`inline-flex items-center gap-1 text-[10.5px] font-semibold px-2.5 py-0.5 rounded-full ${v.statusPillBg}`}>
                        <span>{v.statusPill}</span>
                      </span>
                    </td>
                    <td className="py-3">
                      <div className="font-bold text-[#111113]">{v.speed}</div>
                      <div className={`text-[10px] font-medium ${v.speedDeltaColor}`}>{v.speedDelta}</div>
                    </td>
                    <td className="py-3">
                      <div className="w-28 bg-neutral-100 h-1.5 rounded-full overflow-hidden">
                        <div className="bg-[#6C3BFF] h-full rounded-full" style={{ width: v.progressPct }} />
                      </div>
                      <div className="text-[10px] text-neutral-400 mt-0.5">{v.progressPct} · {v.miles}</div>
                    </td>
                    <td className="py-3 text-neutral-600">📍 {v.currentRoad}</td>
                    <td className="py-3 text-right">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedVehicle(v.id);
                          setViewMode('map');
                          setShowDetailPanel(true);
                        }}
                        className="px-3 py-1 bg-white border border-neutral-200 hover:border-neutral-300 rounded-lg text-neutral-700 text-xs font-semibold shadow-2xs"
                      >
                        Track
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          /* -------------------------------------------------------------
              MAP / SPLIT 3-COLUMN DESK (Matching Reference 2)
             ------------------------------------------------------------- */
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-start">
            
            {/* -----------------------------------------------------------
                LEFT COLUMN: ON THE ROAD VEHICLES LIST
               ----------------------------------------------------------- */}
            <div className={`${showDetailPanel ? 'lg:col-span-3' : 'lg:col-span-4'} flex flex-col gap-2.5`}>
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-bold text-[#111113]">On the road</h2>
                  <p className="text-[10px] text-neutral-400">
                    {liveBackendVehicles.length || 80} vehicles · live
                  </p>
                </div>
                <button
                  type="button"
                  className="w-7 h-7 rounded-full hover:bg-neutral-100 flex items-center justify-center text-neutral-400 hover:text-neutral-700 transition-colors cursor-pointer"
                  title="Refresh fleet telemetry"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Filter Pills */}
              <div className="flex items-center gap-1.5 text-[10.5px] font-medium overflow-x-auto pb-0.5">
                <button
                  type="button"
                  onClick={() => setFilterMode('all')}
                  className={`px-3 py-1 rounded-full transition-all cursor-pointer whitespace-nowrap ${
                    filterMode === 'all'
                      ? 'bg-[#111113] text-white font-bold'
                      : 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200'
                  }`}
                >
                  ✓ All {liveBackendVehicles.length || 80}
                </button>
                <button
                  type="button"
                  onClick={() => setFilterMode('moving')}
                  className={`px-3 py-1 rounded-full transition-all cursor-pointer whitespace-nowrap ${
                    filterMode === 'moving'
                      ? 'bg-[#111113] text-white font-bold'
                      : 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200'
                  }`}
                >
                  Moving {liveBackendVehicles.filter((v) => v.status === 'MOVING').length || 0}
                </button>
                <button
                  type="button"
                  onClick={() => setFilterMode('alerts')}
                  className={`px-3 py-1 rounded-full transition-all cursor-pointer whitespace-nowrap ${
                    filterMode === 'alerts'
                      ? 'bg-[#111113] text-white font-bold'
                      : 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200'
                  }`}
                >
                  Alerts 7
                </button>
              </div>

              {/* Vehicle Cards Stack */}
              <div className="space-y-2 max-h-[720px] overflow-y-auto pr-1">
                {vehicleList.map((v) => {
                  const isSelected = selectedVehicle === v.id;
                  return (
                    <div
                      key={v.id}
                      onClick={() => {
                        setSelectedVehicle(v.id);
                        setShowDetailPanel(true);
                      }}
                      className={`p-3 rounded-2xl border transition-all cursor-pointer select-none ${
                        isSelected
                          ? 'bg-white border-2 border-[#6C3BFF] shadow-xs'
                          : 'bg-white border-neutral-200/80 hover:border-neutral-300'
                      }`}
                    >
                      {/* Driver & Speed Row */}
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <img
                            src={v.avatar}
                            alt={v.driverName}
                            className="w-6.5 h-6.5 rounded-full object-cover border border-neutral-200 shrink-0"
                          />
                          <div>
                            <div className="text-xs font-bold text-[#111113] leading-tight">{v.driverName}</div>
                            <div className="text-[9.5px] text-neutral-400 mt-0.5">{v.id} · {v.id === 'V-204' ? 'SF-48291' : v.id === 'V-118' ? 'SF-49281' : 'SF-49120'}</div>
                          </div>
                        </div>

                        <div className="text-right">
                          <div className="text-xs font-bold text-[#111113] leading-tight">{v.speed}</div>
                          <div className={`text-[9px] font-medium mt-0.5 ${v.speedDeltaColor}`}>{v.speedDelta}</div>
                        </div>
                      </div>

                      {/* Status & Road Location Row */}
                      <div className="mt-2.5 flex items-center justify-between text-[10px]">
                        <span className={`inline-flex items-center gap-1 font-semibold px-2 py-0.5 rounded-full ${v.statusPillBg}`}>
                          <span>{v.statusPill}</span>
                        </span>
                        <span className="text-neutral-500 font-medium">📍 {v.currentRoad}</span>
                      </div>

                      {/* Progress Bar */}
                      <div className="mt-2 w-full bg-neutral-100 h-1.5 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${v.statusBadge === 'Delayed' ? 'bg-[#F0484A]' : 'bg-[#6C3BFF]'}`}
                          style={{ width: v.progressPct }}
                        />
                      </div>
                      <div className="text-[9px] text-neutral-400 text-right mt-0.5 font-medium">{v.progressPct}</div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* -----------------------------------------------------------
                CENTER COLUMN: INTERACTIVE LEAFLET MAP & DETOUR OVERLAY
               ----------------------------------------------------------- */}
            <div className={`${showDetailPanel ? 'lg:col-span-6' : 'lg:col-span-8'} flex flex-col gap-2 relative`}>
              
              {/* Map Container */}
              <div className="bg-white border border-neutral-200/80 rounded-[22px] overflow-hidden shadow-xs relative h-[720px]">
                <LiveFleetMap
                  variant="tracking"
                  selectedVehicleId={selectedVehicle}
                  onSelectVehicle={(id) => {
                    setSelectedVehicle(id);
                    setShowDetailPanel(true);
                  }}
                  showDetour={true}
                />

                {/* Map Bottom Legend Overlay (Matching Reference 2) */}
                <div className="absolute bottom-3 left-4 z-[400] bg-white/95 backdrop-blur-xs border border-neutral-200/80 rounded-full px-3.5 py-1.5 shadow-md flex items-center gap-3 text-[10px] font-medium text-neutral-700 select-none">
                  <div className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-[#111113]" />
                    <span>On time</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-[#F59E0B]" />
                    <span>At risk</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-[#F0484A]" />
                    <span>Delayed</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[#6C3BFF] font-bold tracking-widest text-[9px]">•••</span>
                    <span>AI proposed</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="w-3.5 h-[2px] bg-[#F0484A] rounded-full inline-block" />
                    <span>Congestion</span>
                  </div>
                </div>
              </div>
            </div>

            {/* -----------------------------------------------------------
                RIGHT COLUMN: VEHICLE DETAIL CARD (col-span-3)
               ----------------------------------------------------------- */}
            {showDetailPanel && (
              current ? (
                <div className="lg:col-span-3 bg-white border border-neutral-200/90 rounded-[24px] p-4 sm:p-4.5 shadow-xs flex flex-col justify-between">
                  <div>
                    {/* Panel Header */}
                    <div className="flex items-start justify-between pb-2 border-b border-neutral-100">
                      <div>
                        <div className="inline-flex items-center gap-1.5 text-[9.5px] font-mono text-emerald-600 font-bold uppercase">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                          <span>LIVE · {current.origin} · TELEMETRY ACTIVE</span>
                        </div>
                        <h3 className="text-sm font-bold text-[#111113] mt-0.5">
                          {current.id} · {current.type}
                        </h3>
                        <p className="text-[10px] text-neutral-400 mt-0.5">
                          {current.trailer}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowDetailPanel(false)}
                        className="text-neutral-400 hover:text-neutral-600 p-1 cursor-pointer"
                        title="Collapse detail panel"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    {/* Truck 3D Presentation Container with In Transit Badge */}
                    <div className="my-2.5 bg-[#F5F5F3] border border-neutral-200/60 rounded-2xl p-3 relative flex items-center justify-center overflow-hidden">
                      <span className="absolute top-2.5 left-2.5 inline-flex items-center gap-1 bg-white/95 border border-neutral-200/80 rounded-full px-2 py-0.5 text-[9.5px] font-bold text-[#111113] shadow-2xs">
                        <span>🚚</span>
                        <span>In Transit</span>
                      </span>

                      <img
                        src={current.image}
                        alt={current.id}
                        className="max-h-[120px] w-auto object-contain select-none drop-shadow-xs"
                      />
                    </div>

                    {/* Driver Bar */}
                    <div className="flex items-center justify-between p-2.5 rounded-2xl bg-neutral-50/80 border border-neutral-200/70">
                      <div className="flex items-center gap-2">
                        <img
                          src={current.avatar}
                          alt={current.driverName}
                          className="w-7 h-7 rounded-full object-cover border border-neutral-200 shadow-2xs"
                        />
                        <div>
                          <div className="text-xs font-bold text-[#111113]">{current.driverName}</div>
                          <div className="text-[9.5px] text-neutral-400">{current.driverDuty}</div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onNavigate('messages')}
                          className="w-7 h-7 rounded-full bg-white border border-neutral-200 flex items-center justify-center text-neutral-600 hover:text-neutral-900 shadow-2xs transition-colors cursor-pointer"
                          title="Send message in Inbox"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          className="w-7 h-7 rounded-full bg-white border border-neutral-200 flex items-center justify-center text-neutral-600 hover:text-neutral-900 shadow-2xs transition-colors cursor-pointer"
                          title="Call driver"
                        >
                          <Phone className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* 4 Telemetry Metrics Grid */}
                    <div className="grid grid-cols-2 gap-2 mt-2.5 text-xs">
                      <div className="p-2.5 rounded-xl bg-neutral-50 border border-neutral-200/60">
                        <div className="text-[8.5px] font-mono uppercase text-neutral-400 font-semibold">SPEED</div>
                        <div className="text-xs font-bold text-[#111113] mt-0.5">{current.speed}</div>
                        <div className={`text-[8.5px] font-medium ${current.speedDeltaColor}`}>{current.speedDelta}</div>
                      </div>

                      <div className="p-2.5 rounded-xl bg-neutral-50 border border-neutral-200/60">
                        <div className="text-[8.5px] font-mono uppercase text-neutral-400 font-semibold">REEFER</div>
                        <div className="text-xs font-bold text-[#111113] mt-0.5">{current.reefer}</div>
                        <div className="text-[8.5px] text-emerald-600 font-medium">{current.reeferStatus}</div>
                      </div>

                      <div className="p-2.5 rounded-xl bg-neutral-50 border border-neutral-200/60">
                        <div className="text-[8.5px] font-mono uppercase text-neutral-400 font-semibold">FUEL</div>
                        <div className="text-xs font-bold text-[#111113] mt-0.5">{current.fuel}</div>
                        <div className="text-[8.5px] text-neutral-400 font-medium">{current.fuelRange}</div>
                      </div>

                      <div className="p-2.5 rounded-xl bg-neutral-50 border border-neutral-200/60">
                        <div className="text-[8.5px] font-mono uppercase text-neutral-400 font-semibold">HOURS LEFT</div>
                        <div className="text-xs font-bold text-[#111113] mt-0.5">{current.hoursLeft}</div>
                        <div className="text-[8.5px] text-neutral-400 font-medium">{current.breakDue}</div>
                      </div>
                    </div>

                    {/* Route Progress */}
                    <div className="mt-3 pt-2.5 border-t border-neutral-100 text-xs">
                      <div className="flex items-center justify-between text-[10.5px]">
                        <span className="text-neutral-500 font-medium">{current.origin}</span>
                        <span className="font-bold text-[#6C3BFF]">{current.eta}</span>
                      </div>
                      <div className="w-full bg-neutral-100 h-1.5 rounded-full overflow-hidden mt-1.5">
                        <div className="bg-[#6C3BFF] h-full rounded-full" style={{ width: current.progressPct }} />
                      </div>
                      <div className="flex items-center justify-between text-[9px] text-neutral-400 mt-1 font-medium">
                        <span>{current.miles}</span>
                        <span>{current.window}</span>
                      </div>
                    </div>
                  </div>

                  {/* Integrated Route Agent Card */}
                  <div className="mt-3 p-3.5 rounded-2xl bg-[#F5F0FF] border border-[#E9D5FF]/70">
                    <div className="flex items-center justify-between">
                      <div className="inline-flex items-center gap-1.5 text-[9.5px] font-mono text-[#6C3BFF] font-bold">
                        <div className="w-3.5 h-3.5 rounded-full bg-[#111113] flex items-center justify-center text-[#6C3BFF]">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#6C3BFF] animate-pulse" />
                        </div>
                        <span>ROUTE AGENT · 92% CONFIDENCE</span>
                      </div>
                    </div>

                    <h4 className="text-xs font-bold text-[#111113] mt-1.5">
                      {current.routeAgentTitle}
                    </h4>
                    <p className="text-[10.5px] text-neutral-600 mt-1 leading-snug">
                      {current.routeAgentNote}
                    </p>

                    <div className="mt-2.5 flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => setIsApprovalModalOpen(true)}
                        className="inline-flex items-center gap-1 bg-white border border-[#E9D5FF] hover:bg-neutral-50 text-[#111113] text-xs font-semibold px-3 py-1 rounded-full shadow-2xs transition-colors cursor-pointer"
                      >
                        <Eye className="w-3 h-3 text-neutral-500" />
                        <span>View route</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsShareModalOpen(true)}
                        className="text-[10.5px] text-[#6C3BFF] font-semibold hover:underline cursor-pointer"
                      >
                        Share with customer
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="lg:col-span-3 bg-white border border-neutral-200/90 rounded-[24px] p-6 shadow-xs flex flex-col items-center justify-center text-center min-h-[380px]">
                  <div className="w-12 h-12 rounded-full bg-[#F5F0FF] text-[#6C3BFF] flex items-center justify-center mb-3">
                    <Truck className="w-6 h-6" />
                  </div>
                  <h3 className="text-sm font-bold text-[#111113]">Select a Vehicle</h3>
                  <p className="text-xs text-neutral-400 mt-1.5 max-w-[210px] leading-relaxed">
                    Click any vehicle from the fleet list on the left to track its live GPS journey and nearby incidents.
                  </p>
                </div>
              )
            )}

          </div>
        )}

      </div>

      {/* ================================================================
          MODALS & TOASTS
         ================================================================ */}
      {/* 1. Share Live Tracking Modal */}
      <ShareLiveTrackingModal
        isOpen={isShareModalOpen}
        onClose={() => setIsShareModalOpen(false)}
        shipmentId="SF-48291"
        customerName="Acme Retail"
        initialTrackingUrl="track.westbayfreight.com/s/48291-k7q"
        hasReeferTelemetry={true}
        onSendSuccess={handleShareSuccess}
      />

      {/* 2. Route Approval Modal */}
      {approvalData && (
        <RouteApprovalModal
          isOpen={isApprovalModalOpen}
          onClose={() => setIsApprovalModalOpen(false)}
          data={approvalData}
          onApprove={async () => {
            setToastMessage('✓ Route change approved and dispatched');
            setTimeout(() => setToastMessage(null), 4000);
            setIsApprovalModalOpen(false);
          }}
          onReject={() => setIsApprovalModalOpen(false)}
        />
      )}

      {/* 3. Toast Notification */}
      <AnimatePresence>
        {toastMessage && (
          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.96 }}
            className="fixed bottom-6 right-6 z-50 bg-[#111113] text-white px-4 py-2.5 rounded-2xl shadow-xl flex items-center gap-2.5 text-xs font-medium border border-white/10"
          >
            <div className="w-5 h-5 rounded-full bg-[#10B981] text-white flex items-center justify-center shrink-0">
              <Check className="w-3 h-3 stroke-[3]" />
            </div>
            <span>{toastMessage}</span>
            <button
              onClick={() => onNavigate('messages')}
              className="text-[#A78BFA] hover:text-white font-bold ml-2 underline cursor-pointer"
            >
              View in Inbox
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  );
};
