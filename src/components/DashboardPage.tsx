import React, { useState, useRef, useEffect } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  Package,
  Send,
  Navigation,
  Disc,
  Truck,
  Building2,
  MessageSquare,
  Sparkles,
  BarChart2,
  FileText,
  Settings,
  Search,
  Bell,
  HelpCircle,
  Plus,
  ChevronRight,
  ArrowRight,
  AlertTriangle,
  Check,
  MoreHorizontal,
} from 'lucide-react';
import { Sidebar, NavPage } from './Sidebar';
import { AiAgentsPage } from './AiAgentsPage';
import { DispatchPage } from './DispatchPage';
import { ShipmentsPage } from './ShipmentsPage';
import { ExceptionsPage } from './ExceptionsPage';
import { LiveTrackingPage } from './LiveTrackingPage';
import { VehiclesPage } from './VehiclesPage';
import { SettingsPage } from './SettingsPage';
import { RouteOptimizationPage } from './routes/RouteOptimizationPage';
import { NewShipmentPage } from './shipments/NewShipmentPage';
import { InboxPage } from './inbox/InboxPage';
import { LiveFleetMap } from './map/LiveFleetMap';
import { CountUpNumber } from './common/CountUpNumber';
import { EASE_PREMIUM } from '../utils/motionVariants';
import { fleetforgeApi, subscribeToIncidentUpdates } from '../services/fleetforgeApi';

interface DashboardPageProps {
  onBackToLanding?: () => void;
}

// Module-level entrance tracker so tab switches inside the dashboard do not replay the full sequence
let hasSessionOverviewEntered = false;

