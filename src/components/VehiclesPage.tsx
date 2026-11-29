import React, { useState, useEffect, useMemo } from 'react';
import {
  Search,
  Bell,
  HelpCircle,
  Wrench,
  Plus,
  Check,
  ChevronRight,
  MapPin,
} from 'lucide-react';
import { VehicleDetailsPage } from './vehicles/VehicleDetailsPage';
import {
  fleetforgeApi,
  getCachedApiResponse,
  LiveAction,
  LiveVehicle,
  subscribeToIncidentUpdates,
} from '../services/fleetforgeApi';
import { getVehiclePhotoUrl } from '../utils/vehicleImages';

interface VehiclesPageProps {
  onNavigate?: (tab: string) => void;
}

interface AgentRecommendation {
  id: string;
  actionId?: string;
  title: string;
  desc: string;
  badge: string;
  vehicleId: string;
}

export const VehiclesPage: React.FC<VehiclesPageProps> = ({ onNavigate }) => {
  const [activeFilter, setActiveFilter] = useState<'all' | 'moving' | 'stopped' | 'warning' | 'critical'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortMode, setSortMode] = useState<'attention' | 'id'>('attention');
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');
  const [dismissedRecIds, setDismissedRecIds] = useState<string[]>([]);
  const [activeVehicleId, setActiveVehicleId] = useState<string | null>(() => {
    if (typeof window !== 'undefined' && window.location.hash.startsWith('#vehicles/')) {
      return window.location.hash.replace('#vehicles/', '') || null;
    }
    return null;
  });

  useEffect(() => {
    const handleHash = () => {
      const hash = window.location.hash;
      if (hash.startsWith('#vehicles/')) {
        const vid = hash.replace('#vehicles/', '');
        if (vid) setActiveVehicleId(vid);
      } else if (hash === '#vehicles') {
        setActiveVehicleId(null);
      }
    };
    handleHash();
    window.addEventListener('hashchange', handleHash);
    return () => window.removeEventListener('hashchange', handleHash);
  }, []);

  const handleSelectVehicle = (vehicleId: string) => {
    setActiveVehicleId(vehicleId);
    window.location.hash = `#vehicles/${vehicleId}`;
  };

  const initialVehiclesCache = getCachedApiResponse<{ items: LiveVehicle[]; total: number }>('/api/v1/fleet?limit=100');
  const [liveBackendVehicles, setLiveBackendVehicles] = useState<LiveVehicle[]>(
    () => initialVehiclesCache?.items ?? []
  );
  const [liveActions, setLiveActions] = useState<LiveAction[]>(
    () => getCachedApiResponse<{ items: LiveAction[] }>('/api/v1/actions?limit=50')?.items ?? []
  );
  const [fleetTotal, setFleetTotal] = useState<number>(
    () => initialVehiclesCache?.total ?? initialVehiclesCache?.items?.length ?? 0
  );
  const [fuelSummary, setFuelSummary] = useState<Record<string, any> | null>(
    () => getCachedApiResponse<Record<string, any>>('/api/v1/fuel/fleet-summary')
  );
  const [tyreSummary, setTyreSummary] = useState<Record<string, any> | null>(
    () => getCachedApiResponse<Record<string, any>>('/api/v1/tyres/fleet-summary')
  );
  const [activeIncidentsCount, setActiveIncidentsCount] = useState<number>(
    () => getCachedApiResponse<{ active_incidents?: number }>('/api/v1/incidents/overview')?.active_incidents ?? 0
  );
  const [loading, setLoading] = useState<boolean>(
    () => (initialVehiclesCache?.items?.length ?? 0) === 0
  );
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    const loadVehicles = () => {
      // Fetch vehicles independently so the 80-vehicle list renders immediately
      // without waiting on slow fuel/tyre summary aggregations.
      fleetforgeApi.getFleetVehicles(100).then((vehRes) => {
        if (!mounted) return;
        if (vehRes?.items) {
          setLiveBackendVehicles(vehRes.items);
          setFleetTotal(vehRes.total ?? vehRes.items.length);
          setError(null);
          setLastUpdated(new Date().toLocaleTimeString());
        } else if (liveBackendVehicles.length === 0) {
          setError('Unable to load fleet vehicles from backend.');
        }
        setLoading(false);
      });

      fleetforgeApi.getIncidentsOverview().then((incOv) => {
        if (mounted && incOv) setActiveIncidentsCount(incOv.active_incidents ?? 0);
      });
      fleetforgeApi.getActions(50).then((actRes) => {
        if (mounted && actRes?.items) setLiveActions(actRes.items);
      });
      fleetforgeApi.getFuelFleetSummary().then((fuelRes) => {
        if (mounted && fuelRes) setFuelSummary(fuelRes);
      });
      fleetforgeApi.getTyresFleetSummary().then((tyreRes) => {
        if (mounted && tyreRes) setTyreSummary(tyreRes);
      });
    };
    loadVehicles();
    const timer = setInterval(loadVehicles, 15000);
    const unsub = subscribeToIncidentUpdates(() => loadVehicles());
    return () => {
      mounted = false;
      clearInterval(timer);
      unsub();
    };
  }, []);

  const vehicles = useMemo(() => {
    return liveBackendVehicles.map((v) => {
      const isCrit = v.status === 'CRITICAL';
      const isWarn = v.status === 'WARNING' || isCrit;
      const isMoving = v.status === 'MOVING';
      const attentionScore = isCrit ? 3 : v.status === 'WARNING' ? 2 : isMoving ? 1 : 0;

      return {
        id: v.vehicle_id,
        name: `${v.make} ${v.model} · ${v.vehicle_type}`,
        status: v.status,
        statusType: isWarn ? 'warning' : isMoving ? 'healthy' : 'neutral',
        health: isCrit ? '64%' : v.status === 'WARNING' ? '78%' : '98%',
        speed: `${Math.round(v.current_speed)} km/h`,
        registration: v.registration_number || '--',
        service: v.last_telemetry_timestamp
          ? new Date(v.last_telemetry_timestamp).toLocaleTimeString()
          : 'Pending',
        serviceAlert: isCrit,
        serviceWarning: v.status === 'WARNING',
        location:
          v.latitude != null && v.longitude != null
            ? `${v.latitude.toFixed(4)}, ${v.longitude.toFixed(4)} · ${Math.round(v.heading)}°`
            : 'Awaiting GPS',
        driver: v.assigned_driver ? { name: v.assigned_driver, avatar: '/avatar-marcus.png' } : null,
        rawStatus: v.status,
        attentionScore,
      };
    });
  }, [liveBackendVehicles]);

  const movingCount = liveBackendVehicles.filter((v) => v.status === 'MOVING').length;
  const stoppedCount = liveBackendVehicles.filter((v) => v.status === 'STOPPED' || v.status === 'IDLE').length;
  const warningCount = liveBackendVehicles.filter((v) => v.status === 'WARNING').length;
  const criticalCount = liveBackendVehicles.filter((v) => v.status === 'CRITICAL').length;

  const filteredVehicles = useMemo(() => {
    const filtered = vehicles.filter((v) => {
      if (activeFilter === 'moving' && v.rawStatus !== 'MOVING') return false;
      if (activeFilter === 'stopped' && v.rawStatus !== 'STOPPED' && v.rawStatus !== 'IDLE') return false;
      if (activeFilter === 'warning' && v.rawStatus !== 'WARNING') return false;
      if (activeFilter === 'critical' && v.rawStatus !== 'CRITICAL') return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          v.id.toLowerCase().includes(q) ||
          v.name.toLowerCase().includes(q) ||
          v.registration.toLowerCase().includes(q) ||
          v.status.toLowerCase().includes(q)
        );
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (sortMode === 'attention') {
        if (b.attentionScore !== a.attentionScore) return b.attentionScore - a.attentionScore;
      }
      return a.id.localeCompare(b.id);
    });
  }, [vehicles, activeFilter, searchQuery, sortMode]);

  // Build live Fleet Agent recommendations from backend actions or flagged vehicles
  const recommendations: AgentRecommendation[] = useMemo(() => {
    const fromActions: AgentRecommendation[] = liveActions
      .filter((a) => a.status === 'PENDING_APPROVAL' || a.status === 'PROPOSED')
      .slice(0, 6)
      .map((a, idx) => ({
        id: String(idx + 1).padStart(2, '0'),
        actionId: a.id,
        title: `${a.vehicle_id}: ${a.action_type.replace(/_/g, ' ').toLowerCase()}`,
        desc: a.reason || `Policy ${a.policy_applied} triggered for ${a.vehicle_id}.`,
        badge: a.policy_applied ? a.policy_applied.replace('POLICY_', '').replace(/_/g, ' ') : a.status,
        vehicleId: a.vehicle_id,
      }));

    if (fromActions.length > 0) {
      return fromActions.filter((r) => !dismissedRecIds.includes(r.id));
    }

    const flaggedVehicles = liveBackendVehicles
      .filter((v) => v.status === 'CRITICAL' || v.status === 'WARNING')
      .slice(0, 6)
      .map((v, idx) => ({
        id: String(idx + 1).padStart(2, '0'),
        title: `${v.vehicle_id} · ${v.status} telemetry alert`,
        desc: `${v.make} ${v.model} (${v.registration_number || 'Unregistered'}) at ${Math.round(v.current_speed)} km/h.`,
        badge: v.status === 'CRITICAL' ? 'Immediate check' : 'Attention needed',
        vehicleId: v.vehicle_id,
      }));

    return flaggedVehicles.filter((r) => !dismissedRecIds.includes(r.id));
  }, [liveActions, liveBackendVehicles, dismissedRecIds]);

  const verifiedActionsCount = liveActions.filter(
    (a) => a.status === 'VERIFIED' || a.status === 'APPROVED' || a.status === 'DISPATCHED'
  ).length;

  const handleAction = async (rec: AgentRecommendation, action: 'approve' | 'dismiss') => {
    setDismissedRecIds((prev) => [...prev, rec.id]);
    if (rec.actionId) {
      try {
        if (action === 'approve') {
          await fleetforgeApi.approveAction(rec.actionId, 'Sarah (Dispatcher)');
        } else {
          await fleetforgeApi.rejectAction(rec.actionId, 'Sarah (Dispatcher)', 'Dismissed from Vehicles');
        }
      } catch {
        // Keep optimistic UI dismissal
      }
    }
  };

  if (activeVehicleId) {
    return (
      <VehicleDetailsPage
        vehicleId={activeVehicleId}
        onBack={() => {
          setActiveVehicleId(null);
          window.location.hash = '#vehicles';
        }}
        onNavigate={onNavigate}
      />
    );
  }

  return (
    <div className="flex-1 min-w-0 flex flex-col bg-[#F8F9FA] text-[#111113] font-sans lg:h-[calc(100vh-22px)] lg:max-h-[calc(100vh-22px)] overflow-y-auto lg:overflow-hidden">
      {/* Compact Top Header */}
      <header className="shrink-0 h-[56px] px-5 bg-white border-b border-[#ECECED] flex items-center justify-between gap-3">
        <div>
          <div className="text-[9.5px] font-mono uppercase tracking-wider text-[#71717A] font-semibold">
            FLEET / VEHICLES
          </div>
          <h1 className="text-[20px] font-bold text-[#111113] tracking-tight leading-tight">
            Vehicles
          </h1>
        </div>

        <div className="flex items-center gap-2">
          {/* Search bar */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#8E8E93] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search vehicle ID, plate, make..."
              className="w-[220px] xl:w-[250px] h-8 pl-8 pr-8 bg-[#F4F4F5] rounded-full text-[12px] text-[#111113] placeholder-[#8E8E93] focus:outline-none focus:ring-1 focus:ring-[#6C3BFF]/30 border-none transition-all"
            />
            <kbd className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[9.5px] font-mono text-[#8E8E93] bg-white px-1.5 py-0.5 rounded border border-[#E4E4E7]">
              ⌘K
            </kbd>
          </div>

          {/* View toggle (Cards / Table) */}
          <div className="flex items-center bg-[#F4F4F5] p-0.5 rounded-full">
            <button
              onClick={() => setViewMode('cards')}
              className={`px-2.5 py-1 text-[11px] font-medium rounded-full transition-all cursor-pointer ${
                viewMode === 'cards' ? 'bg-white shadow-xs text-[#111113] font-semibold' : 'text-[#71717A] hover:text-[#111113]'
              }`}
            >
              Cards
            </button>
            <button
              onClick={() => setViewMode('table')}
              className={`px-2.5 py-1 text-[11px] font-medium rounded-full transition-all cursor-pointer ${
                viewMode === 'table' ? 'bg-white shadow-xs text-[#111113] font-semibold' : 'text-[#71717A] hover:text-[#111113]'
              }`}
            >
              Table
            </button>
          </div>

          {/* Service schedule button */}
          <button
            onClick={() => {
              if (filteredVehicles[0]) handleSelectVehicle(filteredVehicles[0].id);
            }}
            className="h-8 px-3 bg-white border border-[#E4E4E7] hover:bg-[#F4F4F5] text-[#111113] rounded-full text-[11.5px] font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Wrench className="w-3.5 h-3.5 text-[#71717A]" />
            <span>Service schedule</span>
          </button>

          {/* Add vehicle button */}
          <button className="h-8 px-3.5 bg-[#6C3BFF] hover:bg-[#582CD6] text-white rounded-full text-[11.5px] font-semibold flex items-center gap-1 shadow-xs transition-colors cursor-pointer">
            <Plus className="w-3.5 h-3.5" />
            <span>Add vehicle</span>
          </button>

          {/* Bell with badge */}
          <div className="relative">
            <button
              onClick={() => onNavigate?.('exceptions')}
              className="w-8 h-8 rounded-full bg-white border border-[#E4E4E7] flex items-center justify-center hover:bg-[#F4F4F5] transition-colors cursor-pointer"
              title="Active Incidents"
            >
              <Bell className="w-3.5 h-3.5 text-[#111113]" />
            </button>
            <span className="absolute -top-1 -right-1 bg-[#F0484A] text-white text-[9px] font-mono font-bold rounded-full w-4 h-4 flex items-center justify-center border-2 border-white">
              {activeIncidentsCount}
            </span>
          </div>

          {/* Help icon */}
          <button className="w-8 h-8 rounded-full bg-white border border-[#E4E4E7] flex items-center justify-center text-[#71717A] hover:bg-[#F4F4F5] transition-colors cursor-pointer">
            <HelpCircle className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      {/* Main Content Area (Constrained height, tight vertical rhythm) */}
      <div className="px-5 py-3 flex-1 min-h-0 flex flex-col gap-2.5 overflow-hidden">
        {/* Compact 6-Card KPI Strip */}
        <div className="shrink-0 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          <div className="bg-white rounded-xl px-3 py-2 border border-[#ECECED] shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
            <div className="text-[9px] font-mono uppercase tracking-wider text-[#71717A] font-semibold">
              TOTAL VEHICLES
            </div>
            <div className="flex items-baseline gap-1.5 mt-0.5">
              <span className="text-xl font-bold text-[#111113] leading-none">{fleetTotal}</span>
              <span className="text-[9.5px] font-mono font-semibold px-1.5 py-0.5 rounded bg-[#E8F8CE] text-[#3B6506]">
                LIVE
              </span>
            </div>
            <div className="text-[10px] text-[#71717A] mt-0.5 truncate">
              {lastUpdated ? `Updated ${lastUpdated}` : 'Syncing...'}
            </div>
          </div>

          <div className="bg-white rounded-xl px-3 py-2 border border-[#ECECED] shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
            <div className="text-[9px] font-mono uppercase tracking-wider text-[#71717A] font-semibold">
              MOVING
            </div>
            <div className="flex items-baseline gap-1.5 mt-0.5">
              <span className="text-xl font-bold text-[#111113] leading-none">{movingCount}</span>
              <span className="text-[9.5px] font-mono font-semibold px-1.5 py-0.5 rounded bg-[#E8F8CE] text-[#3B6506]">
                {fleetTotal ? `${Math.round((movingCount / fleetTotal) * 100)}%` : '0%'}
              </span>
            </div>
            <div className="text-[10px] text-[#71717A] mt-0.5 truncate">active telemetry</div>
          </div>

          <div className="bg-white rounded-xl px-3 py-2 border border-[#ECECED] shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
            <div className="text-[9px] font-mono uppercase tracking-wider text-[#71717A] font-semibold">
              STOPPED / IDLE
            </div>
            <div className="flex items-baseline gap-1.5 mt-0.5">
              <span className="text-xl font-bold text-[#111113] leading-none">{stoppedCount}</span>
              <span className="text-[9.5px] font-mono font-semibold px-1.5 py-0.5 rounded bg-[#F4F4F5] text-[#52525B]">
                {warningCount + criticalCount} alerts
              </span>
            </div>
            <div className="text-[10px] text-[#71717A] mt-0.5 truncate">stationary fleet</div>
          </div>

          <div className="bg-white rounded-xl px-3 py-2 border border-[#ECECED] shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
            <div className="text-[9px] font-mono uppercase tracking-wider text-[#71717A] font-semibold">
              FUEL AVERAGE
            </div>
            <div className="flex items-baseline gap-1 mt-0.5">
              <span className="text-xl font-bold text-[#111113] leading-none">
                {fuelSummary?.fleet_average_consumption_l_per_100km ?? '--'}
              </span>
              <span className="text-[11px] text-[#71717A]">L/100</span>
            </div>
            <div className="text-[10px] text-[#71717A] mt-0.5 truncate">
              {fuelSummary?.active_theft_alerts_count ?? 0} theft alerts
            </div>
          </div>

          <div className="bg-white rounded-xl px-3 py-2 border border-[#ECECED] shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
            <div className="text-[9px] font-mono uppercase tracking-wider text-[#71717A] font-semibold">
              TYRE COMPLIANCE
            </div>
            <div className="flex items-baseline gap-1.5 mt-0.5">
              <span className="text-xl font-bold text-[#111113] leading-none">
                {tyreSummary?.compliant_tyres_percentage ?? '--'}%
              </span>
            </div>
            <div className="text-[10px] text-[#71717A] mt-0.5 truncate">
              {tyreSummary?.active_puncture_alerts_count ?? 0} puncture alerts
            </div>
          </div>

          <div className="bg-white rounded-xl px-3 py-2 border border-[#ECECED] shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
            <div className="text-[9px] font-mono uppercase tracking-wider text-[#71717A] font-semibold">
              ACTIVE INCIDENTS
            </div>
            <div className="flex items-baseline gap-1.5 mt-0.5">
              <span className="text-xl font-bold text-[#111113] leading-none">{activeIncidentsCount}</span>
              <span className="text-[9.5px] font-mono font-semibold px-1.5 py-0.5 rounded bg-[#EEE9FF] text-[#6C3BFF]">
                LIVE
              </span>
            </div>
            <div className="text-[10px] text-[#71717A] mt-0.5 truncate">road intelligence</div>
          </div>
        </div>

        {/* Compact Filter Bar */}
        <div className="shrink-0 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 flex-wrap">
            {[
              { id: 'all', label: `All ${fleetTotal}` },
              { id: 'moving', label: `Moving ${movingCount}` },
              { id: 'stopped', label: `Stopped ${stoppedCount}` },
              { id: 'warning', label: `Warning ${warningCount}` },
              { id: 'critical', label: `Critical ${criticalCount}` },
            ].map((pill) => (
              <button
                key={pill.id}
                onClick={() => setActiveFilter(pill.id as any)}
                className={`h-7 px-3 rounded-full text-[11.5px] font-medium flex items-center gap-1 transition-all cursor-pointer ${
                  activeFilter === pill.id
                    ? 'bg-[#111113] text-white font-semibold shadow-2xs'
                    : 'bg-white border border-[#E4E4E7] text-[#52525B] hover:border-[#D4D4D8] hover:text-[#111113]'
                }`}
              >
                {activeFilter === pill.id && <Check className="w-3 h-3 stroke-[2.5]" />}
                <span>{pill.label}</span>
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setSortMode((prev) => (prev === 'attention' ? 'id' : 'attention'))}
            className="text-[11.5px] text-[#71717A] flex items-center gap-1 cursor-pointer hover:text-[#111113]"
          >
            <span>Sorted by</span>
            <span className="text-[#111113] font-semibold underline-offset-2 hover:underline">
              {sortMode === 'attention' ? 'attention needed' : 'vehicle ID'}
            </span>
          </button>
        </div>

        {/* Main Split Workspace: Scrollable Vehicle Grid (Left 8 cols) + Fixed Fleet Agent Panel (Right 4 cols) */}
        <div className="flex-1 min-h-0 grid grid-cols-12 gap-4 items-stretch overflow-hidden">
          {/* Left 8 Columns: Independently Scrollable Vehicle Cards / Table */}
          <div className="col-span-12 lg:col-span-8 flex flex-col min-h-0 h-full overflow-hidden">
            {error && (
              <div className="shrink-0 mb-2 p-2.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-mono">
                {error}
              </div>
            )}

            <div className="flex-1 min-h-0 overflow-y-auto pr-1 pb-1">
              {loading && filteredVehicles.length === 0 ? (
                <div className="bg-white rounded-2xl border border-[#ECECED] p-10 text-center text-xs text-[#71717A]">
                  Loading live fleet vehicles...
                </div>
              ) : filteredVehicles.length === 0 ? (
                <div className="bg-white rounded-2xl border border-[#ECECED] p-10 text-center text-xs text-[#71717A]">
                  No vehicles match your current filter.
                </div>
              ) : viewMode === 'cards' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {filteredVehicles.map((vehicle) => (
                    <div
                      key={vehicle.id}
                      data-vehicle-id={vehicle.id}
                      onClick={() => handleSelectVehicle(vehicle.id)}
                      className="bg-white rounded-2xl border border-[#ECECED] overflow-hidden hover:border-[#6C3BFF]/40 hover:shadow-sm transition-all cursor-pointer group flex flex-col"
                    >
                      {/* Vehicle Photo Header with Status & Health Pills */}
                      <div className="relative h-[148px] bg-[#F4F5F7] border-b border-[#ECECED]/70 shrink-0 overflow-hidden flex items-center justify-center p-2">
                        <img
                          src={getVehiclePhotoUrl(vehicle.id)}
                          alt={vehicle.name}
                          className="w-full h-full object-contain drop-shadow-xs group-hover:scale-105 transition-transform duration-300"
                        />
                        <div className="absolute top-2 left-2.5">
                          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-white/95 text-[10.5px] font-bold text-[#111113] shadow-2xs border border-neutral-200/60">
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                vehicle.statusType === 'warning'
                                  ? 'bg-[#F59E0B]'
                                  : vehicle.statusType === 'neutral'
                                    ? 'bg-[#71717A]'
                                    : 'bg-[#10B981]'
                              }`}
                            />
                            <span>{vehicle.status}</span>
                          </span>
                        </div>

                        <div className="absolute top-2 right-2.5">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/95 text-[10.5px] font-semibold text-[#111113] shadow-2xs border border-neutral-200/60">
                            <Wrench className="w-2.5 h-2.5 text-[#6C3BFF]" />
                            <span>Health {vehicle.health}</span>
                          </span>
                        </div>
                      </div>

                      {/* Compact Card Body */}
                      <div className="p-3.5 flex-1 flex flex-col justify-between gap-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-[14.5px] font-bold text-[#111113] leading-tight">
                                {vehicle.id}
                              </span>
                              <span className="text-[11px] font-bold text-[#52525B] font-mono">
                                · {vehicle.registration}
                              </span>
                            </div>
                            <div className="text-[11px] text-[#71717A] truncate mt-0.5">
                              {vehicle.name}
                            </div>
                          </div>
                          {vehicle.driver && (
                            <img
                              src={vehicle.driver.avatar}
                              alt={vehicle.driver.name}
                              className="w-5.5 h-5.5 rounded-full border border-neutral-200 object-cover shrink-0"
                            />
                          )}
                        </div>

                        {/* 3 Compact Metrics: SPEED / REG / TELEMETRY */}
                        <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#F4F4F5]">
                          <div>
                            <div className="text-[8.5px] font-mono uppercase tracking-wider text-[#A1A1AA]">
                              SPEED
                            </div>
                            <div className="text-[11.5px] font-bold text-[#111113] mt-0.5">
                              {vehicle.speed}
                            </div>
                          </div>
                          <div>
                            <div className="text-[8.5px] font-mono uppercase tracking-wider text-[#A1A1AA]">
                              PLATE
                            </div>
                            <div className="text-[11.5px] font-bold text-[#111113] mt-0.5 truncate">
                              {vehicle.registration}
                            </div>
                          </div>
                          <div>
                            <div className="text-[8.5px] font-mono uppercase tracking-wider text-[#A1A1AA]">
                              UPDATED
                            </div>
                            <div
                              className={`text-[11.5px] font-bold mt-0.5 truncate ${
                                vehicle.serviceAlert
                                  ? 'text-[#F0484A]'
                                  : vehicle.serviceWarning
                                    ? 'text-[#F59E0B]'
                                    : 'text-[#111113]'
                              }`}
                            >
                              {vehicle.service}
                            </div>
                          </div>
                        </div>

                        {/* GPS Coordinates & Heading Footer */}
                        <div className="pt-1.5 border-t border-[#F4F4F5] flex items-center justify-between text-[10.5px] text-[#71717A]">
                          <div className="flex items-center gap-1 truncate">
                            <MapPin className="w-3 h-3 text-[#A1A1AA] shrink-0" />
                            <span className="truncate font-mono">{vehicle.location}</span>
                          </div>
                          <ChevronRight className="w-3.5 h-3.5 text-[#A1A1AA] group-hover:translate-x-0.5 transition-transform shrink-0" />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                /* Table View */
                <div className="bg-white rounded-2xl border border-[#ECECED] overflow-hidden shadow-2xs">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#F8F9FA] border-b border-[#ECECED] text-[10px] font-mono text-[#71717A] uppercase tracking-wider">
                      <tr>
                        <th className="py-2.5 px-3.5">Vehicle ID</th>
                        <th className="py-2.5 px-3.5">Status</th>
                        <th className="py-2.5 px-3.5">Health</th>
                        <th className="py-2.5 px-3.5">Speed</th>
                        <th className="py-2.5 px-3.5">Plate</th>
                        <th className="py-2.5 px-3.5">Updated</th>
                        <th className="py-2.5 px-3.5">GPS & Heading</th>
                        <th className="py-2.5 px-3.5 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F4F4F5]">
                      {filteredVehicles.map((vehicle) => (
                        <tr
                          key={vehicle.id}
                          onClick={() => handleSelectVehicle(vehicle.id)}
                          className="hover:bg-[#F9FAFB] cursor-pointer transition-colors"
                        >
                          <td className="py-2.5 px-3.5 font-bold text-[#111113]">
                            <div>{vehicle.id}</div>
                            <div className="text-[10.5px] text-[#71717A] font-normal">{vehicle.name}</div>
                          </td>
                          <td className="py-2.5 px-3.5">
                            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-[#F4F4F5] text-[10.5px] font-bold text-[#111113]">
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${
                                  vehicle.statusType === 'warning'
                                    ? 'bg-[#F59E0B]'
                                    : vehicle.statusType === 'neutral'
                                      ? 'bg-[#71717A]'
                                      : 'bg-[#10B981]'
                                }`}
                              />
                              {vehicle.status}
                            </span>
                          </td>
                          <td className="py-2.5 px-3.5 font-mono font-semibold">{vehicle.health}</td>
                          <td className="py-2.5 px-3.5 font-semibold">{vehicle.speed}</td>
                          <td className="py-2.5 px-3.5 font-mono font-semibold">{vehicle.registration}</td>
                          <td
                            className={`py-2.5 px-3.5 font-medium ${
                              vehicle.serviceAlert ? 'text-[#F0484A]' : 'text-[#111113]'
                            }`}
                          >
                            {vehicle.service}
                          </td>
                          <td className="py-2.5 px-3.5 text-[#71717A] font-mono truncate max-w-[160px]">
                            {vehicle.location}
                          </td>
                          <td className="py-2.5 px-3.5 text-right">
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleSelectVehicle(vehicle.id);
                              }}
                              className="text-[#6C3BFF] font-semibold hover:underline text-xs cursor-pointer"
                            >
                              Inspect
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          {/* Right 4 Columns: Fixed Fleet Agent Panel */}
          <div className="col-span-12 lg:col-span-4 bg-[#F8F6FF] rounded-2xl border border-[#E9E4FA] p-3.5 shadow-[0_1px_3px_rgba(108,59,255,0.04)] flex flex-col min-h-0 h-full overflow-hidden">
            {/* Fixed Agent Header */}
            <div className="shrink-0 flex items-center justify-between pb-2 border-b border-[#E9E4FA]">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-full bg-[#111113] flex items-center justify-center text-white shadow-2xs">
                  <div className="w-3 h-3 rounded-full border-2 border-white/60 border-t-white animate-spin" />
                </div>
                <div>
                  <div className="text-[13px] font-bold text-[#111113]">Fleet Agent</div>
                  <div className="text-[9.5px] font-mono uppercase tracking-wider text-[#6C3BFF] font-semibold">
                    PREDICTIVE MAINTENANCE · {lastUpdated ?? 'SYNCING'}
                  </div>
                </div>
              </div>
            </div>

            <p className="shrink-0 text-[11.5px] text-[#27272A] leading-snug mt-2">
              <span className="font-bold text-[#111113]">{warningCount + criticalCount} vehicles</span>{' '}
              currently flagged across <span className="font-bold text-[#111113]">{fleetTotal}</span> tracked assets.
            </p>

            {/* Independently Scrollable Recommendations List */}
            <div className="flex-1 min-h-0 overflow-y-auto pr-1 space-y-2 mt-2.5">
              {recommendations.length === 0 ? (
                <div className="bg-white rounded-xl p-4 border border-[#ECECED] text-center text-xs text-[#71717A]">
                  All fleet vehicles are operating within normal thresholds.
                </div>
              ) : (
                recommendations.map((rec) => (
                  <div
                    key={rec.id}
                    className="bg-white rounded-xl p-3 border border-[#ECECED] shadow-2xs space-y-2 transition-all hover:border-[#6C3BFF]/40"
                  >
                    <div className="flex items-start gap-2">
                      <span className="text-[10.5px] font-mono font-bold text-[#6C3BFF] bg-[#EEE9FF] px-1.5 py-0.5 rounded shrink-0">
                        {rec.id}
                      </span>
                      <div className="flex-1 min-w-0">
                        <div className="text-[12px] font-bold text-[#111113] leading-snug truncate">
                          {rec.title}
                        </div>
                        <div className="text-[11px] text-[#71717A] mt-0.5 leading-snug line-clamp-2">
                          {rec.desc}
                        </div>
                      </div>
                    </div>

                    <div>
                      <span className="inline-flex items-center text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#E8F8CE] text-[#3B6506]">
                        {rec.badge}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 pt-1.5 border-t border-[#F4F4F5]">
                      <button
                        onClick={() => handleAction(rec, 'approve')}
                        className="h-6.5 px-2.5 bg-[#111113] hover:bg-black text-white text-[10.5px] font-semibold rounded-full shadow-2xs transition-colors cursor-pointer"
                      >
                        Approve
                      </button>
                      <button
                        onClick={() => handleSelectVehicle(rec.vehicleId)}
                        className="h-6.5 px-2.5 bg-transparent hover:bg-[#F4F4F5] text-[#52525B] text-[10.5px] font-medium rounded-full transition-colors cursor-pointer"
                      >
                        Review
                      </button>
                      <button
                        onClick={() => handleAction(rec, 'dismiss')}
                        className="h-6.5 px-2 bg-transparent hover:bg-[#F4F4F5] text-[#A1A1AA] hover:text-[#71717A] text-[10.5px] font-medium rounded-full transition-colors ml-auto cursor-pointer"
                      >
                        Dismiss
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Pinned Handled Automatically Footer */}
            <div className="shrink-0 pt-2.5 mt-2 border-t border-[#E9E4FA]">
              <div className="text-[9px] font-mono uppercase tracking-wider text-[#71717A] font-semibold mb-1">
                HANDLED AUTOMATICALLY
              </div>
              <div className="flex items-center justify-between text-[11px] text-[#27272A]">
                <div className="flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-[#10B981] stroke-[2.5]" />
                  <span>{verifiedActionsCount} verified automated actions</span>
                </div>
                <span className="font-mono text-[10.5px] text-[#71717A]">
                  {lastUpdated ?? '--'}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
