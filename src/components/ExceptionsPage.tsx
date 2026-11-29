import React, { useState, useEffect, useCallback } from 'react';
import {
  Sparkles,
  Search,
  Bell,
  X,
  Check,
  Clock,
  AlertTriangle,
  MapPin,
  Navigation,
  ShieldCheck,
  RefreshCw,
} from 'lucide-react';
import { NavPage } from './Sidebar';
import {
  fleetforgeApi,
  LiveIncident,
  IncidentOverview,
  IncidentTimelineEntry,
  LiveRouteProposal,
  LiveAction,
  WsConnectionStatus,
  subscribeToIncidentUpdates,
} from '../services/fleetforgeApi';

interface ExceptionsPageProps {
  onNavigate: (page: NavPage) => void;
  onBackToLanding?: () => void;
  onSelectShipment?: (id: string) => void;
}

export const ExceptionsPage: React.FC<ExceptionsPageProps> = ({ onNavigate }) => {
  const [activeTab, setActiveTab] = useState<'open' | 'critical' | 'high' | 'medium' | 'low' | 'resolved'>('open');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedIncidentId, setSelectedIncidentId] = useState<string | null>(null);

  const [liveIncidents, setLiveIncidents] = useState<LiveIncident[]>([]);
  const [incidentOverview, setIncidentOverview] = useState<IncidentOverview | null>(null);
  const [proposals, setProposals] = useState<LiveRouteProposal[]>([]);
  const [actions, setActions] = useState<LiveAction[]>([]);
  const [timeline, setTimeline] = useState<IncidentTimelineEntry[]>([]);
  const [impactAssessment, setImpactAssessment] = useState<Record<string, any> | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const [wsStatus, setWsStatus] = useState<WsConnectionStatus>('disconnected');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  };

  const loadAll = useCallback(async () => {
    const [incRes, ovRes, rtRes, actRes] = await Promise.all([
      fleetforgeApi.getIncidents(50),
      fleetforgeApi.getIncidentsOverview(),
      fleetforgeApi.getRoutesOverview(50),
      fleetforgeApi.getActions(50),
    ]);
    if (incRes?.items) {
      setLiveIncidents(incRes.items);
      setError(null);
      setLastUpdated(new Date().toLocaleTimeString());
    } else {
      setError('Unable to load incidents from FleetForge backend.');
    }
    if (ovRes) setIncidentOverview(ovRes);
    if (rtRes?.proposals) setProposals(rtRes.proposals);
    if (actRes?.items) setActions(actRes.items);
    setLoading(false);
  }, []);

  useEffect(() => {
    let mounted = true;
    loadAll();
    const timer = setInterval(() => {
      if (mounted) loadAll();
    }, 15000);
    const unsub = subscribeToIncidentUpdates(
      () => {
        if (mounted) loadAll();
      },
      (status) => {
        if (mounted) setWsStatus(status);
      }
    );
    return () => {
      mounted = false;
      clearInterval(timer);
      unsub();
    };
  }, [loadAll]);

  const selectedIncident = liveIncidents.find((i) => i.id === selectedIncidentId) || null;

  useEffect(() => {
    if (!selectedIncident) {
      setTimeline([]);
      setImpactAssessment(null);
      return;
    }
    let mounted = true;
    fleetforgeApi.getIncidentTimeline(selectedIncident.id).then((tl) => {
      if (mounted) setTimeline(tl ?? []);
    });
    return () => {
      mounted = false;
    };
  }, [selectedIncident?.id, liveIncidents]);

  const isCleared = (s: string) => s === 'CLEARED' || s === 'RESOLVED';

  const openIncidents = liveIncidents.filter((i) => !isCleared(i.status));
  const resolvedIncidents = liveIncidents.filter((i) => isCleared(i.status));
  const criticalCount = openIncidents.filter((i) => i.severity === 'CRITICAL').length;
  const highCount = openIncidents.filter((i) => i.severity === 'HIGH').length;
  const mediumCount = openIncidents.filter((i) => i.severity === 'MEDIUM').length;
  const lowCount = openIncidents.filter((i) => i.severity === 'LOW').length;

  const filteredIncidents = liveIncidents.filter((inc) => {
    if (activeTab === 'open' && isCleared(inc.status)) return false;
    if (activeTab === 'resolved' && !isCleared(inc.status)) return false;
    if (activeTab === 'critical' && (isCleared(inc.status) || inc.severity !== 'CRITICAL')) return false;
    if (activeTab === 'high' && (isCleared(inc.status) || inc.severity !== 'HIGH')) return false;
    if (activeTab === 'medium' && (isCleared(inc.status) || inc.severity !== 'MEDIUM')) return false;
    if (activeTab === 'low' && (isCleared(inc.status) || inc.severity !== 'LOW')) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const vehMatch = inc.affected_vehicles_live?.some((v) =>
        v.vehicle_id.toLowerCase().includes(q)
      );
      return (
        inc.id.toLowerCase().includes(q) ||
        inc.incident_type.toLowerCase().includes(q) ||
        inc.severity.toLowerCase().includes(q) ||
        (inc.description || '').toLowerCase().includes(q) ||
        Boolean(vehMatch)
      );
    }
    return true;
  });

  const selectedProposals = selectedIncident
    ? proposals.filter((p) => p.incident_id === selectedIncident.id)
    : [];
  const selectedActions = selectedIncident
    ? actions.filter((a) => a.incident_id === selectedIncident.id)
    : [];

  const handleAcknowledge = async (id: string) => {
    setBusyAction('ack');
    const updated = await fleetforgeApi.acknowledgeIncident(id);
    setBusyAction(null);
    if (updated) {
      showToast('Incident acknowledged');
      loadAll();
    }
  };

  const handleResolve = async (id: string) => {
    setBusyAction('resolve');
    const updated = await fleetforgeApi.resolveIncident(id);
    setBusyAction(null);
    if (updated) {
      showToast('Incident marked resolved');
      loadAll();
    }
  };

  const handleOrchestrate = async (id: string) => {
    setBusyAction('orchestrate');
    await fleetforgeApi.orchestrateIncident(id);
    setBusyAction(null);
    showToast('Incident orchestration triggered');
    loadAll();
  };

  const handleAssessImpact = async (inc: LiveIncident) => {
    setBusyAction('impact');
    const res = await fleetforgeApi.assessFleetImpact({
      incident_id: inc.id,
      geometry: { type: 'Point', coordinates: [inc.longitude, inc.latitude] },
      incident_type: inc.incident_type,
      severity: inc.severity,
    });
    setBusyAction(null);
    if (res) {
      setImpactAssessment(res);
      showToast('Fleet Impact assessment updated');
    }
  };

  const handleApproveProposal = async (proposalId: string) => {
    setBusyAction(proposalId);
    const res = await fleetforgeApi.approveRouteProposal(proposalId);
    setBusyAction(null);
    if (res) {
      showToast('Alternative route approved');
      loadAll();
    }
  };

  const handleActionWorkflow = async (action: LiveAction, step: 'approve' | 'dispatch' | 'verify') => {
    setBusyAction(action.id);
    if (step === 'approve') await fleetforgeApi.approveAction(action.id);
    if (step === 'dispatch') await fleetforgeApi.dispatchAction(action.id);
    if (step === 'verify') await fleetforgeApi.verifyAction(action.id);
    setBusyAction(null);
    showToast(`Action ${step} completed`);
    loadAll();
  };

  const severityBadge = (sev: string) => {
    if (sev === 'CRITICAL') return 'text-[#F0484A] bg-red-50 border-red-200';
    if (sev === 'HIGH') return 'text-amber-700 bg-amber-50 border-amber-200';
    if (sev === 'MEDIUM') return 'text-blue-700 bg-blue-50 border-blue-200';
    return 'text-neutral-600 bg-neutral-100 border-neutral-200';
  };

  return (
    <div className="flex-1 flex flex-col min-h-screen overflow-x-hidden relative">
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 bg-[#111113] text-white text-xs font-medium px-4 py-2.5 rounded-full shadow-lg flex items-center gap-2">
          <Check className="w-3.5 h-3.5 text-[#2ECC71]" />
          <span>{toast}</span>
        </div>
      )}

      <main className="flex-1 min-w-0 flex flex-col px-4 sm:px-6 lg:px-8 py-4 sm:py-5 overflow-y-auto bg-white">
        <div className="w-full max-w-[1640px] mx-auto flex flex-col gap-3.5">
          {/* Header */}
          <header className="flex flex-col md:flex-row items-start md:items-center justify-between gap-3 pb-1">
            <div>
              <div className="text-[10px] font-mono tracking-wider uppercase text-neutral-400 font-semibold">
                OPERATIONS / ROAD INCIDENTS & EXCEPTIONS
              </div>
              <h1 className="text-2xl sm:text-[28px] font-bold tracking-tight text-[#111113] mt-0.5 leading-tight font-sans">
                Incidents Command Centre
              </h1>
            </div>

            <div className="flex items-center flex-wrap gap-2.5">
              <div className="relative flex items-center bg-[#F3F4F6] rounded-full pl-3 pr-2.5 py-1.5 text-xs text-[#111113] w-52 sm:w-64">
                <Search className="w-3.5 h-3.5 text-neutral-400 mr-2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search incident, type, vehicle..."
                  className="bg-transparent border-none outline-none text-xs text-[#111113] placeholder-neutral-400 w-full font-sans"
                />
              </div>

              <div className="flex items-center gap-1.5 bg-white border border-neutral-200/80 rounded-full px-3 py-1.5 shadow-xs text-xs select-none">
                <span
                  className={`w-2 h-2 rounded-full ${
                    wsStatus === 'connected'
                      ? 'bg-[#2ECC71]'
                      : wsStatus === 'reconnecting'
                        ? 'bg-amber-500 animate-pulse'
                        : 'bg-neutral-400'
                  }`}
                />
                <span className="text-neutral-700 text-[11px] font-mono font-medium">
                  WS {wsStatus.toUpperCase()}
                </span>
                {lastUpdated && (
                  <>
                    <span className="text-neutral-300">|</span>
                    <span className="text-neutral-500 text-[10.5px] font-mono">{lastUpdated}</span>
                  </>
                )}
              </div>

              <button
                onClick={loadAll}
                className="flex items-center gap-1.5 bg-white border border-neutral-200/90 hover:bg-neutral-50 text-neutral-800 text-xs font-semibold px-3 py-1.5 rounded-full shadow-xs cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5 text-neutral-600" />
                <span>Refresh</span>
              </button>

              <button
                onClick={() => onNavigate('dispatch')}
                className="relative w-8 h-8 rounded-full border border-neutral-200/80 bg-white flex items-center justify-center text-neutral-700 hover:bg-neutral-50 cursor-pointer shadow-xs"
                title="View Autonomous Actions"
              >
                <Bell className="w-4 h-4" />
                <span className="absolute -top-1 -right-0.5 bg-[#F0484A] text-white text-[8px] font-bold rounded-full w-3.5 h-3.5 flex items-center justify-center">
                  {openIncidents.length}
                </span>
              </button>
            </div>
          </header>

          {/* KPI Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3 py-2 border-y border-neutral-200/70">
            <div className="pr-2 xl:border-r border-neutral-200/60">
              <div className="text-[9.5px] font-mono uppercase tracking-wider text-neutral-500 font-semibold">
                ACTIVE INCIDENTS
              </div>
              <div className="text-2xl font-bold text-[#111113] mt-0.5">
                {incidentOverview?.active_incidents ?? openIncidents.length}
              </div>
              <div className="text-[10px] text-neutral-400">live from Kafka</div>
            </div>
            <div className="pr-2 xl:border-r border-neutral-200/60">
              <div className="text-[9.5px] font-mono uppercase tracking-wider text-neutral-500 font-semibold">
                CLEARED / RESOLVED
              </div>
              <div className="text-2xl font-bold text-[#111113] mt-0.5">
                {incidentOverview?.cleared_incidents ?? resolvedIncidents.length}
              </div>
              <div className="text-[10px] text-neutral-400">ROAD_CLEARED synced</div>
            </div>
            <div className="pr-2 xl:border-r border-neutral-200/60">
              <div className="text-[9.5px] font-mono uppercase tracking-wider text-neutral-500 font-semibold">
                CRITICAL / HIGH
              </div>
              <div className="text-2xl font-bold text-[#111113] mt-0.5">
                {criticalCount + highCount}
              </div>
              <div className="text-[10px] text-neutral-400">{criticalCount} critical · {highCount} high</div>
            </div>
            <div className="pr-2 xl:border-r border-neutral-200/60">
              <div className="text-[9.5px] font-mono uppercase tracking-wider text-neutral-500 font-semibold">
                ROUTE PROPOSALS
              </div>
              <div className="text-2xl font-bold text-[#111113] mt-0.5">{proposals.length}</div>
              <div className="text-[10px] text-neutral-400">
                {proposals.filter((p) => p.status === 'APPROVED').length} approved
              </div>
            </div>
            <div className="pr-2 xl:border-r border-neutral-200/60">
              <div className="text-[9.5px] font-mono uppercase tracking-wider text-neutral-500 font-semibold">
                AUTONOMOUS ACTIONS
              </div>
              <div className="text-2xl font-bold text-[#111113] mt-0.5">{actions.length}</div>
              <div className="text-[10px] text-neutral-400">
                {actions.filter((a) => a.status === 'VERIFIED').length} verified
              </div>
            </div>
            <div>
              <div className="text-[9.5px] font-mono uppercase tracking-wider text-neutral-500 font-semibold">
                TOTAL RECORDED
              </div>
              <div className="text-2xl font-bold text-[#111113] mt-0.5">
                {incidentOverview?.total_incidents ?? liveIncidents.length}
              </div>
              <div className="text-[10px] text-neutral-400">PostgreSQL persisted</div>
            </div>
          </div>

          {/* Filter Tabs */}
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-1.5 flex-wrap text-xs font-semibold">
              {[
                { id: 'open', label: `Open ${openIncidents.length}` },
                { id: 'critical', label: `Critical ${criticalCount}` },
                { id: 'high', label: `High ${highCount}` },
                { id: 'medium', label: `Medium ${mediumCount}` },
                { id: 'low', label: `Low ${lowCount}` },
                { id: 'resolved', label: `Cleared ${resolvedIncidents.length}` },
              ].map((t) => (
                <button
                  key={t.id}
                  onClick={() => setActiveTab(t.id as any)}
                  className={`px-3 py-1 rounded-full transition-all cursor-pointer ${
                    activeTab === t.id
                      ? 'bg-[#111113] text-white font-bold'
                      : 'bg-neutral-100 text-neutral-700 font-semibold hover:bg-neutral-200'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1.5 bg-[#FAF5FF] border border-[#EDE9FE] text-[#6C3BFF] text-[10.5px] font-semibold px-2.5 py-1 rounded-full">
              <Sparkles className="w-3 h-3 fill-[#6C3BFF]" />
              <span>Real-time Kafka + Route Intelligence + Action Orchestration</span>
            </div>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-mono text-red-700">
              {error}
            </div>
          )}

          {/* Incidents Table */}
          <div className="border border-neutral-200/90 rounded-2xl overflow-hidden shadow-xs bg-white">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#FAFBFD] border-b border-neutral-200/80 text-[9.5px] font-mono uppercase text-neutral-500 font-bold select-none">
                  <tr>
                    <th className="py-2.5 px-4">SEVERITY</th>
                    <th className="py-2.5 px-3">TIME</th>
                    <th className="py-2.5 px-3">INCIDENT</th>
                    <th className="py-2.5 px-4">LOCATION</th>
                    <th className="py-2.5 px-4">AFFECTED VEHICLES</th>
                    <th className="py-2.5 px-4">ROUTES & ACTIONS</th>
                    <th className="py-2.5 px-4">STATUS</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 font-sans">
                  {loading && filteredIncidents.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-neutral-400">
                        Loading live incidents...
                      </td>
                    </tr>
                  ) : filteredIncidents.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-neutral-400">
                        No incidents in this view. Live Road Intelligence events will appear here automatically.
                      </td>
                    </tr>
                  ) : (
                    filteredIncidents.map((inc) => {
                      const incActions = actions.filter((a) => a.incident_id === inc.id);
                      const incProposals = proposals.filter((p) => p.incident_id === inc.id);
                      const primaryAct =
                        incActions.find((a) => a.action_type !== 'ESCALATE_TO_HUMAN') || incActions[0];
                      return (
                        <tr
                          key={inc.id}
                          onClick={() => setSelectedIncidentId(inc.id)}
                          className={`hover:bg-neutral-50/80 transition-colors cursor-pointer ${
                            selectedIncidentId === inc.id ? 'bg-[#FAF5FF]/60' : ''
                          }`}
                        >
                          <td className="py-2.5 px-4">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${severityBadge(
                                inc.severity
                              )}`}
                            >
                              {inc.severity}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-neutral-500 text-[11px] font-mono">
                            {new Date(inc.occurred_at || inc.created_at).toLocaleTimeString()}
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="font-bold text-[#111113]">{inc.incident_type}</div>
                            <div className="text-[10.5px] text-neutral-400 font-mono">
                              {inc.id.slice(0, 8)}... · {inc.source || 'KAFKA'}
                            </div>
                          </td>
                          <td className="py-2.5 px-4 text-neutral-600 font-mono text-[11px]">
                            {inc.latitude.toFixed(4)}, {inc.longitude.toFixed(4)} ({Math.round(inc.radius_meters)}m)
                          </td>
                          <td className="py-2.5 px-4">
                            {inc.affected_vehicles_live?.length ? (
                              <span className="font-bold text-[#111113]">
                                {inc.affected_vehicles_live.map((v) => v.vehicle_id).join(', ')}
                              </span>
                            ) : (
                              <span className="text-neutral-400">
                                {inc.affected_vehicle_count} snapshot
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-4">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {incProposals.length > 0 && (
                                <span className="px-2 py-0.5 rounded-full bg-[#EEE9FF] text-[#6C3BFF] text-[10px] font-bold">
                                  {incProposals.length} Route Proposals
                                </span>
                              )}
                              {primaryAct ? (
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                    primaryAct.status === 'VERIFIED'
                                      ? 'bg-[#E8F8CE] text-[#3B6506]'
                                      : 'bg-neutral-100 text-neutral-800'
                                  }`}
                                >
                                  {primaryAct.action_type} · {primaryAct.status}
                                </span>
                              ) : (
                                <span className="text-neutral-400 text-[11px]">No actions yet</span>
                              )}
                            </div>
                          </td>
                          <td className="py-2.5 px-4">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                isCleared(inc.status)
                                  ? 'bg-[#E8F8CE] text-[#3B6506]'
                                  : 'bg-red-50 text-[#F0484A] border border-red-200'
                              }`}
                            >
                              {inc.status}
                            </span>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Selected Incident Full Lifecycle Panel */}
          {selectedIncident && (
            <section className="border border-neutral-200 rounded-2xl bg-[#FAFAFB] p-5 shadow-sm space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-[#F0484A]" />
                    <span className="text-sm font-bold text-[#111113]">
                      {selectedIncident.incident_type} ({selectedIncident.severity}) · {selectedIncident.status}
                    </span>
                    <span className="text-[11px] font-mono text-neutral-400">
                      {selectedIncident.id}
                    </span>
                  </div>
                  <p className="text-xs text-neutral-600 mt-1">
                    {selectedIncident.description || 'Live road incident received via Kafka'}
                  </p>
                  <div className="flex flex-wrap items-center gap-4 text-[11px] font-mono text-neutral-500 mt-1.5">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3 h-3" />
                      {selectedIncident.latitude.toFixed(5)}, {selectedIncident.longitude.toFixed(5)} (r={selectedIncident.radius_meters}m)
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      Occurred: {new Date(selectedIncident.occurred_at || selectedIncident.created_at).toLocaleString()}
                    </span>
                    {selectedIncident.cleared_at && (
                      <span className="text-[#3B6506]">
                        Cleared: {new Date(selectedIncident.cleared_at).toLocaleString()}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    disabled={busyAction !== null}
                    onClick={() => handleAssessImpact(selectedIncident)}
                    className="px-3 py-1.5 rounded-full bg-white border border-neutral-200 text-xs font-bold text-[#111113] hover:bg-neutral-50 cursor-pointer"
                  >
                    Assess Fleet Impact
                  </button>
                  <button
                    disabled={busyAction !== null}
                    onClick={() => handleOrchestrate(selectedIncident.id)}
                    className="px-3 py-1.5 rounded-full bg-[#6C3BFF] text-white text-xs font-bold hover:bg-[#5828E8] cursor-pointer"
                  >
                    Run Orchestrator
                  </button>
                  {!isCleared(selectedIncident.status) && (
                    <>
                      <button
                        disabled={busyAction !== null}
                        onClick={() => handleAcknowledge(selectedIncident.id)}
                        className="px-3 py-1.5 rounded-full bg-white border border-neutral-200 text-xs font-bold text-[#111113] hover:bg-neutral-50 cursor-pointer"
                      >
                        Acknowledge
                      </button>
                      <button
                        disabled={busyAction !== null}
                        onClick={() => handleResolve(selectedIncident.id)}
                        className="px-3 py-1.5 rounded-full bg-[#111113] text-white text-xs font-bold hover:bg-neutral-800 cursor-pointer"
                      >
                        Resolve
                      </button>
                    </>
                  )}
                  <button
                    onClick={() => setSelectedIncidentId(null)}
                    className="w-7 h-7 rounded-full bg-white border border-neutral-200 flex items-center justify-center text-neutral-500 hover:text-neutral-900 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                {/* 1. Affected Vehicles & Fleet Impact */}
                <div className="bg-white rounded-xl border border-neutral-200 p-3.5 space-y-2">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-neutral-400 font-semibold">
                    AFFECTED VEHICLES & FLEET IMPACT
                  </div>
                  {selectedIncident.affected_vehicles_live?.length ? (
                    <div className="space-y-1.5">
                      {selectedIncident.affected_vehicles_live.map((av) => (
                        <div key={av.vehicle_id} className="p-2 rounded-lg bg-[#F8F9FA] text-xs flex justify-between">
                          <div>
                            <div className="font-bold text-[#111113]">{av.vehicle_id}</div>
                            <div className="text-[10.5px] text-neutral-500">
                              {av.current_status} · {Math.round(av.current_speed ?? 0)} km/h
                            </div>
                          </div>
                          <div className="text-right font-mono text-[10.5px] text-neutral-600">
                            <div>snap: {Math.round(av.snapshot_distance_meters)}m</div>
                            {av.current_distance_meters != null && (
                              <div>now: {Math.round(av.current_distance_meters)}m</div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-xs text-neutral-400">No live vehicles inside snapshot radius.</div>
                  )}
                  {impactAssessment && (
                    <div className="mt-2 pt-2 border-t border-neutral-100 text-[11px] font-mono text-neutral-600">
                      Assessed: {impactAssessment.affected_vehicles?.length ?? 0} affected ·{' '}
                      {impactAssessment.unaffected_vehicles?.length ?? 0} unaffected
                    </div>
                  )}
                </div>

                {/* 2. TomTom Route Alternatives */}
                <div className="bg-white rounded-xl border border-neutral-200 p-3.5 space-y-2">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-neutral-400 font-semibold flex items-center gap-1">
                    <Navigation className="w-3 h-3 text-[#6C3BFF]" />
                    <span>ALTERNATIVE ROUTES ({selectedProposals.length})</span>
                  </div>
                  {selectedProposals.length === 0 ? (
                    <div className="text-xs text-neutral-400">No route proposals generated for this incident.</div>
                  ) : (
                    <div className="space-y-1.5 max-h-56 overflow-y-auto">
                      {selectedProposals.map((p) => (
                        <div key={p.id} className="p-2 rounded-lg bg-[#F8F9FA] text-xs flex items-center justify-between gap-2">
                          <div>
                            <div className="font-bold text-[#111113]">
                              {p.vehicle_id} · {(p.distance_meters / 1000).toFixed(2)} km
                            </div>
                            <div className="text-[10.5px] text-neutral-500 font-mono">
                              {Math.round(p.estimated_duration_seconds / 60)} min · {p.status}
                            </div>
                          </div>
                          {p.status === 'PROPOSED' && (
                            <button
                              disabled={busyAction !== null}
                              onClick={() => handleApproveProposal(p.id)}
                              className="px-2.5 py-1 rounded-full bg-[#6C3BFF] text-white text-[10.5px] font-semibold cursor-pointer"
                            >
                              Approve
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* 3. Autonomous Actions & Verification */}
                <div className="bg-white rounded-xl border border-neutral-200 p-3.5 space-y-2">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-neutral-400 font-semibold flex items-center gap-1">
                    <ShieldCheck className="w-3 h-3 text-[#2ECC71]" />
                    <span>AUTONOMOUS ACTIONS & VERIFICATION ({selectedActions.length})</span>
                  </div>
                  {selectedActions.length === 0 ? (
                    <div className="text-xs text-neutral-400">No autonomous actions created for this incident.</div>
                  ) : (
                    <div className="space-y-1.5 max-h-56 overflow-y-auto">
                      {selectedActions.map((act) => (
                        <div key={act.id} className="p-2 rounded-lg bg-[#F8F9FA] text-xs space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-[#111113]">
                              {act.vehicle_id} · {act.action_type}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                act.status === 'VERIFIED'
                                  ? 'bg-[#E8F8CE] text-[#3B6506]'
                                  : act.status === 'DISPATCHED'
                                    ? 'bg-blue-50 text-blue-700'
                                    : 'bg-amber-50 text-amber-800'
                              }`}
                            >
                              {act.status}
                            </span>
                          </div>
                          <div className="text-[10.5px] text-neutral-500">{act.policy_applied}</div>
                          {act.verified_at && (
                            <div className="text-[10px] font-mono text-[#3B6506]">
                              Verified at {new Date(act.verified_at).toLocaleTimeString()}
                            </div>
                          )}
                          <div className="flex items-center gap-1.5 pt-1">
                            {act.status === 'PENDING_APPROVAL' && (
                              <button
                                onClick={() => handleActionWorkflow(act, 'approve')}
                                className="px-2 py-0.5 rounded-full bg-[#111113] text-white text-[10px] cursor-pointer"
                              >
                                Approve
                              </button>
                            )}
                            {act.status === 'APPROVED' && (
                              <button
                                onClick={() => handleActionWorkflow(act, 'dispatch')}
                                className="px-2 py-0.5 rounded-full bg-[#6C3BFF] text-white text-[10px] cursor-pointer"
                              >
                                Dispatch
                              </button>
                            )}
                            {act.status === 'DISPATCHED' && (
                              <button
                                onClick={() => handleActionWorkflow(act, 'verify')}
                                className="px-2 py-0.5 rounded-full bg-[#2ECC71] text-white text-[10px] cursor-pointer"
                              >
                                Verify
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Timeline */}
              {timeline.length > 0 && (
                <div className="bg-white rounded-xl border border-neutral-200 p-3.5">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-neutral-400 font-semibold mb-2">
                    INCIDENT TIMELINE
                  </div>
                  <div className="flex flex-wrap gap-3">
                    {timeline.map((t) => (
                      <div key={t.id} className="text-[11px] bg-[#F8F9FA] px-3 py-1.5 rounded-lg border border-neutral-200/70">
                        <span className="font-semibold text-[#111113]">{t.event_type}</span>{' '}
                        <span className="text-neutral-500">— {t.description}</span>{' '}
                        <span className="text-neutral-400 font-mono">
                          ({new Date(t.created_at).toLocaleTimeString()})
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}
        </div>
      </main>
    </div>
  );
};