export const DashboardPage: React.FC<DashboardPageProps> = ({ onBackToLanding }) => {
  const [activeNav, setActiveNav] = useState<NavPage>('overview');
  const [selectedShipmentIdForDetail, setSelectedShipmentIdForDetail] = useState<string | null>(null);
  const [selectedAction, setSelectedAction] = useState<string | null>(null);

  const shouldReduceMotion = useReducedMotion();
  const [isInitialEntrance, setIsInitialEntrance] = useState<boolean>(!hasSessionOverviewEntered && !shouldReduceMotion);

  useEffect(() => {
    const handleHash = () => {
      const rawHash = window.location.hash.replace('#', '');
      const baseHash = rawHash.split('/')[0];
      if (baseHash && ['overview', 'shipments', 'dispatch', 'tracking', 'exceptions', 'vehicles', 'routes', 'messages', 'agents', 'settings', 'new-shipment'].includes(baseHash)) {
        setActiveNav(baseHash as NavPage);
      }
    };
    handleHash();
    window.addEventListener('hashchange', handleHash);
    return () => window.removeEventListener('hashchange', handleHash);
  }, []);

  const [liveOverview, setLiveOverview] = useState<{
    fleetTotal: number;
    moving: number;
    stopped: number;
    highRisk: number;
    activeIncidents: number;
    clearedIncidents: number;
    criticalIncidents: number;
    highIncidents: number;
    actionsTotal: number;
    pendingApprovals: number;
    verifiedActions: number;
    fuelAvgL100: string;
    fuelAlerts: number;
    tyreCompliance: string;
    tyreAlerts: number;
    telemetryEps: number;
    wsStatus: 'connected' | 'reconnecting' | 'disconnected';
    lastUpdated: string | null;
    loading: boolean;
    error: string | null;
  }>({
    fleetTotal: 0,
    moving: 0,
    stopped: 0,
    highRisk: 0,
    activeIncidents: 0,
    clearedIncidents: 0,
    criticalIncidents: 0,
    highIncidents: 0,
    actionsTotal: 0,
    pendingApprovals: 0,
    verifiedActions: 0,
    fuelAvgL100: '--',
    fuelAlerts: 0,
    tyreCompliance: '--',
    tyreAlerts: 0,
    telemetryEps: 0,
    wsStatus: 'disconnected',
    lastUpdated: null,
    loading: true,
    error: null,
  });

  useEffect(() => {
    let mounted = true;
    const loadLiveOverview = async () => {
      const [analytics, incOv, telStatus] = await Promise.all([
        fleetforgeApi.getAnalyticsSummary(),
        fleetforgeApi.getIncidentsOverview(),
        fleetforgeApi.getTelemetryConsumerStatus(),
      ]);
      if (!mounted) return;
      const anySuccess = Boolean(analytics || incOv || telStatus);
      const fuelStats = analytics?.fuel;
      const tyreStats = analytics?.tyres;
      const actionStats = analytics?.actions;

      setLiveOverview((prev) => ({
        ...prev,
        fleetTotal: analytics?.fleet?.total_vehicles ?? prev.fleetTotal,
        moving: analytics?.fleet?.moving_vehicles ?? prev.moving,
        stopped: analytics?.fleet?.stopped_vehicles ?? prev.stopped,
        highRisk:
          (analytics?.fleet?.warning_vehicles ?? 0) + (analytics?.fleet?.critical_vehicles ?? 0),
        activeIncidents:
          incOv?.active_incidents ?? analytics?.incidents?.total_active_incidents ?? prev.activeIncidents,
        clearedIncidents: incOv?.cleared_incidents ?? prev.clearedIncidents,
        criticalIncidents: incOv?.critical_incidents ?? prev.criticalIncidents,
        highIncidents: incOv?.high_severity_incidents ?? prev.highIncidents,
        actionsTotal: actionStats ? (actionStats.proposed_actions + actionStats.approved_actions + actionStats.verified_actions) : prev.actionsTotal,
        pendingApprovals: actionStats?.proposed_actions ?? prev.pendingApprovals,
        verifiedActions: actionStats?.verified_actions ?? prev.verifiedActions,
        fuelAvgL100: fuelStats?.fleet_average_consumption_l_per_100km != null
          ? `${fuelStats.fleet_average_consumption_l_per_100km} L/100km`
          : prev.fuelAvgL100,
        fuelAlerts: fuelStats?.active_theft_alerts_count ?? prev.fuelAlerts,
        tyreCompliance: tyreStats?.compliant_tyres_percentage != null
          ? `${tyreStats.compliant_tyres_percentage}%`
          : prev.tyreCompliance,
        tyreAlerts: tyreStats?.active_puncture_alerts_count ?? prev.tyreAlerts,
        telemetryEps: Math.round(telStatus?.metrics?.messages_persisted_per_sec ?? 0),
        lastUpdated: anySuccess ? new Date().toLocaleTimeString() : prev.lastUpdated,
        loading: false,
        error: anySuccess ? null : 'Unable to reach FleetForge backend APIs.',
      }));
    };
    loadLiveOverview();
    const timer = setInterval(loadLiveOverview, 3000);
    const unsubscribe = subscribeToIncidentUpdates(
      () => {
        loadLiveOverview();
      },
      (wsStatus) => {
        if (mounted) setLiveOverview((prev) => ({ ...prev, wsStatus }));
      }
    );
    return () => {
      mounted = false;
      clearInterval(timer);
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!hasSessionOverviewEntered) {
      const timer = setTimeout(() => {
        hasSessionOverviewEntered = true;
        setIsInitialEntrance(false);
      }, 2200);
      return () => clearTimeout(timer);
    }
  }, []);

  return (
    <div className="min-h-screen w-full bg-[#E5E6EA] flex flex-col lg:flex-row font-sans antialiased text-[#111113] overflow-x-hidden">

      {/* 
        1. LEFT SIDEBAR:
        Separate vertical navigation rail extending full application height,
        sitting completely outside the rounded main dashboard content panel.
      */}
      <Sidebar
        activeNav={activeNav}
        onNavigate={setActiveNav}
        onBackToLanding={onBackToLanding}
      />

      {/* 
        2. MAIN DASHBOARD CONTENT AREA:
        Placed to the right of the sidebar, containing the independent white rounded panel.
        Expanded to utilize almost the entire available viewport with minimal outer margin.
      */}
      <div className="flex-1 min-w-0 p-1.5 sm:p-2 lg:p-2.5 flex flex-col">

        {/* Independent Rounded Main Content Panel: owns its rounded surface, border, shadow, and clipping */}
        <div className="w-full flex-1 bg-white rounded-[20px] sm:rounded-[24px] lg:rounded-[26px] border border-neutral-300/80 shadow-[0_15px_45px_-12px_rgba(0,0,0,0.06),0_2px_6px_rgba(0,0,0,0.03)] overflow-hidden flex flex-col">

          {/* Dynamic Page Views */}
          {activeNav === 'agents' && <AiAgentsPage onNavigate={(p) => setActiveNav(p as any)} />}
          {activeNav === 'dispatch' && (
            <DispatchPage
              onNavigate={(p) => setActiveNav(p as any)}
              onSelectShipment={(id) => setSelectedShipmentIdForDetail(id)}
              onOpenShipmentDetail={(id) => {
                setSelectedShipmentIdForDetail(id);
                setActiveNav('shipments');
              }}
            />
          )}
          {activeNav === 'shipments' && (
            <ShipmentsPage
              onNavigate={(p) => setActiveNav(p as any)}
              initialShipmentId={selectedShipmentIdForDetail}
            />
          )}
          {activeNav === 'exceptions' && <ExceptionsPage onNavigate={(p) => setActiveNav(p as any)} />}
          {activeNav === 'tracking' && <LiveTrackingPage onNavigate={(p) => setActiveNav(p as any)} />}
          {activeNav === 'vehicles' && <VehiclesPage onNavigate={(p) => setActiveNav(p as any)} />}
          {activeNav === 'settings' && <SettingsPage onNavigate={(p) => setActiveNav(p as any)} />}
          {activeNav === 'routes' && <RouteOptimizationPage onNavigate={(p) => setActiveNav(p as any)} />}
          {activeNav === 'new-shipment' && <NewShipmentPage onNavigate={(p) => setActiveNav(p as any)} />}
          {activeNav === 'messages' && <InboxPage onNavigate={(p) => setActiveNav(p as any)} />}

          {/* ================================================================
              MAIN OVERVIEW DASHBOARD CONTENT AREA
             ================================================================ */}
          {activeNav === 'overview' && (
            <main className="flex-1 min-w-0 flex flex-col p-3 sm:p-3.5 lg:p-4 overflow-y-auto bg-white">
              <div className="w-full mx-auto flex flex-col justify-between min-h-full">
                {/* TOP HEADER: GREETING & CONTROLS */}
                <motion.header
                  initial={isInitialEntrance ? { opacity: 0, y: 8 } : false}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.5, delay: 0.05, ease: EASE_PREMIUM }}
                  className="flex flex-col md:flex-row items-start md:items-center justify-between gap-2.5 pb-1"
                >
                  <div>
                    <div className="text-[10px] font-mono tracking-wider uppercase text-neutral-400 font-semibold">
                      SATURDAY, OCTOBER 3 • 11:58 AM PT
                    </div>
                    <h1 className="text-2xl sm:text-[26px] font-medium tracking-tight text-[#111113] mt-0.5 leading-tight">
                      Good morning, Sarah
                    </h1>
                    <p className="text-xs text-neutral-500 mt-0.5">
                      Here's what needs your attention across today's operation.
                    </p>
                  </div>

                  {/* Header Right Controls */}
                  <motion.div
                    initial={isInitialEntrance ? { opacity: 0, x: 8 } : false}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ duration: 0.5, delay: 0.12, ease: EASE_PREMIUM }}
                    className="flex items-center flex-wrap gap-2"
                  >
                    {/* Search Bar with ⌘K */}
                    <div className="relative flex items-center bg-[#ECEEF1] rounded-full pl-3 pr-2.5 py-1.5 text-xs text-[#111113] w-48 sm:w-52">
                      <Search className="w-3.5 h-3.5 text-neutral-400 mr-2 pointer-events-none" />
                      <input
                        type="text"
                        placeholder="Search shipments, drivers..."
                        className="bg-transparent border-none outline-none text-xs text-[#111113] placeholder-neutral-400 w-full"
                      />
                      <span className="text-[9.5px] font-mono text-neutral-400 pointer-events-none select-none pl-1">
                        ⌘K
                      </span>
                    </div>

                    {/* Monitoring Pill */}
                    <div className="flex items-center gap-1.5 bg-white border border-neutral-200/80 rounded-full px-3 py-1.5 shadow-xs text-xs select-none">
                      <div className="w-4 h-4 rounded-full bg-[#0F1026] flex items-center justify-center text-[#6C3BFF]">
                        <Sparkles className="w-2.5 h-2.5 fill-[#6C3BFF]" />
                      </div>
                      <span className="text-neutral-700 text-[11px] font-medium">
                        Monitoring {liveOverview.loading ? '...' : liveOverview.fleetTotal}
                      </span>
                      <span className="text-neutral-300">|</span>
                      <button
                        onClick={() => setActiveNav('dispatch')}
                        className="text-[#6C3BFF] text-[11px] font-semibold hover:underline cursor-pointer"
                      >
                        {liveOverview.pendingApprovals} approvals
                      </button>
                    </div>

                    {/* + New Shipment Button */}
                    <button
                      onClick={() => setActiveNav('shipments')}
                      className="flex items-center gap-1.5 bg-[#6C3BFF] hover:bg-[#5828E8] text-white text-xs font-semibold px-3.5 py-1.5 rounded-full shadow-xs shadow-[#6C3BFF]/25 transition-all cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>New shipment</span>
                    </button>

                    {/* Notifications Circle Button */}
                    <button
                      onClick={() => setActiveNav('exceptions')}
                      className="relative w-8 h-8 rounded-full border border-neutral-200/80 bg-white flex items-center justify-center text-neutral-700 hover:bg-neutral-50 transition-colors cursor-pointer shadow-xs"
                    >
                      <Bell className="w-4 h-4" />
                      <span className="absolute -top-1 -right-0.5 bg-[#F0484A] text-white text-[8px] font-bold rounded-full w-3.5 h-3.5 flex items-center justify-center shadow-xs">
                        {liveOverview.activeIncidents}
                      </span>
                    </button>

                    {/* Help Circle Button */}
                    <button className="w-8 h-8 rounded-full border border-neutral-200/80 bg-white flex items-center justify-center text-neutral-700 hover:bg-neutral-50 transition-colors cursor-pointer shadow-xs">
                      <HelpCircle className="w-4 h-4" />
                    </button>
                  </motion.div>
                </motion.header>

                {/* ================================================================
                3. METRIC SUMMARY ROW (6 KPI STATS)
               ================================================================ */}
                <motion.section
                  aria-label="Key Operational Metrics"
                  initial={isInitialEntrance ? { opacity: 0, y: 10 } : false}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.5, delay: 0.1, ease: EASE_PREMIUM }}
                  className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 border-y border-neutral-200/60 py-1.5 my-0.5 gap-2 select-none"
                >

                  {/* 1. ACTIVE SHIPMENTS */}
                  <motion.div
                    initial={isInitialEntrance ? { opacity: 0, y: 8 } : false}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.45, delay: 0.12, ease: EASE_PREMIUM }}
                    className="pr-2 xl:border-r border-neutral-200/60"
                  >
                    <div className="text-[9.5px] font-mono uppercase tracking-wider text-neutral-400 font-medium">
                      ACTIVE SHIPMENTS
                    </div>
                    <div className="flex items-baseline gap-2 mt-0.5">
                      <span className="text-2xl sm:text-[28px] font-medium tracking-tight text-[#111113]">
                        <CountUpNumber value={liveOverview.fleetTotal} duration={0.8} delay={isInitialEntrance ? 0.15 : 0} animate={isInitialEntrance} />
                      </span>
                      <motion.span
                        initial={isInitialEntrance ? { opacity: 0, scale: 0.7 } : false}
                        animate={{ opacity: 1, scale: 1 }}
                        transition={{ delay: isInitialEntrance ? 0.45 : 0, duration: 0.35, ease: EASE_PREMIUM }}
                        className="bg-[#C4F03A] text-[#111113] font-bold text-[9px] px-1.5 py-0.5 rounded-full"
                      >
                        {liveOverview.telemetryEps} EPS
                      </motion.span>
                    </div>
                    <div className="text-[10px] text-neutral-400 mt-0.5">
                      live Kafka fleet
                    </div>
                  </motion.div>

                  {/* 2. IN TRANSIT */}
                  <motion.div
                    initial={isInitialEntrance ? { opacity: 0, y: 8 } : false}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.45, delay: 0.18, ease: EASE_PREMIUM }}
                    className="pr-2 xl:border-r border-neutral-200/60"
                  >
                    <div className="text-[9.5px] font-mono uppercase tracking-wider text-neutral-400 font-medium">
                      IN TRANSIT
                    </div>
                    <div className="flex items-baseline gap-2 mt-0.5">
                      <span className="text-2xl sm:text-[28px] font-medium tracking-tight text-[#111113]">
                        <CountUpNumber value={liveOverview.moving} duration={0.8} delay={isInitialEntrance ? 0.2 : 0} animate={isInitialEntrance} />
                      </span>
                      <motion.span
                        initial={isInitialEntrance ? { opacity: 0, scale: 0.7 } : false}
                        animate={{ opacity: 1, scale: 1 }}
                        transition={{ delay: isInitialEntrance ? 0.5 : 0, duration: 0.35, ease: EASE_PREMIUM }}
                        className="bg-[#E5E7EB] text-neutral-600 font-semibold text-[9px] px-1.5 py-0.5 rounded-full"
                      >
                        {liveOverview.fleetTotal > 0 ? `${Math.round((liveOverview.moving / liveOverview.fleetTotal) * 100)}%` : '0%'}
                      </motion.span>
                    </div>
                    <div className="text-[10px] text-neutral-400 mt-0.5">
                      {liveOverview.stopped} vehicles stopped
                    </div>
                  </motion.div>

                  {/* 3. VERIFIED ACTIONS */}
                  <motion.div
                    initial={isInitialEntrance ? { opacity: 0, y: 8 } : false}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.45, delay: 0.24, ease: EASE_PREMIUM }}
                    className="pr-2 xl:border-r border-neutral-200/60"
                  >
                    <div className="text-[9.5px] font-mono uppercase tracking-wider text-neutral-400 font-medium">
                      VERIFIED ACTIONS
                    </div>
                    <div className="flex items-baseline gap-2 mt-0.5">
                      <span className="text-2xl sm:text-[28px] font-medium tracking-tight text-[#111113]">
                        <CountUpNumber value={liveOverview.verifiedActions} duration={0.8} delay={isInitialEntrance ? 0.25 : 0} animate={isInitialEntrance} />
                      </span>
                      <motion.span
                        initial={isInitialEntrance ? { opacity: 0, scale: 0.7 } : false}
                        animate={{ opacity: 1, scale: 1 }}
                        transition={{ delay: isInitialEntrance ? 0.55 : 0, duration: 0.35, ease: EASE_PREMIUM }}
                        className="bg-[#C4F03A] text-[#111113] font-bold text-[9px] px-1.5 py-0.5 rounded-full"
                      >
                        {liveOverview.actionsTotal} total
                      </motion.span>
                    </div>
                    <div className="text-[10px] text-neutral-400 mt-0.5">
                      Fuel avg {liveOverview.fuelAvgL100}
                    </div>
                  </motion.div>

                  {/* 4. STOPPED / DELAYED */}
                  <motion.div
                    initial={isInitialEntrance ? { opacity: 0, y: 8 } : false}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.45, delay: 0.3, ease: EASE_PREMIUM }}
                    className="pr-2 xl:border-r border-neutral-200/60"
                  >
                    <div className="text-[9.5px] font-mono uppercase tracking-wider text-neutral-400 font-medium">
                      STOPPED
                    </div>
                    <div className="flex items-baseline gap-2 mt-0.5">
                      <span className="text-2xl sm:text-[28px] font-medium tracking-tight text-[#111113]">
                        <CountUpNumber value={liveOverview.stopped} duration={0.8} delay={isInitialEntrance ? 0.3 : 0} animate={isInitialEntrance} />
                      </span>
                      <motion.span
                        initial={isInitialEntrance ? { opacity: 0, scale: 0.7 } : false}
                        animate={{ opacity: 1, scale: 1 }}
                        transition={{ delay: isInitialEntrance ? 0.6 : 0, duration: 0.35, ease: EASE_PREMIUM }}
                        className="bg-[#FEE2E2] text-[#F0484A] font-bold text-[9px] px-1.5 py-0.5 rounded-full"
                      >
                        {liveOverview.fuelAlerts} fuel alerts
                      </motion.span>
                    </div>
                    <div className="text-[10px] text-neutral-400 mt-0.5">
                      Tyres {liveOverview.tyreCompliance} compliant
                    </div>
                  </motion.div>

                  {/* 5. AT RISK */}
                  <motion.div
                    initial={isInitialEntrance ? { opacity: 0, y: 8 } : false}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.45, delay: 0.36, ease: EASE_PREMIUM }}
                    className="pr-2 xl:border-r border-neutral-200/60"
                  >
                    <div className="text-[9.5px] font-mono uppercase tracking-wider text-neutral-400 font-medium">
                      AT RISK
                    </div>
                    <div className="flex items-baseline gap-2 mt-0.5">
                      <span className="text-2xl sm:text-[28px] font-medium tracking-tight text-[#111113]">
                        <CountUpNumber value={liveOverview.highRisk} duration={0.8} delay={isInitialEntrance ? 0.35 : 0} animate={isInitialEntrance} />
                      </span>
                      <motion.span
                        initial={isInitialEntrance ? { opacity: 0, scale: 0.7 } : false}
                        animate={{ opacity: 1, scale: 1 }}
                        transition={{ delay: isInitialEntrance ? 0.65 : 0, duration: 0.35, ease: EASE_PREMIUM }}
                        className="bg-[#6C3BFF] text-white font-semibold text-[9px] px-2 py-0.5 rounded-full shadow-xs"
                      >
                        AI watching
                      </motion.span>
                    </div>
                    <div className="text-[10px] text-neutral-400 mt-0.5">
                      {liveOverview.tyreAlerts} tyre alerts
                    </div>
                  </motion.div>

                  {/* 6. EXCEPTIONS */}
                  <motion.div
                    initial={isInitialEntrance ? { opacity: 0, y: 8 } : false}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.45, delay: 0.42, ease: EASE_PREMIUM }}
                  >
                    <div className="text-[9.5px] font-mono uppercase tracking-wider text-neutral-400 font-medium">
                      EXCEPTIONS
                    </div>
                    <div className="flex items-baseline gap-2 mt-0.5">
                      <span className="text-2xl sm:text-[28px] font-medium tracking-tight text-[#111113]">
                        <CountUpNumber value={liveOverview.activeIncidents} duration={0.8} delay={isInitialEntrance ? 0.4 : 0} animate={isInitialEntrance} />
                      </span>
                      <motion.span
                        initial={isInitialEntrance ? { opacity: 0, scale: 0.7 } : false}
                        animate={{ opacity: 1, scale: 1 }}
                        transition={{ delay: isInitialEntrance ? 0.7 : 0, duration: 0.35, ease: EASE_PREMIUM }}
                        className="bg-[#FEE2E2] text-[#F0484A] font-bold text-[9px] px-1.5 py-0.5 rounded-full"
                      >
                        {liveOverview.criticalIncidents} critical
                      </motion.span>
                    </div>
                    <div className="text-[10px] text-neutral-400 mt-0.5">
                      {liveOverview.highIncidents} high • {liveOverview.clearedIncidents} cleared
                    </div>
                  </motion.div>

                </motion.section>

                {/* ================================================================
                4. MIDDLE ROW: OAKLAND -> SACRAMENTO (LEFT) + OPERATIONS BRIEF (RIGHT)
               ================================================================ */}
                <div className="grid grid-cols-1 xl:grid-cols-12 gap-3.5 my-1.5">

                  {/* -------------------------------------------------------------
                  LEFT MAJOR CARD: OAKLAND -> SACRAMENTO ROUTE & TRUCK
                 ------------------------------------------------------------- */}
                  <motion.div
                    initial={isInitialEntrance ? { opacity: 0, y: 14 } : false}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.6, delay: 0.22, ease: EASE_PREMIUM }}
                    className="xl:col-span-8 bg-white border border-neutral-200/80 rounded-2xl p-4 sm:p-4.5 pb-2.5 sm:pb-3 shadow-sm flex flex-col justify-between relative"
                  >

                    {/* Card Header Row */}
                    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5">
                      <div>
                        <div className="inline-flex items-center gap-1.5 bg-[#0F1026] text-[#A78BFA] text-[9.5px] font-mono font-bold px-2 py-0.5 rounded-full mb-1">
                          <Sparkles className="w-2.5 h-2.5 fill-[#A78BFA]" />
                          <span>ROUTE AGENT FLAGGED • 26 MIN AGO</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <h2 className="text-base sm:text-lg font-bold tracking-tight text-[#111113]">
                            Bengaluru → Hyderabad
                          </h2>
                          <span className="inline-flex items-center gap-1 bg-[#FFF8E6] text-[#B45309] border border-[#FDE68A] text-[10px] font-semibold px-2 py-0.2 rounded-full">
                            <AlertTriangle className="w-2.5 h-2.5 text-amber-600" />
                            <span>At Risk</span>
                          </span>
                        </div>
                        <div className="text-[10.5px] text-neutral-400 mt-0.5">
                          SHP-IN-104 • Reliance Retail • 18 pallets
                        </div>
                      </div>

                      {/* Top Right Delivery Window Metrics */}
                      <motion.div
                        initial={isInitialEntrance ? { opacity: 0, y: 6 } : false}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: isInitialEntrance ? 0.35 : 0, duration: 0.45, ease: EASE_PREMIUM }}
                        className="flex items-center gap-6 sm:gap-7 px-1 py-1"
                      >
                        <div>
                          <div className="text-[10px] font-mono uppercase tracking-wider text-neutral-400 font-semibold mb-0.5">WINDOW</div>
                          <div className="text-[17px] sm:text-[18px] font-medium tracking-tight text-[#111113]">15:00–16:30</div>
                        </div>
                        <div>
                          <div className="text-[10px] font-mono uppercase tracking-wider text-neutral-400 font-semibold mb-0.5">ETA NOW</div>
                          <div className="text-[20px] sm:text-[21px] font-semibold tracking-tight text-[#F0484A] leading-none">17:12</div>
                          <div className="text-[10px] font-medium text-[#F0484A] mt-1">+42 min vs plan</div>
                        </div>
                        <div>
                          <div className="text-[10px] font-mono uppercase tracking-wider text-neutral-400 font-semibold mb-0.5">WITH DETOUR</div>
                          <div className="text-[20px] sm:text-[21px] font-semibold tracking-tight text-[#6C3BFF] leading-none">16:18</div>
                          <div className="text-[10px] font-medium text-[#6C3BFF] mt-1">inside window</div>
                        </div>
                      </motion.div>
                    </div>

                    {/* Truck Hero Showcase (Dominant Truck Asset + Scale 0.94 -> 1 Entrance) */}
                    <div className="relative w-[920px] max-w-full mx-auto h-[255px] select-none my-0.5">

                      {/* Driver Info Top Left */}
                      <motion.div
                        initial={isInitialEntrance ? { opacity: 0, x: -8 } : false}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: isInitialEntrance ? 0.38 : 0, duration: 0.4, ease: EASE_PREMIUM }}
                        className="absolute top-[2px] left-[10px] z-10 flex items-center gap-2"
                      >
                        <img
                          src="/avatar-marcus.png"
                          alt="Marcus Johnson"
                          className="w-7 h-7 rounded-full object-cover border border-neutral-200 shadow-xs"
                        />
                        <div>
                          <div className="text-[11.5px] font-bold text-[#111113]">Suresh Patel</div>
                          <div className="text-[9.5px] text-neutral-400">FF-104 • 5h 40m on duty</div>
                        </div>
                      </motion.div>

                      {/* Callout Box 1: SPEED (15% larger container) */}
                      <motion.div
                        initial={isInitialEntrance ? { opacity: 0, scale: 0.92, x: -6 } : false}
                        animate={{ opacity: 1, scale: 1, x: 0 }}
                        transition={{ delay: isInitialEntrance ? 0.48 : 0, duration: 0.4, ease: EASE_PREMIUM }}
                        className="absolute top-[40px] left-[10px] z-10 w-[172px]"
                      >
                        <div className="bg-white/95 backdrop-blur-xs border border-neutral-200/90 rounded-xl px-3.5 py-2.5 shadow-xs text-left whitespace-nowrap">
                          <div className="text-[9px] font-mono uppercase text-neutral-400 font-semibold tracking-wider">SPEED</div>
                          <div className="text-[12px] font-bold text-[#111113] flex items-center gap-1 mt-0.5">
                            <span>58 km/h</span>
                            <span className="text-[#2563EB] font-medium text-[10.5px]">• ↓18% on NH-44</span>
                          </div>
                        </div>
                      </motion.div>

                      {/* Callout Box 2: FUEL • RANGE (15% larger container) */}
                      <motion.div
                        initial={isInitialEntrance ? { opacity: 0, scale: 0.92, x: -6 } : false}
                        animate={{ opacity: 1, scale: 1, x: 0 }}
                        transition={{ delay: isInitialEntrance ? 0.54 : 0, duration: 0.4, ease: EASE_PREMIUM }}
                        className="absolute top-[115px] left-[10px] z-10 w-[145px]"
                      >
                        <div className="bg-white/95 backdrop-blur-xs border border-neutral-200/90 rounded-xl px-3.5 py-2.5 shadow-xs text-left whitespace-nowrap">
                          <div className="text-[9px] font-mono uppercase text-neutral-400 font-semibold tracking-wider">FUEL • RANGE</div>
                          <div className="text-[12px] font-bold text-[#111113] mt-0.5">
                            72% • 540 km
                          </div>
                        </div>
                      </motion.div>

                      {/* Callout Box 3: REEFER (Upper Right of Trailer - 15% larger container) */}
                      <motion.div
                        initial={isInitialEntrance ? { opacity: 0, scale: 0.92, x: 6 } : false}
                        animate={{ opacity: 1, scale: 1, x: 0 }}
                        transition={{ delay: isInitialEntrance ? 0.6 : 0, duration: 0.4, ease: EASE_PREMIUM }}
                        className="absolute top-[4px] left-[595px] z-10 min-w-[145px]"
                      >
                        <div className="bg-white/95 backdrop-blur-xs border border-neutral-200/90 rounded-xl px-3.5 py-2.5 shadow-xs text-left whitespace-nowrap">
                          <div className="text-[9px] font-mono uppercase text-neutral-400 font-semibold tracking-wider">REEFER</div>
                          <div className="text-[12px] font-bold text-[#111113] mt-0.5">
                            4.2°C • set 4°C
                          </div>
                        </div>
                      </motion.div>

                      {/* Callout Box 4: LOAD (Middle/Lower Right of Trailer - 15% larger container) */}
                      <motion.div
                        initial={isInitialEntrance ? { opacity: 0, scale: 0.92, x: 6 } : false}
                        animate={{ opacity: 1, scale: 1, x: 0 }}
                        transition={{ delay: isInitialEntrance ? 0.66 : 0, duration: 0.4, ease: EASE_PREMIUM }}
                        className="absolute top-[115px] left-[715px] z-10 min-w-[185px]"
                      >
                        <div className="bg-white/95 backdrop-blur-xs border border-neutral-200/90 rounded-xl px-3.5 py-2.5 shadow-xs text-left whitespace-nowrap">
                          <div className="text-[9px] font-mono uppercase text-neutral-400 font-semibold tracking-wider">LOAD</div>
                          <div className="text-[12px] font-bold text-[#111113] mt-0.5">
                            18 / 26 pallets • 11,480 lb
                          </div>
                        </div>
                      </motion.div>

                      {/* Dominant Semi Truck Asset (+10% size increase: 845px x 258px) with Scale 0.94 -> 1 Entrance */}
                      <motion.div
                        initial={isInitialEntrance ? { opacity: 0, scale: 0.94 } : false}
                        animate={{ opacity: 1, scale: 1 }}
                        transition={{ duration: 0.65, delay: isInitialEntrance ? 0.3 : 0, ease: EASE_PREMIUM }}
                        className="absolute left-[75px] top-[2px] w-[845px] h-[258px] flex items-center justify-center pointer-events-none"
                      >
                        <img
                          src="/dashboard-truck.png"
                          alt="Commercial Semi Truck SF-48291"
                          className="w-full h-full object-contain select-none drop-shadow-xs"
                        />
                      </motion.div>

                      {/* SVG Connecting Lines & High-Touch Locator Elements (ALL DOTS SOLID BLACK) */}
                      <svg className="absolute inset-0 w-[920px] h-[255px] pointer-events-none" viewBox="0 0 920 255" fill="none">
                        {/* Line 1: Speed box to cab front grille emblem */}
                        <motion.path
                          initial={isInitialEntrance ? { opacity: 0 } : false}
                          animate={{ opacity: 1 }}
                          transition={{ delay: isInitialEntrance ? 0.5 : 0, duration: 0.35 }}
                          d="M 182 72 L 372 165"
                          stroke="#CBD5E1"
                          strokeWidth="1.3"
                        />
                        {/* Solid Black Dot on Front Grille Emblem */}
                        <circle cx="372" cy="165" r="3.5" fill="#111113" />

                        {/* Line 2: Fuel box to fuel tank underneath cab */}
                        <motion.g
                          initial={isInitialEntrance ? { opacity: 0 } : false}
                          animate={{ opacity: 1 }}
                          transition={{ delay: isInitialEntrance ? 0.56 : 0, duration: 0.35 }}
                        >
                          <path d="M 155 142 L 422 205" stroke="#CBD5E1" strokeWidth="1.3" />
                          <circle cx="422" cy="205" r="3.5" fill="#111113" />
                        </motion.g>

                        {/* Dot & Line 3: Reefer black dot on trailer wall and angled connector */}
                        <motion.g
                          initial={isInitialEntrance ? { opacity: 0 } : false}
                          animate={{ opacity: 1 }}
                          transition={{ delay: isInitialEntrance ? 0.62 : 0, duration: 0.35 }}
                        >
                          <circle cx="522" cy="95" r="3.5" fill="#111113" />
                          <path d="M 522 95 L 575 30 L 595 30" stroke="#CBD5E1" strokeWidth="1.3" />
                        </motion.g>

                        {/* Dot & Line 4: Load black dot on center trailer and horizontal connector */}
                        <motion.g
                          initial={isInitialEntrance ? { opacity: 0 } : false}
                          animate={{ opacity: 1 }}
                          transition={{ delay: isInitialEntrance ? 0.68 : 0, duration: 0.35 }}
                        >
                          <circle cx="630" cy="142" r="3.5" fill="#111113" />
                          <path d="M 630 142 L 715 142" stroke="#CBD5E1" strokeWidth="1.3" />
                        </motion.g>
                      </svg>

                    </div>

                    {/* Bottom Route Diagram: Animated progressive draw */}
                    <div className="border-t border-neutral-100 pt-7 pb-1 mt-0.5">
                      <div className="relative w-full max-w-[680px] mx-auto h-[42px]">

                        {/* Track Base Lines with Progressive Wipe */}
                        <motion.div
                          initial={isInitialEntrance ? { scaleX: 0 } : false}
                          animate={{ scaleX: 1 }}
                          transition={{ delay: isInitialEntrance ? 0.6 : 0, duration: 0.65, ease: EASE_PREMIUM }}
                          style={{ transformOrigin: 'left' }}
                          className="relative h-[2.5px] w-full bg-neutral-200 rounded-full"
                        >
                          {/* Covered segment (black) */}
                          <div className="absolute left-0 w-[30%] h-[2.5px] bg-[#111113]" />

                          {/* Congested segment (red) */}
                          <div className="absolute left-[30%] w-[38%] h-[3.5px] -top-[0.5px] bg-[#F0484A] rounded-full shadow-xs" />
                        </motion.div>

                        {/* Detour Arc Overlay (above line) */}
                        <svg className="absolute left-[26%] w-[48%] h-12 -top-10 pointer-events-none" viewBox="0 0 200 60" fill="none">
                          <motion.path
                            initial={isInitialEntrance ? { opacity: 0 } : false}
                            animate={{ opacity: 1 }}
                            transition={{ delay: isInitialEntrance ? 0.8 : 0, duration: 0.45, ease: EASE_PREMIUM }}
                            d="M 5 48 C 50 2, 150 2, 195 48"
                            stroke="#6C3BFF"
                            strokeWidth="1.8"
                            strokeDasharray="3.5 3.5"
                          />
                        </svg>

                        {/* Floating Detour Pill */}
                        <motion.div
                          initial={isInitialEntrance ? { opacity: 0, y: -6, scale: 0.85 } : false}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          transition={{ delay: isInitialEntrance ? 0.88 : 0, duration: 0.35, ease: EASE_PREMIUM }}
                          className="absolute left-[50%] -top-11 -translate-x-1/2 z-10 bg-[#0F1026] text-white text-[9.5px] font-mono px-2.5 py-0.5 rounded-full shadow-md flex items-center gap-1.5 whitespace-nowrap"
                        >
                          <div className="w-1.5 h-1.5 rounded-full bg-[#6C3BFF]" />
                          <span>NH-167 detour</span>
                          <span className="text-neutral-400">•</span>
                          <span className="text-[#A78BFA] font-bold">-54 min</span>
                        </motion.div>

                        {/* Stop Markers & Labels (Popping in sequentially) */}
                        {/* Stop 1: Nelamangala DC */}
                        <motion.div
                          initial={isInitialEntrance ? { opacity: 0, scale: 0.8 } : false}
                          animate={{ opacity: 1, scale: 1 }}
                          transition={{ delay: isInitialEntrance ? 0.62 : 0, duration: 0.35, ease: EASE_PREMIUM }}
                          className="absolute left-0 -translate-x-1/2 -top-[5px] flex flex-col items-center"
                        >
                          <div className="w-2.5 h-2.5 rounded-full bg-[#111113] ring-4 ring-white" />
                          <span className="text-[10px] font-bold text-[#111113] mt-1.5 whitespace-nowrap">Nelamangala DC</span>
                          <span className="text-[8.5px] text-neutral-400">09:30</span>
                        </motion.div>

                        {/* Stop 2: Anantapur */}
                        <motion.div
                          initial={isInitialEntrance ? { opacity: 0, scale: 0.8 } : false}
                          animate={{ opacity: 1, scale: 1 }}
                          transition={{ delay: isInitialEntrance ? 0.7 : 0, duration: 0.35, ease: EASE_PREMIUM }}
                          className="absolute left-[20%] -translate-x-1/2 -top-[5px] flex flex-col items-center"
                        >
                          <div className="w-2.5 h-2.5 rounded-full bg-[#111113] ring-4 ring-white" />
                          <span className="text-[10px] font-bold text-[#111113] mt-1.5 whitespace-nowrap">Anantapur</span>
                          <span className="text-[8.5px] text-neutral-400">12:15</span>
                        </motion.div>

                        {/* Current Vehicle Icon at 30% */}
                        <motion.div
                          initial={isInitialEntrance ? { opacity: 0, scale: 0.7 } : false}
                          animate={{ opacity: 1, scale: 1 }}
                          transition={{ delay: isInitialEntrance ? 0.76 : 0, duration: 0.4, ease: EASE_PREMIUM }}
                          className="absolute left-[30%] -translate-x-1/2 -top-[11px] w-6 h-6 rounded-full bg-[#111113] text-white flex items-center justify-center shadow-md z-20 ring-3 ring-white"
                        >
                          <Truck className="w-3.5 h-3.5" />
                        </motion.div>

                        {/* Kurnool Delay Info Under Congested Segment */}
                        <motion.div
                          initial={isInitialEntrance ? { opacity: 0, y: 4 } : false}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ delay: isInitialEntrance ? 0.82 : 0, duration: 0.35, ease: EASE_PREMIUM }}
                          className="absolute left-[49%] -translate-x-1/2 top-2 flex flex-col items-center"
                        >
                          <span className="text-[10px] font-semibold text-[#111113] whitespace-nowrap">NH-44 • Kurnool</span>
                          <span className="text-[8.5px] font-bold text-[#F0484A] mt-0.5">-18% speed</span>
                        </motion.div>

                        {/* Stop 3: Jadcherla */}
                        <motion.div
                          initial={isInitialEntrance ? { opacity: 0, scale: 0.8 } : false}
                          animate={{ opacity: 1, scale: 1 }}
                          transition={{ delay: isInitialEntrance ? 0.9 : 0, duration: 0.35, ease: EASE_PREMIUM }}
                          className="absolute left-[68%] -translate-x-1/2 -top-[5px] flex flex-col items-center"
                        >
                          <div className="w-2.5 h-2.5 rounded-full bg-neutral-400 ring-4 ring-white" />
                          <span className="text-[10px] text-neutral-600 mt-1.5 whitespace-nowrap">Jadcherla</span>
                          <span className="text-[8.5px] text-neutral-400">15:10</span>
                        </motion.div>

                        {/* Stop 4: Shamshabad • Hyd */}
                        <motion.div
                          initial={isInitialEntrance ? { opacity: 0, scale: 0.8 } : false}
                          animate={{ opacity: 1, scale: 1 }}
                          transition={{ delay: isInitialEntrance ? 0.96 : 0, duration: 0.35, ease: EASE_PREMIUM }}
                          className="absolute right-0 translate-x-1/2 -top-[6px] flex flex-col items-center"
                        >
                          <div className="w-3 h-3 rounded-full border-2 border-[#111113] bg-white ring-4 ring-white" />
                          <span className="text-[10px] font-bold text-[#111113] mt-1.5 whitespace-nowrap">Shamshabad • Hyd</span>
                          <span className="text-[8.5px] font-bold text-[#F0484A]">ETA 17:12</span>
                        </motion.div>

                      </div>
                    </div>

                  </motion.div>

                  {/* -------------------------------------------------------------
                  RIGHT CARD: OPERATIONS BRIEF (SLIDE IN FROM RIGHT)
                 ------------------------------------------------------------- */}
                  <motion.div
                    initial={isInitialEntrance ? { opacity: 0, x: 16 } : false}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ duration: 0.6, delay: 0.28, ease: EASE_PREMIUM }}
                    className="xl:col-span-4 bg-[#F8F7FF] border border-[#E8E4FF] rounded-2xl p-5 shadow-sm flex flex-col justify-between"
                  >

                    <div>
                      {/* Header */}
                      <motion.div
                        initial={isInitialEntrance ? { opacity: 0, y: 6 } : false}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: isInitialEntrance ? 0.36 : 0, duration: 0.4 }}
                        className="flex items-center justify-between pb-2"
                      >
                        <div className="flex items-center gap-2">
                          <div className="w-5 h-5 rounded-full bg-[#0F1026] flex items-center justify-center text-[#6C3BFF]">
                            <Sparkles className="w-2.5 h-2.5 fill-[#6C3BFF]" />
                          </div>
                          <div>
                            <div className="text-[13px] font-bold text-[#111113]">Operations brief</div>
                            <div className="text-[9px] font-mono uppercase text-[#6C3BFF] font-semibold">
                              6 AGENTS • 92% CONFIDENCE • 11:56
                            </div>
                          </div>
                        </div>
                        <button className="text-neutral-400 hover:text-neutral-600 cursor-pointer">
                          <MoreHorizontal className="w-4 h-4" />
                        </button>
                      </motion.div>

                      {/* Primary Alert Headline */}
                      <motion.h3
                        initial={isInitialEntrance ? { opacity: 0, y: 6 } : false}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: isInitialEntrance ? 0.42 : 0, duration: 0.4 }}
                        className="text-[12.5px] font-normal leading-snug text-[#111113] mt-1"
                      >
                        {liveOverview.highRisk} vehicles at high risk across {liveOverview.fleetTotal} active units. {liveOverview.activeIncidents} open incidents require attention.
                      </motion.h3>

                      {/* Section: WHY • CONTRIBUTING CAUSES */}
                      <div className="mt-3 pt-2.5 border-t border-purple-100/60">
                        <motion.div
                          initial={isInitialEntrance ? { opacity: 0 } : false}
                          animate={{ opacity: 1 }}
                          transition={{ delay: isInitialEntrance ? 0.48 : 0, duration: 0.35 }}
                          className="text-[9px] font-mono uppercase tracking-wider text-neutral-400 font-semibold mb-1.5"
                        >
                          WHY • CONTRIBUTING CAUSES
                        </motion.div>

                        <div className="space-y-1.5 text-xs">
                          {/* Cause 1 */}
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2 text-neutral-800">
                              <span className="font-mono text-[#6C3BFF] font-semibold text-xs">{String(liveOverview.activeIncidents).padStart(2, '0')}</span>
                              <span className="text-[11px]">Active fleet incidents & anomalies</span>
                            </div>
                            <div className="w-[70px] h-1.5 bg-[#EDE9FE] rounded-full overflow-hidden">
                              <motion.div
                                initial={isInitialEntrance ? { scaleX: 0 } : false}
                                animate={{ scaleX: 1 }}
                                transition={{ delay: isInitialEntrance ? 0.52 : 0, duration: 0.45, ease: EASE_PREMIUM }}
                                style={{ transformOrigin: 'left' }}
                                className="h-full bg-[#6C3BFF] rounded-full w-full"
                              />
                            </div>
                          </div>

                          {/* Cause 2 */}
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2 text-neutral-800">
                              <span className="font-mono text-[#6C3BFF] font-semibold text-xs">{String(liveOverview.pendingApprovals).padStart(2, '0')}</span>
                              <span className="text-[11px]">Pending dispatch approvals</span>
                            </div>
                            <div className="w-[70px] h-1.5 bg-[#EDE9FE] rounded-full overflow-hidden">
                              <motion.div
                                initial={isInitialEntrance ? { scaleX: 0 } : false}
                                animate={{ scaleX: 1 }}
                                transition={{ delay: isInitialEntrance ? 0.57 : 0, duration: 0.45, ease: EASE_PREMIUM }}
                                style={{ transformOrigin: 'left' }}
                                className="h-full bg-[#7C4DFF] rounded-full w-[71%]"
                              />
                            </div>
                          </div>

                          {/* Cause 3 */}
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2 text-neutral-800">
                              <span className="font-mono text-[#6C3BFF] font-semibold text-xs">{String(liveOverview.fuelAlerts).padStart(2, '0')}</span>
                              <span className="text-[11px]">Fuel efficiency & consumption alerts</span>
                            </div>
                            <div className="w-[70px] h-1.5 bg-[#EDE9FE] rounded-full overflow-hidden">
                              <motion.div
                                initial={isInitialEntrance ? { scaleX: 0 } : false}
                                animate={{ scaleX: 1 }}
                                transition={{ delay: isInitialEntrance ? 0.62 : 0, duration: 0.45, ease: EASE_PREMIUM }}
                                style={{ transformOrigin: 'left' }}
                                className="h-full bg-[#966FFF] rounded-full w-[57%]"
                              />
                            </div>
                          </div>

                          {/* Cause 4 */}
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2 text-neutral-800">
                              <span className="font-mono text-[#6C3BFF] font-semibold text-xs">{String(liveOverview.tyreAlerts).padStart(2, '0')}</span>
                              <span className="text-[11px]">Tyre pressure & compliance alerts</span>
                            </div>
                            <div className="w-[70px] h-1.5 bg-[#EDE9FE] rounded-full overflow-hidden">
                              <motion.div
                                initial={isInitialEntrance ? { scaleX: 0 } : false}
                                animate={{ scaleX: 1 }}
                                transition={{ delay: isInitialEntrance ? 0.67 : 0, duration: 0.45, ease: EASE_PREMIUM }}
                                style={{ transformOrigin: 'left' }}
                                className="h-full bg-[#C4B5FD] rounded-full w-[29%]"
                              />
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Section: PROPOSED • NEEDS YOUR APPROVAL */}
                      <div className="mt-3 pt-2.5 border-t border-purple-100/60">
                        <motion.div
                          initial={isInitialEntrance ? { opacity: 0 } : false}
                          animate={{ opacity: 1 }}
                          transition={{ delay: isInitialEntrance ? 0.72 : 0, duration: 0.35 }}
                          className="text-[9px] font-mono uppercase tracking-wider text-neutral-400 font-semibold mb-1.5"
                        >
                          PROPOSED • NEEDS YOUR APPROVAL
                        </motion.div>

                        <div className="space-y-1.5">
                          {/* Proposal 1 */}
                          <motion.button
                            initial={isInitialEntrance ? { opacity: 0, y: 6 } : false}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ delay: isInitialEntrance ? 0.76 : 0, duration: 0.35 }}
                            onClick={() => setSelectedAction('reroute')}
                            className={`w-full flex items-center justify-between p-2.5 rounded-xl border text-xs transition-all text-left cursor-pointer ${selectedAction === 'reroute'
                                ? 'border-[#6C3BFF] bg-white shadow-xs ring-1 ring-[#6C3BFF]/20'
                                : 'border-[#E8E4FF] hover:border-[#6C3BFF]/40 bg-white shadow-xs'
                              }`}
                          >
                            <div className="flex items-center gap-2 text-neutral-900">
                              <Navigation className="w-3.5 h-3.5 text-[#6C3BFF]" />
                              <span className="font-semibold text-[11px]">Reroute 5 drivers</span>
                            </div>
                            <div className="flex items-center gap-1.5 text-neutral-400 text-[10px]">
                              <span>saves 2h 40m</span>
                              <ChevronRight className="w-3.5 h-3.5" />
                            </div>
                          </motion.button>

                          {/* Proposal 2 */}
                          <motion.button
                            initial={isInitialEntrance ? { opacity: 0, y: 6 } : false}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ delay: isInitialEntrance ? 0.82 : 0, duration: 0.35 }}
                            onClick={() => setSelectedAction('reassign')}
                            className={`w-full flex items-center justify-between p-2.5 rounded-xl border text-xs transition-all text-left cursor-pointer ${selectedAction === 'reassign'
                                ? 'border-[#6C3BFF] bg-white shadow-xs ring-1 ring-[#6C3BFF]/20'
                                : 'border-[#E8E4FF] hover:border-[#6C3BFF]/40 bg-white shadow-xs'
                              }`}
                          >
                            <div className="flex items-center gap-2 text-neutral-900">
                              <Disc className="w-3.5 h-3.5 text-[#6C3BFF]" />
                              <span className="font-semibold text-[11px]">Reassign 3 shipments</span>
                            </div>
                            <div className="flex items-center gap-1.5 text-neutral-400 text-[10px]">
                              <span>clears conflicts</span>
                              <ChevronRight className="w-3.5 h-3.5" />
                            </div>
                          </motion.button>

                          {/* Proposal 3 */}
                          <motion.button
                            initial={isInitialEntrance ? { opacity: 0, y: 6 } : false}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ delay: isInitialEntrance ? 0.88 : 0, duration: 0.35 }}
                            onClick={() => setSelectedAction('notify')}
                            className={`w-full flex items-center justify-between p-2.5 rounded-xl border text-xs transition-all text-left cursor-pointer ${selectedAction === 'notify'
                                ? 'border-[#6C3BFF] bg-white shadow-xs ring-1 ring-[#6C3BFF]/20'
                                : 'border-[#E8E4FF] hover:border-[#6C3BFF]/40 bg-white shadow-xs'
                              }`}
                          >
                            <div className="flex items-center gap-2 text-neutral-900">
                              <Send className="w-3.5 h-3.5 text-[#6C3BFF]" />
                              <span className="font-semibold text-[11px]">Notify 4 customers</span>
                            </div>
                            <div className="flex items-center gap-1.5 text-neutral-400 text-[10px]">
                              <span>drafts ready</span>
                              <ChevronRight className="w-3.5 h-3.5" />
                            </div>
                          </motion.button>
                        </div>
                      </div>
                    </div>

                    {/* Bottom Actions */}
                    <motion.div
                      initial={isInitialEntrance ? { opacity: 0, y: 6 } : false}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: isInitialEntrance ? 0.94 : 0, duration: 0.35 }}
                      className="flex items-center gap-3 pt-3 border-t border-purple-100/60 mt-2.5"
                    >
                      <button
                        onClick={() => setActiveNav('dispatch')}
                        className="flex-1 flex items-center justify-center gap-1.5 bg-[#6C3BFF] hover:bg-[#5828E8] text-white text-[11.5px] font-semibold py-2 px-3 rounded-full shadow-xs shadow-[#6C3BFF]/25 transition-all cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Review recommendations</span>
                      </button>
                      <button
                        onClick={() => setActiveNav('dispatch')}
                        className="text-[11px] font-semibold text-neutral-600 hover:text-neutral-900 py-1 px-1.5 cursor-pointer"
                      >
                        View all activity
                      </button>
                    </motion.div>

                  </motion.div>

                </div>

                {/* ================================================================
                5. BOTTOM ROW: LIVE MAP (LEFT) + DISPATCH TIMELINE GANTT (RIGHT)
               ================================================================ */}
                <div className="grid grid-cols-1 xl:grid-cols-12 gap-3.5">

                  {/* -------------------------------------------------------------
                  BOTTOM-LEFT CARD: LIVE NETWORK MAP (ENLARGED)
                 ------------------------------------------------------------- */}
                  <motion.div
                    initial={isInitialEntrance ? { opacity: 0, y: 14 } : false}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.6, delay: 0.4, ease: EASE_PREMIUM }}
                    className="xl:col-span-4 bg-white border border-neutral-200/80 rounded-2xl overflow-hidden shadow-xs flex flex-col h-[225px] min-h-[225px] relative group"
                  >
                    <LiveFleetMap
                      variant="overview"
                      onSelectVehicle={() => setActiveNav('tracking')}
                      isInitialEntrance={isInitialEntrance}
                    />
                  </motion.div>

                  {/* -------------------------------------------------------------
                  BOTTOM-RIGHT CARD: DISPATCH TIMELINE (ENLARGED & EXPANDED)
                 ------------------------------------------------------------- */}
                  <motion.div
                    initial={isInitialEntrance ? { opacity: 0, y: 14 } : false}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.6, delay: 0.45, ease: EASE_PREMIUM }}
                    className="xl:col-span-8 bg-white border border-neutral-200/80 rounded-2xl p-3.5 sm:p-4 shadow-xs flex flex-col justify-between h-[225px] min-h-[225px]"
                  >

                    <div>
                      {/* Header */}
                      <motion.div
                        initial={isInitialEntrance ? { opacity: 0, y: 6 } : false}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: isInitialEntrance ? 0.5 : 0, duration: 0.4 }}
                        className="flex items-center justify-between pb-1.5"
                      >
                        <div>
                          <h3 className="text-xs font-semibold text-[#111113]">Dispatch timeline</h3>
                          <div className="text-[9.5px] text-neutral-400">
                            3 of {liveOverview.fleetTotal || 80} drivers • AI suggestions are dashed
                          </div>
                        </div>
                        <button
                          onClick={() => setActiveNav('dispatch')}
                          className="text-[11px] font-semibold text-[#6C3BFF] hover:underline flex items-center gap-1 cursor-pointer"
                        >
                          <span>Open dispatch</span>
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      </motion.div>

                      {/* Timeline Grid Table */}
                      <div className="mt-1 overflow-hidden">
                        <div className="w-full">

                          {/* Time Header Scale */}
                          <motion.div
                            initial={isInitialEntrance ? { opacity: 0 } : false}
                            animate={{ opacity: 1 }}
                            transition={{ delay: isInitialEntrance ? 0.55 : 0, duration: 0.4 }}
                            className="grid grid-cols-12 text-[9px] font-mono text-neutral-400 pb-1.5 border-b border-neutral-100 select-none relative"
                          >
                            <div className="col-span-3 font-semibold uppercase">DRIVER</div>
                            <div className="col-span-1 text-center">06:00</div>
                            <div className="col-span-1 text-center">08:00</div>
                            <div className="col-span-1 text-center">10:00</div>
                            <div className="col-span-2 text-center relative">
                              {/* Current Time Badge 11:58 drops in smoothly */}
                              <motion.span
                                initial={isInitialEntrance ? { opacity: 0, y: -6 } : false}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ delay: isInitialEntrance ? 0.85 : 0, duration: 0.45, ease: EASE_PREMIUM }}
                                className="bg-[#6C3BFF] text-white text-[8.5px] font-bold px-1.5 py-0.5 rounded shadow-xs inline-block"
                              >
                                11:58
                              </motion.span>
                            </div>
                            <div className="col-span-1 text-center">14:00</div>
                            <div className="col-span-2 text-center">16:00</div>
                            <div className="col-span-1 text-center">18:00</div>

                            {/* Continuous Purple Guide Line through 11:58 */}
                            <motion.div
                              initial={isInitialEntrance ? { scaleY: 0, opacity: 0 } : false}
                              animate={{ scaleY: 1, opacity: 1 }}
                              transition={{ delay: isInitialEntrance ? 0.85 : 0, duration: 0.45, ease: EASE_PREMIUM }}
                              style={{ transformOrigin: 'top' }}
                              className="absolute left-[54%] top-4 h-[150px] w-[1.5px] bg-[#6C3BFF] z-20 pointer-events-none"
                            />
                          </motion.div>

                          {/* Driver Row 1: Marcus Johnson */}
                          <motion.div
                            initial={isInitialEntrance ? { opacity: 0, y: 6 } : false}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ delay: isInitialEntrance ? 0.58 : 0, duration: 0.4 }}
                            className="grid grid-cols-12 items-center py-1.5 border-b border-neutral-50 text-xs relative"
                          >
                            <div className="col-span-3 flex items-center gap-1.5 pr-2">
                              <img
                                src="/avatar-marcus.png"
                                alt="Marcus Johnson"
                                className="w-6 h-6 rounded-full object-cover border border-neutral-200"
                              />
                              <div className="truncate">
                                <div className="font-semibold text-[#111113] truncate text-[11px]">Marcus Johnson</div>
                                <div className="text-[9px] font-mono text-neutral-400">SF-48291</div>
                              </div>
                            </div>

                            {/* Schedule Bar Blocks */}
                            <div className="col-span-9 flex items-center gap-1.5 relative h-6">
                              {/* Block 1: 48117 (Grey) */}
                              <motion.div
                                initial={isInitialEntrance ? { scaleX: 0, opacity: 0 } : false}
                                animate={{ scaleX: 1, opacity: 1 }}
                                transition={{ delay: isInitialEntrance ? 0.62 : 0, duration: 0.5, ease: EASE_PREMIUM }}
                                style={{ transformOrigin: 'left' }}
                                className="w-[18%] h-6 bg-neutral-100 rounded-md flex items-center justify-center text-[9.5px] font-mono text-neutral-600 font-medium"
                              >
                                48117
                              </motion.div>

                              {/* Block 2: 48291 (Active Solid Violet with +47m delay) */}
                              <motion.div
                                initial={isInitialEntrance ? { scaleX: 0, opacity: 0 } : false}
                                animate={{ scaleX: 1, opacity: 1 }}
                                transition={{ delay: isInitialEntrance ? 0.68 : 0, duration: 0.55, ease: EASE_PREMIUM }}
                                style={{ transformOrigin: 'left' }}
                                className="w-[50%] h-6 bg-[#6C3BFF] text-white rounded-md flex items-center justify-between px-2.5 text-[9.5px] font-mono font-medium shadow-xs"
                              >
                                <span>48291</span>
                              </motion.div>

                              {/* +47m red outlined pill */}
                              <motion.div
                                initial={isInitialEntrance ? { scale: 0.7, opacity: 0 } : false}
                                animate={{ scale: 1, opacity: 1 }}
                                transition={{ delay: isInitialEntrance ? 0.88 : 0, duration: 0.35, ease: EASE_PREMIUM }}
                                className="border border-[#F0484A] text-[#F0484A] text-[8.5px] font-bold px-1.5 py-0.5 rounded-full bg-white whitespace-nowrap"
                              >
                                +47m
                              </motion.div>

                              {/* Block 3: 48340 (Grey outlined) */}
                              <motion.div
                                initial={isInitialEntrance ? { scaleX: 0, opacity: 0 } : false}
                                animate={{ scaleX: 1, opacity: 1 }}
                                transition={{ delay: isInitialEntrance ? 0.76 : 0, duration: 0.45, ease: EASE_PREMIUM }}
                                style={{ transformOrigin: 'left' }}
                                className="w-[18%] h-6 border border-neutral-200 rounded-md flex items-center justify-center text-[9.5px] font-mono text-neutral-600 font-medium bg-white"
                              >
                                48340
                              </motion.div>
                            </div>
                          </motion.div>

                          {/* Driver Row 2: Emily Rodriguez */}
                          <motion.div
                            initial={isInitialEntrance ? { opacity: 0, y: 6 } : false}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ delay: isInitialEntrance ? 0.66 : 0, duration: 0.4 }}
                            className="grid grid-cols-12 items-center py-1.5 border-b border-neutral-50 text-xs relative"
                          >
                            <div className="col-span-3 flex items-center gap-1.5 pr-2">
                              <img
                                src="/avatar-emily.png"
                                alt="Emily Rodriguez"
                                className="w-6 h-6 rounded-full object-cover border border-neutral-200"
                              />
                              <div className="truncate">
                                <div className="font-semibold text-[#111113] truncate text-[11px]">Emily Rodriguez</div>
                                <div className="text-[9px] font-mono text-neutral-400">SF-49281</div>
                              </div>
                            </div>

                            {/* Schedule Bar Blocks */}
                            <div className="col-span-9 flex items-center gap-1.5 relative h-6">
                              {/* Block 1: 49102 (Grey) */}
                              <motion.div
                                initial={isInitialEntrance ? { scaleX: 0, opacity: 0 } : false}
                                animate={{ scaleX: 1, opacity: 1 }}
                                transition={{ delay: isInitialEntrance ? 0.7 : 0, duration: 0.5, ease: EASE_PREMIUM }}
                                style={{ transformOrigin: 'left' }}
                                className="w-[28%] h-6 bg-neutral-100 rounded-md flex items-center justify-center text-[9.5px] font-mono text-neutral-600 font-medium"
                              >
                                49102
                              </motion.div>

                              {/* Block 2: 49281 (Coral / Red Conflict block) */}
                              <motion.div
                                initial={isInitialEntrance ? { scaleX: 0, opacity: 0 } : false}
                                animate={{ scaleX: 1, opacity: 1 }}
                                transition={{ delay: isInitialEntrance ? 0.76 : 0, duration: 0.55, ease: EASE_PREMIUM }}
                                style={{ transformOrigin: 'left' }}
                                className="w-[24%] h-6 bg-[#F0484A] text-white rounded-md flex items-center justify-center text-[9.5px] font-mono font-medium shadow-xs"
                              >
                                49281
                              </motion.div>

                              {/* Action Pill: • Reassign (Dashed Violet) */}
                              <motion.button
                                initial={isInitialEntrance ? { scale: 0.8, opacity: 0 } : false}
                                animate={{ scale: 1, opacity: 1 }}
                                transition={{ delay: isInitialEntrance ? 0.94 : 0, duration: 0.35, ease: EASE_PREMIUM }}
                                className="bg-[#FAF5FF] border border-[#6C3BFF] border-dashed text-[#6C3BFF] text-[9px] font-medium px-2 py-0.5 rounded-full flex items-center gap-1 shadow-xs hover:bg-[#F3E8FF] cursor-pointer"
                              >
                                <span className="w-1 h-1 rounded-full bg-[#6C3BFF]" />
                                <span>Reassign</span>
                              </motion.button>
                            </div>
                          </motion.div>

                          {/* Driver Row 3: Luis Hernandez */}
                          <motion.div
                            initial={isInitialEntrance ? { opacity: 0, y: 6 } : false}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ delay: isInitialEntrance ? 0.74 : 0, duration: 0.4 }}
                            className="grid grid-cols-12 items-center py-1.5 text-xs relative"
                          >
                            <div className="col-span-3 flex items-center gap-1.5 pr-2">
                              <img
                                src="/avatar-luis.png"
                                alt="Luis Hernandez"
                                className="w-6 h-6 rounded-full object-cover border border-neutral-200"
                              />
                              <div className="truncate">
                                <div className="font-semibold text-[#111113] truncate text-[11px]">Luis Hernandez</div>
                                <div className="text-[9px] font-semibold text-emerald-600">Available</div>
                              </div>
                            </div>

                            {/* Schedule Bar Blocks */}
                            <div className="col-span-9 flex items-center gap-1.5 relative h-6">
                              {/* Block 1: 48874 (Grey) */}
                              <motion.div
                                initial={isInitialEntrance ? { scaleX: 0, opacity: 0 } : false}
                                animate={{ scaleX: 1, opacity: 1 }}
                                transition={{ delay: isInitialEntrance ? 0.78 : 0, duration: 0.5, ease: EASE_PREMIUM }}
                                style={{ transformOrigin: 'left' }}
                                className="w-[22%] h-6 bg-neutral-100 rounded-md flex items-center justify-center text-[9.5px] font-mono text-neutral-600 font-medium"
                              >
                                48874
                              </motion.div>

                              {/* Blank Space before suggested slot */}
                              <div className="w-[14%]" />

                              {/* Suggested Assignment: • 49281 (Dashed Violet) */}
                              <motion.button
                                initial={isInitialEntrance ? { scaleX: 0, opacity: 0 } : false}
                                animate={{ scaleX: 1, opacity: 1 }}
                                transition={{ delay: isInitialEntrance ? 0.86 : 0, duration: 0.5, ease: EASE_PREMIUM }}
                                style={{ transformOrigin: 'left' }}
                                className="w-[28%] h-6 border border-[#6C3BFF] border-dashed bg-[#FAF5FF] text-[#6C3BFF] rounded-md flex items-center justify-center gap-1 text-[9px] font-mono font-semibold hover:bg-[#F3E8FF] transition-colors cursor-pointer"
                              >
                                <span className="w-1 h-1 rounded-full bg-[#6C3BFF]" />
                                <span>49281</span>
                              </motion.button>
                            </div>
                          </motion.div>

                        </div>
                      </div>
                    </div>

                  </motion.div>

                </div>

              </div>
            </main>
          )}

        </div>
      </div>

    </div>
  );
};
