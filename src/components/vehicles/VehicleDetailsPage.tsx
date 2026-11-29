import React, { useState, useEffect } from 'react';
import {
  ArrowLeft,
  FileText,
  Users,
  Wrench,
  Bell,
  HelpCircle,
  MapPin,
  Calendar,
  Sparkles,
  Check,
  AlertTriangle,
  CheckCircle2,
} from 'lucide-react';
import { FLEET_VEHICLES_DATABASE, FleetVehicleDetail } from './vehicleData';
import { ScheduleServiceModal } from './ScheduleServiceModal';
import {
  fleetforgeApi,
  getCachedApiResponse,
  LiveAction,
  LiveIncident,
  LivePlannedRoute,
  LiveVehicle,
  LiveVerification,
  subscribeToIncidentUpdates,
} from '../../services/fleetforgeApi';
import { getVehiclePhotoUrl } from '../../utils/vehicleImages';

interface VehicleDetailsPageProps {
  vehicleId: string;
  onBack: () => void;
  onNavigate?: (page: string) => void;
}

function buildFallbackVehicle(vehicleId: string): FleetVehicleDetail {
  const base = FLEET_VEHICLES_DATABASE['V-204'];
  const numMatch = vehicleId.match(/\d+/);
  const seed = numMatch ? parseInt(numMatch[0], 10) : 101;
  const hubs = ['Bengaluru Hub', 'Hyderabad DC', 'Chennai Logistics Park', 'Mumbai West Hub', 'Pune Terminal'];
  const odoKm = 42000 + (seed % 75) * 1450;
  const utilPct = 82 + (seed % 15);
  const costVal = (1.42 + (seed % 28) * 0.02).toFixed(2);
  const vinSuffix = String(100000 + (seed * 7919) % 899999);

  return {
    ...base,
    id: vehicleId,
    name: `Fleet Vehicle · ${vehicleId}`,
    title: 'Fleet Vehicle',
    image: '',
    status: 'in_service',
    statusLabel: 'In service',
    lastUpdated: 'Live sync active',
    assignedDriver: null,
    location: 'Awaiting GPS fix',
    plate: `CA-${seed}-FF`,
    vin: `1FUJGLDR8NL${vinSuffix}`,
    modelYear: String(2022 + (seed % 4)),
    vehicleClass: 'Commercial Fleet',
    homeBase: hubs[seed % hubs.length],
    fleetAgent: {
      recommendation: `No active maintenance alerts for ${vehicleId}.`,
      why: 'Telemetry and scheduled maintenance intervals are within normal operating thresholds.',
      impact: 'Vehicle remains available for scheduled dispatch lanes.',
      serviceDueNotice: `Select an available maintenance window for ${vehicleId}.`,
    },
    kpis: {
      odometer: { value: `${odoKm.toLocaleString()} km`, diff: '+148 km today' },
      fuel: { value: `${64 + (seed % 26)}%`, range: 'Live range syncing' },
      utilization: { value: `${utilPct}%`, note: '30-day avg', isGood: true },
      costPerMile: { value: `$${costVal}`, note: 'per km avg', isGood: true },
      nextService: { value: '14 Days', note: 'Routine PM-B check', isBooked: false },
    },
    serviceHistory: [
      {
        id: `sh-${vehicleId}-1`,
        title: 'Preventive Maintenance & Brake Inspection',
        date: '14 days ago',
        details: `${(odoKm - 2400).toLocaleString()} km · Passed`,
        isScheduled: false,
      },
      {
        id: `sh-${vehicleId}-2`,
        title: 'Tyre Rotation & Alignment Check',
        date: '38 days ago',
        details: `${(odoKm - 6100).toLocaleString()} km · Passed`,
        isScheduled: false,
      },
    ],
    lifetimeServiceCost: `$${(1850 + (seed % 12) * 140).toLocaleString()}`,
    liveHealth: [
      { id: 'lh-fb-1', label: 'Engine fault codes', value: 'None active', status: 'healthy' },
      { id: 'lh-fb-2', label: 'Tire pressure', value: 'Front 104 PSI · Rear 102 PSI', status: 'healthy' },
      { id: 'lh-fb-3', label: 'Pre-trip inspection', value: 'Cleared', status: 'healthy' },
    ],
  };
}

export const VehicleDetailsPage: React.FC<VehicleDetailsPageProps> = ({
  vehicleId,
  onBack,
}) => {
  const [vehicle, setVehicle] = useState<FleetVehicleDetail>(() => {
    return FLEET_VEHICLES_DATABASE[vehicleId] || buildFallbackVehicle(vehicleId);
  });

  const [liveIntel, setLiveIntel] = useState<{
    speedKmh: number | null;
    lat: number | null;
    lon: number | null;
    heading: number | null;
    fuelPct: number | null;
    fuelLitres: number | null;
    tyreFrontPsi: number | null;
    tyreRearPsi: number | null;
    activeRoute: LivePlannedRoute | null;
    vehicleIncidents: LiveIncident[];
    vehicleActions: LiveAction[];
    verifications: LiveVerification[];
    lastUpdated: string | null;
    loading: boolean;
  }>({
    speedKmh: null,
    lat: null,
    lon: null,
    heading: null,
    fuelPct: null,
    fuelLitres: null,
    tyreFrontPsi: null,
    tyreRearPsi: null,
    activeRoute: null,
    vehicleIncidents: [],
    vehicleActions: [],
    verifications: [],
    lastUpdated: null,
    loading: true,
  });

  const [isScheduleModalOpen, setIsScheduleModalOpen] = useState(false);
  const [bookedToast, setBookedToast] = useState<{
    message: string;
    sub: string;
  } | null>(null);

  useEffect(() => {
    const cachedList = getCachedApiResponse<{ items: LiveVehicle[] }>('/api/v1/fleet?limit=100')?.items;
    const cachedVeh = cachedList?.find((v) => v.vehicle_id === vehicleId);

    const applyVehicleRecord = (veh: LiveVehicle, speedOverride?: number | null, latOverride?: number | null, lonOverride?: number | null) => {
      const mappedStatus: 'in_service' | 'in_shop' | 'needs_check' =
        veh.status === 'MAINTENANCE'
          ? 'in_shop'
          : veh.status === 'WARNING' || veh.status === 'CRITICAL'
            ? 'needs_check'
            : 'in_service';
      const speedVal = speedOverride ?? veh.current_speed;
      const latVal = latOverride ?? veh.latitude;
      const lonVal = lonOverride ?? veh.longitude;

      setVehicle((prev) => ({
        ...prev,
        id: veh.vehicle_id,
        name: `${veh.make} ${veh.model}`,
        title: `${veh.make} ${veh.model} · ${veh.vehicle_type}`,
        status: mappedStatus,
        statusLabel: veh.status,
        registration_number: veh.registration_number,
        plate: veh.registration_number || prev.plate,
        vehicleClass: veh.vehicle_type || prev.vehicleClass,
        assignedDriver: veh.assigned_driver
          ? {
              name: veh.assigned_driver,
              avatar: prev.assignedDriver?.avatar || '/avatar-marcus.png',
              dutyStatus: prev.assignedDriver?.dutyStatus,
            }
          : prev.assignedDriver,
        lastUpdated: veh.last_telemetry_timestamp
          ? `Updated ${new Date(veh.last_telemetry_timestamp).toLocaleTimeString()}`
          : prev.lastUpdated,
        location:
          latVal != null && lonVal != null
            ? `${latVal.toFixed(4)}, ${lonVal.toFixed(4)} · ${Math.round(speedVal ?? 0)} km/h`
            : prev.location,
      } as FleetVehicleDetail));
    };

    setVehicle(FLEET_VEHICLES_DATABASE[vehicleId] || buildFallbackVehicle(vehicleId));
    if (cachedVeh) {
      applyVehicleRecord(cachedVeh);
      setLiveIntel((prev) => ({
        ...prev,
        speedKmh: cachedVeh.current_speed ?? prev.speedKmh,
        lat: cachedVeh.latitude ?? prev.lat,
        lon: cachedVeh.longitude ?? prev.lon,
        heading: cachedVeh.heading ?? prev.heading,
        loading: false,
      }));
    }
    setBookedToast(null);
    setIsScheduleModalOpen(false);

    let mounted = true;
    const loadVehicleLive = () => {
      fleetforgeApi.getVehicleDetail(vehicleId).then((veh) => {
        if (!mounted || !veh) return;
        applyVehicleRecord(veh);
        setLiveIntel((prev) => ({
          ...prev,
          speedKmh: prev.speedKmh ?? veh.current_speed ?? null,
          lat: prev.lat ?? veh.latitude ?? null,
          lon: prev.lon ?? veh.longitude ?? null,
          heading: prev.heading ?? veh.heading ?? null,
          lastUpdated: new Date().toLocaleTimeString(),
          loading: false,
        }));
      });

      fleetforgeApi.getVehicleTelemetryLatest(vehicleId).then((telLatest) => {
        if (!mounted || !telLatest) return;
        const speedVal = telLatest.speed_kmh ?? telLatest.speed ?? null;
        setLiveIntel((prev) => ({
          ...prev,
          speedKmh: speedVal ?? prev.speedKmh,
          lat: telLatest.latitude ?? prev.lat,
          lon: telLatest.longitude ?? prev.lon,
          heading: telLatest.heading ?? prev.heading,
          fuelPct: prev.fuelPct ?? telLatest.fuel_level ?? null,
          lastUpdated: new Date().toLocaleTimeString(),
          loading: false,
        }));
        if (telLatest.latitude != null && telLatest.longitude != null) {
          setVehicle((prev) => ({
            ...prev,
            location: `${Number(telLatest.latitude).toFixed(4)}, ${Number(telLatest.longitude).toFixed(4)} · ${Math.round(speedVal ?? 0)} km/h`,
            lastUpdated: telLatest.timestamp
              ? `Updated ${new Date(telLatest.timestamp).toLocaleTimeString()}`
              : prev.lastUpdated,
            kpis: telLatest.odometer_km != null
              ? {
                  ...prev.kpis,
                  odometer: {
                    value: `${Math.round(Number(telLatest.odometer_km)).toLocaleString()} km`,
                    diff: 'Live odometer',
                  },
                }
              : prev.kpis,
          }));
        }
      });

      fleetforgeApi.getVehicleFuelCurrent(vehicleId).then((fuel) => {
        if (!mounted || !fuel) return;
        setLiveIntel((prev) => ({
          ...prev,
          fuelPct: fuel.current_fuel_pct ?? prev.fuelPct,
          fuelLitres: fuel.fuel_level_litres ?? prev.fuelLitres,
          loading: false,
        }));
      });

      fleetforgeApi.getVehicleTyresCurrent(vehicleId).then((tyres) => {
        if (!mounted || !tyres) return;
        setLiveIntel((prev) => ({
          ...prev,
          tyreFrontPsi: tyres.pressure_front_psi ?? prev.tyreFrontPsi,
          tyreRearPsi: tyres.pressure_rear_psi ?? prev.tyreRearPsi,
          loading: false,
        }));
      });

      fleetforgeApi.getVehicleActiveRoute(vehicleId).then((route) => {
        if (!mounted || !route) return;
        setLiveIntel((prev) => ({ ...prev, activeRoute: route, loading: false }));
        const home = route.origin?.city || route.origin?.name?.split(',')[0];
        if (home) {
          setVehicle((prev) => ({ ...prev, homeBase: home }));
        }
      });

      fleetforgeApi.getVehicleVerifications(vehicleId).then((verifications) => {
        if (!mounted || !verifications) return;
        setLiveIntel((prev) => ({ ...prev, verifications, loading: false }));
      });

      fleetforgeApi.getIncidents(50).then((incRes) => {
        if (!mounted || !incRes?.items) return;
        const vehicleIncidents = incRes.items.filter((inc) =>
          inc.affected_vehicles_live?.some((av) => av.vehicle_id === vehicleId)
        );
        setLiveIntel((prev) => ({ ...prev, vehicleIncidents, loading: false }));
      });

      fleetforgeApi.getActions(100).then((actRes) => {
        if (!mounted || !actRes?.items) return;
        const vehicleActions = actRes.items.filter((a) => a.vehicle_id === vehicleId);
        setLiveIntel((prev) => ({ ...prev, vehicleActions, loading: false }));
      });
    };

    loadVehicleLive();
    const timer = setInterval(loadVehicleLive, 12000);
    const unsub = subscribeToIncidentUpdates(() => loadVehicleLive());
    return () => {
      mounted = false;
      clearInterval(timer);
      unsub();
    };
  }, [vehicleId]);

  const handleBookingSuccess = (summary: {
    service: string;
    shop: string;
    dateDay: string;
    time: string;
    addons: string[];
  }) => {
    const shortDay = summary.dateDay.split(',')[0] || 'Appointment';
    const shopShort = summary.shop.split('·')[0].trim();

    setVehicle((prev) => {
      const updatedHistory = [
        {
          id: `booked-${Date.now()}`,
          title: summary.service,
          date: `${shortDay}, ${summary.time}`,
          details: `Booked · ${shopShort}`,
          isScheduled: true,
        },
        ...prev.serviceHistory,
      ];

      return {
        ...prev,
        kpis: {
          ...prev.kpis,
          nextService: {
            value: `${shortDay} ${summary.time}`,
            note: `Booked · ${shopShort}`,
            isBooked: true,
          },
        },
        serviceHistory: updatedHistory,
      };
    });

    const addonsText = summary.addons.length > 0 ? ` · ${summary.addons.join(', ')}` : '';
    setBookedToast({
      message: `Service booked for ${vehicle.id}`,
      sub: `${shortDay} ${summary.time}${addonsText}`,
    });

    setTimeout(() => {
      setBookedToast(null);
    }, 6000);
  };

  // Merge live telemetry into KPI & health views when available
  const fuelValueDisplay =
    liveIntel.fuelPct != null ? `${Math.round(liveIntel.fuelPct)}%` : vehicle.kpis.fuel.value;
  const fuelSubDisplay =
    liveIntel.fuelLitres != null
      ? `${liveIntel.fuelLitres.toFixed(1)} L remaining`
      : vehicle.kpis.fuel.range;

  const liveNextServiceValue =
    liveIntel.activeRoute && !vehicle.kpis.nextService.isBooked
      ? liveIntel.activeRoute.status
      : vehicle.kpis.nextService.value;
  const liveNextServiceNote =
    liveIntel.activeRoute && !vehicle.kpis.nextService.isBooked
      ? `${(liveIntel.activeRoute.distance_meters / 1000).toFixed(1)} km · v${liveIntel.activeRoute.version}`
      : vehicle.kpis.nextService.note;

  const latestAction = liveIntel.vehicleActions[0];
  const agentHeadline = latestAction
    ? `${vehicle.id}: ${latestAction.action_type.replace(/_/g, ' ').toLowerCase()} (${latestAction.status})`
    : vehicle.fleetAgent.recommendation;
  const agentWhy = latestAction?.reason || vehicle.fleetAgent.why;
  const agentImpact = latestAction
    ? `Policy: ${latestAction.policy_applied || 'Autonomous Guardrail'} · ${liveIntel.verifications.length} verified action(s).`
    : vehicle.fleetAgent.impact;

  const mergedLiveHealth = vehicle.liveHealth.map((lh) => {
    if (
      liveIntel.tyreFrontPsi != null &&
      (lh.label.toLowerCase().includes('tire') || lh.label.toLowerCase().includes('tyre'))
    ) {
      const rearText =
        liveIntel.tyreRearPsi != null ? ` · Rear ${Math.round(liveIntel.tyreRearPsi)} PSI` : '';
      return {
        ...lh,
        value: `Front ${Math.round(liveIntel.tyreFrontPsi)} PSI${rearText}`,
      };
    }
    if (
      liveIntel.vehicleIncidents.length > 0 &&
      lh.label.toLowerCase().includes('fault')
    ) {
      return {
        ...lh,
        value: `${liveIntel.vehicleIncidents.length} active (${liveIntel.vehicleIncidents[0].incident_type})`,
        status: 'warning' as const,
      };
    }
    return lh;
  });

  const statusDotColor =
    vehicle.status === 'in_shop'
      ? 'bg-neutral-500'
      : vehicle.status === 'needs_check'
        ? 'bg-amber-500'
        : 'bg-[#10B981]';
  const statusPillStyle =
    vehicle.status === 'in_shop'
      ? 'bg-neutral-100 text-neutral-700'
      : vehicle.status === 'needs_check'
        ? 'bg-amber-50 text-amber-700'
        : 'bg-[#E8F8CE] text-[#3B6506]';

  return (
    <main className="flex-1 min-w-0 flex flex-col px-4 sm:px-6 lg:px-7 py-3 sm:py-3.5 overflow-y-auto bg-white select-none">
      <div className="w-full max-w-[1620px] mx-auto flex flex-col gap-3">
        {/* ================================================================
            1. HEADER: Breadcrumb, Title & Top Action Buttons
           ================================================================ */}
        <header className="flex flex-col md:flex-row items-start md:items-center justify-between gap-2.5 pb-0.5">
          <div className="flex items-center gap-3">
            <button
              onClick={onBack}
              className="w-8 h-8 rounded-full border border-neutral-200/90 bg-white flex items-center justify-center text-neutral-600 hover:text-neutral-900 hover:bg-neutral-50 transition-colors shadow-xs cursor-pointer shrink-0"
              title="Back to Vehicles"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>

            <div>
              <div className="text-[10px] font-mono tracking-wider uppercase text-neutral-400 font-semibold">
                FLEET / VEHICLES / {vehicle.id}
              </div>
              <h1 className="text-2xl sm:text-[27px] font-normal tracking-tight text-[#111113] leading-tight mt-0.5">
                {vehicle.title} · {vehicle.id}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5 flex-wrap">
            <button
              type="button"
              onClick={() => alert(`Vehicle Report for ${vehicle.id} generated.`)}
              className="h-8.5 px-3.5 bg-white border border-neutral-200 hover:bg-neutral-50 text-[#111113] rounded-full text-xs font-medium flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5 text-neutral-500" />
              <span>Vehicle report</span>
            </button>

            <button
              type="button"
              onClick={() => alert(`Reassign driver flow for ${vehicle.id} opened.`)}
              className="h-8.5 px-3.5 bg-white border border-neutral-200 hover:bg-neutral-50 text-[#111113] rounded-full text-xs font-medium flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
            >
              <Users className="w-3.5 h-3.5 text-neutral-500" />
              <span>Reassign driver</span>
            </button>

            <button
              type="button"
              onClick={() => setIsScheduleModalOpen(true)}
              className="h-8.5 px-4 bg-[#6C3BFF] hover:bg-[#582CD6] text-white rounded-full text-xs font-medium flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
            >
              <Wrench className="w-3.5 h-3.5" />
              <span>Schedule service</span>
            </button>

            <div className="relative ml-1">
              <button
                type="button"
                className="w-8.5 h-8.5 rounded-full bg-white border border-neutral-200 flex items-center justify-center hover:bg-neutral-50 transition-colors cursor-pointer"
                title="Notifications"
              >
                <Bell className="w-3.5 h-3.5 text-neutral-700" />
              </button>
              {liveIntel.vehicleIncidents.length > 0 && (
                <span className="absolute -top-1 -right-1 bg-[#EF4444] text-white text-[9.5px] font-mono font-bold rounded-full w-4 h-4 flex items-center justify-center border-2 border-white">
                  {liveIntel.vehicleIncidents.length}
                </span>
              )}
            </div>

            <button
              type="button"
              className="w-8.5 h-8.5 rounded-full bg-white border border-neutral-200 flex items-center justify-center text-neutral-500 hover:bg-neutral-50 transition-colors cursor-pointer"
              title="Help & Documentation"
            >
              <HelpCircle className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* ================================================================
            2. MAIN VEHICLE OVERVIEW + FLEET AGENT CARD ROW
           ================================================================ */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-stretch">
          {/* Left: Blank Vehicle Image Area & Live Vehicle Details (col-span-8) */}
          <div className="lg:col-span-8 bg-white rounded-2xl border border-neutral-200/90 p-4 shadow-xs flex flex-col justify-center">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-center">
              {/* Vehicle Image Container */}
              <div className="sm:col-span-6 h-[196px] rounded-xl bg-[#F4F5F7] border border-neutral-200/70 overflow-hidden flex items-center justify-center p-3">
                <img
                  src={getVehiclePhotoUrl(vehicle.id)}
                  alt={`${vehicle.id} ${vehicle.name}`}
                  className="w-full h-full object-contain drop-shadow-xs"
                />
              </div>

              {/* Live Vehicle Specs on right */}
              <div className="sm:col-span-6 flex flex-col justify-center space-y-2.5 text-xs">
                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full font-semibold text-[11px] ${statusPillStyle}`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${statusDotColor}`} />
                    {vehicle.statusLabel}
                  </span>
                  <span className="text-neutral-400 text-[11px] font-normal">
                    {liveIntel.loading ? 'Syncing...' : vehicle.lastUpdated}
                  </span>
                </div>

                <div className="flex items-center justify-between py-1 border-b border-neutral-100">
                  <span className="text-neutral-500 text-[11.5px]">Assigned driver</span>
                  {vehicle.assignedDriver ? (
                    <div className="flex items-center gap-1.5">
                      <img
                        src={vehicle.assignedDriver.avatar}
                        alt={vehicle.assignedDriver.name}
                        className="w-4.5 h-4.5 rounded-full object-cover"
                      />
                      <span className="font-semibold text-[#111113] text-xs">
                        {vehicle.assignedDriver.name}
                      </span>
                    </div>
                  ) : (
                    <span className="text-neutral-400 font-medium">Unassigned</span>
                  )}
                </div>

                <div className="flex items-center justify-between py-1 border-b border-neutral-100 gap-2">
                  <span className="text-neutral-500 text-[11.5px] shrink-0">Current location</span>
                  <div className="flex items-center gap-1 text-[#111113] font-medium text-xs truncate">
                    <MapPin className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
                    <span className="truncate">{vehicle.location}</span>
                  </div>
                </div>

                <div className="flex items-center justify-between py-1 border-b border-neutral-100 gap-2">
                  <span className="text-neutral-500 text-[11.5px] shrink-0">Plate · VIN</span>
                  <span className="font-mono text-[#111113] text-[11px] font-semibold truncate">
                    {vehicle.plate} · {vehicle.vin}
                  </span>
                </div>

                <div className="flex items-center justify-between py-1 border-b border-neutral-100 gap-2">
                  <span className="text-neutral-500 text-[11.5px] shrink-0">Model year · class</span>
                  <span className="text-[#111113] font-medium text-xs truncate">
                    {vehicle.modelYear} · {vehicle.vehicleClass}
                  </span>
                </div>

                <div className="flex items-center justify-between py-0.5">
                  <span className="text-neutral-500 text-[11.5px]">Home base</span>
                  <span className="text-[#111113] font-medium text-xs">{vehicle.homeBase}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Right: Purple Fleet Agent Predictive Maintenance Panel (col-span-4) */}
          <div className="lg:col-span-4 bg-[#F6F3FF] rounded-2xl border border-[#E9D5FF]/90 p-4 shadow-xs flex flex-col justify-between">
            <div className="space-y-2.5">
              <div className="flex items-center gap-1.5 text-[#6C3BFF]">
                <div className="w-5 h-5 rounded-full bg-[#111113] flex items-center justify-center">
                  <Sparkles className="w-2.5 h-2.5 text-[#A78BFA] fill-[#A78BFA]" />
                </div>
                <span className="text-[10px] font-mono uppercase tracking-wider font-bold">
                  FLEET AGENT · PREDICTIVE MAINTENANCE
                </span>
              </div>

              <h2 className="text-[13.5px] font-bold text-[#111113] leading-snug">
                {agentHeadline}
              </h2>

              {/* White inner card for WHY and IMPACT matching reference */}
              <div className="bg-white rounded-xl border border-[#EDE9FE] p-3 space-y-2">
                <div className="space-y-0.5">
                  <div className="text-[9.5px] font-mono uppercase font-bold text-neutral-400 tracking-wider">
                    WHY
                  </div>
                  <p className="text-[11px] text-neutral-600 leading-relaxed">{agentWhy}</p>
                </div>

                <div className="space-y-0.5">
                  <div className="text-[9.5px] font-mono uppercase font-bold text-neutral-400 tracking-wider">
                    IMPACT
                  </div>
                  <p className="text-[11px] text-neutral-600 leading-relaxed">{agentImpact}</p>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 pt-3 mt-1">
              <button
                type="button"
                onClick={() => setIsScheduleModalOpen(true)}
                className="h-8 px-3.5 bg-[#111113] hover:bg-black text-white text-[11px] font-semibold rounded-full flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs"
              >
                <Calendar className="w-3 h-3" />
                <span>Schedule service</span>
              </button>
              <button
                type="button"
                onClick={() => alert(`Reminder set for ${vehicle.id}.`)}
                className="h-8 px-3 text-neutral-600 hover:text-neutral-900 text-[11px] font-medium rounded-full hover:bg-purple-100/50 transition-colors cursor-pointer"
              >
                Remind me
              </button>
            </div>
          </div>
        </div>

        {/* ================================================================
            3. BOTTOM WORKSPACE: LEFT (5 KPI CARDS + ENGINE HOURS CHART)
               & RIGHT (SERVICE HISTORY + LIVE HEALTH)
           ================================================================ */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-stretch">
          {/* Left 8 Columns: Five KPI Cards + Engine Hours Chart */}
          <div className="lg:col-span-8 flex flex-col gap-3">
            {/* Five KPI Cards in one horizontal row */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 sm:gap-3">
              {/* 1. ODOMETER */}
              <div className="bg-white rounded-2xl p-3 sm:p-3.5 border border-neutral-200/90 shadow-xs flex flex-col justify-between">
                <div className="text-[10px] font-mono uppercase tracking-wider text-neutral-400 font-semibold">
                  ODOMETER
                </div>
                <div className="text-xl sm:text-[22px] font-bold text-[#111113] tracking-tight mt-1 leading-tight">
                  {vehicle.kpis.odometer.value}
                </div>
                <div className="text-[11px] text-neutral-500 mt-0.5">
                  {vehicle.kpis.odometer.diff}
                </div>
              </div>

              {/* 2. FUEL */}
              <div className="bg-white rounded-2xl p-3 sm:p-3.5 border border-neutral-200/90 shadow-xs flex flex-col justify-between">
                <div className="text-[10px] font-mono uppercase tracking-wider text-neutral-400 font-semibold">
                  FUEL
                </div>
                <div className="text-xl sm:text-[22px] font-bold text-[#111113] tracking-tight mt-1 leading-tight">
                  {fuelValueDisplay}
                </div>
                <div className="text-[11px] text-neutral-500 mt-0.5 truncate">
                  {fuelSubDisplay}
                </div>
              </div>

              {/* 3. UTILIZATION · 30D */}
              <div className="bg-white rounded-2xl p-3 sm:p-3.5 border border-neutral-200/90 shadow-xs flex flex-col justify-between">
                <div className="text-[10px] font-mono uppercase tracking-wider text-neutral-400 font-semibold">
                  UTILIZATION · 30D
                </div>
                <div className="text-xl sm:text-[22px] font-bold text-[#111113] tracking-tight mt-1 leading-tight">
                  {vehicle.kpis.utilization.value}
                </div>
                <div
                  className={`text-[11px] font-semibold mt-0.5 truncate ${
                    vehicle.kpis.utilization.isGood ? 'text-[#10B981]' : 'text-amber-600'
                  }`}
                >
                  {vehicle.kpis.utilization.note}
                </div>
              </div>

              {/* 4. COST PER MILE */}
              <div className="bg-white rounded-2xl p-3 sm:p-3.5 border border-neutral-200/90 shadow-xs flex flex-col justify-between">
                <div className="text-[10px] font-mono uppercase tracking-wider text-neutral-400 font-semibold">
                  COST PER MILE
                </div>
                <div className="text-xl sm:text-[22px] font-bold text-[#111113] tracking-tight mt-1 leading-tight">
                  {vehicle.kpis.costPerMile.value}
                </div>
                <div
                  className={`text-[11px] font-semibold mt-0.5 truncate ${
                    vehicle.kpis.costPerMile.isGood ? 'text-[#10B981]' : 'text-amber-600'
                  }`}
                >
                  {vehicle.kpis.costPerMile.note}
                </div>
              </div>

              {/* 5. NEXT SERVICE */}
              <div className="bg-white rounded-2xl p-3 sm:p-3.5 border border-neutral-200/90 shadow-xs flex flex-col justify-between col-span-2 sm:col-span-1">
                <div className="text-[10px] font-mono uppercase tracking-wider text-neutral-400 font-semibold">
                  NEXT SERVICE
                </div>
                <div className="text-xl sm:text-[22px] font-bold text-[#111113] tracking-tight mt-1 leading-tight truncate">
                  {liveNextServiceValue}
                </div>
                <div className="text-[11px] font-semibold text-[#6C3BFF] mt-0.5 truncate">
                  {liveNextServiceNote}
                </div>
              </div>
            </div>

            {/* Engine Hours Per Day Chart */}
            <div className="flex-1 bg-white rounded-2xl border border-neutral-200/90 p-4 sm:p-4.5 shadow-xs flex flex-col justify-between relative min-h-[290px]">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 pb-2">
                <div>
                  <h3 className="text-sm font-bold text-[#111113]">Engine hours per day</h3>
                  <p className="text-[11px] text-neutral-400">
                    {vehicle.engineHours.averageNote}
                  </p>
                </div>

                <div className="flex items-center gap-3 text-[11px] text-neutral-600">
                  <div className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-[#111113]" />
                    <span>Driving</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-[#D4D4D8]" />
                    <span>Idle</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-[#6C3BFF]" />
                    <span>Today</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="w-3 border-t-2 border-dashed border-[#10B981]" />
                    <span className="text-neutral-400">10h target</span>
                  </div>
                </div>
              </div>

              <div className="relative flex-1 mt-2 flex flex-col justify-end">
                <div className="absolute inset-0 flex flex-col justify-between pointer-events-none text-[9.5px] font-mono text-neutral-300 pr-2">
                  <div className="flex items-center w-full">
                    <span className="w-6 text-neutral-400">12h</span>
                    <div className="flex-1 border-b border-neutral-100" />
                  </div>
                  <div className="flex items-center w-full relative">
                    <span className="w-6 text-[#10B981] font-bold">10h</span>
                    <div className="flex-1 border-b border-dashed border-[#10B981]/80" />
                  </div>
                  <div className="flex items-center w-full">
                    <span className="w-6 text-neutral-400">8h</span>
                    <div className="flex-1 border-b border-neutral-100" />
                  </div>
                  <div className="flex items-center w-full">
                    <span className="w-6 text-neutral-400">4h</span>
                    <div className="flex-1 border-b border-neutral-100" />
                  </div>
                  <div className="flex items-center w-full">
                    <span className="w-6 text-neutral-400">0</span>
                    <div className="flex-1 border-b border-neutral-200" />
                  </div>
                </div>

                <div className="pl-7 pr-2 flex items-end justify-between gap-1.5 sm:gap-2 h-[185px] z-10 pt-4">
                  {vehicle.engineHours.days.map((d, idx) => {
                    const maxHours = 12;
                    const drivingHeightPercent = Math.min(100, (d.driving / maxHours) * 100);
                    const idleHeightPercent = Math.min(100, (d.idle / maxHours) * 100);
                    const totalHeightPercent = drivingHeightPercent + idleHeightPercent;

                    return (
                      <div
                        key={idx}
                        className="flex-1 flex flex-col items-center justify-end h-full group"
                      >
                        {d.isOff ? (
                          <div className="h-full flex items-end justify-center pb-1">
                            <span className="text-[10px] font-mono text-neutral-400">Off</span>
                          </div>
                        ) : (
                          <div
                            className="w-full max-w-[24px] flex flex-col justify-end transition-all rounded-t-[3px] overflow-hidden"
                            style={{ height: `${totalHeightPercent}%` }}
                          >
                            {d.idle > 0 && (
                              <div
                                className="w-full bg-[#E4E4E7] border-b border-white/20"
                                style={{
                                  height: `${(d.idle / (d.driving + d.idle)) * 100}%`,
                                }}
                                title={`Idle: ${d.idle}h`}
                              />
                            )}
                            <div
                              className={`w-full ${
                                d.isToday ? 'bg-[#6C3BFF]' : 'bg-[#18181B]'
                              }`}
                              style={{
                                height: `${(d.driving / (d.driving + d.idle)) * 100}%`,
                              }}
                              title={`Driving: ${d.driving}h`}
                            />
                          </div>
                        )}

                        <div className="text-center mt-2 flex flex-col leading-tight">
                          <span className="text-[9.5px] font-medium text-neutral-500">{d.day}</span>
                          <span
                            className={`text-[9.5px] font-mono ${
                              d.isToday ? 'font-bold text-[#6C3BFF]' : 'text-neutral-400'
                            }`}
                          >
                            {d.date}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {bookedToast && (
                <div className="mt-3 mx-auto inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#111113] text-white shadow-lg">
                  <span className="w-4 h-4 rounded-full bg-[#10B981] flex items-center justify-center text-white">
                    <Check className="w-2.5 h-2.5 stroke-[3]" />
                  </span>
                  <span className="text-xs font-semibold text-white">{bookedToast.message}</span>
                  <span className="text-xs text-neutral-300 font-normal">· {bookedToast.sub}</span>
                </div>
              )}
            </div>
          </div>

          {/* Right 4 Columns: Service History & Live Health */}
          <div className="lg:col-span-4 bg-white rounded-2xl border border-neutral-200/90 p-4 shadow-xs flex flex-col justify-between">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-[#111113]">Service history</h3>
                <span className="text-[10px] font-mono text-neutral-400">
                  Lifetime {vehicle.lifetimeServiceCost}
                </span>
              </div>

              <div className="space-y-2">
                {vehicle.serviceHistory.length > 0 ? (
                  vehicle.serviceHistory.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-start justify-between gap-2 text-xs py-1.5 border-b border-neutral-100 last:border-b-0"
                    >
                      <div className="flex items-start gap-2">
                        {item.isScheduled ? (
                          <div className="w-4.5 h-4.5 rounded-full bg-amber-50 text-amber-600 flex items-center justify-center shrink-0 mt-0.5">
                            <Calendar className="w-3 h-3 text-amber-600" />
                          </div>
                        ) : (
                          <div className="w-4.5 h-4.5 rounded-full bg-[#ECFDF5] text-[#10B981] flex items-center justify-center shrink-0 mt-0.5">
                            <Check className="w-3 h-3 text-[#10B981] stroke-[2.5]" />
                          </div>
                        )}
                        <div>
                          <div className="font-semibold text-[#111113]">{item.title}</div>
                          <div className="text-[11px] text-neutral-400">{item.details}</div>
                        </div>
                      </div>
                      <span className="text-[11px] font-mono text-neutral-400 shrink-0">
                        {item.date}
                      </span>
                    </div>
                  ))
                ) : (
                  <div className="text-xs text-neutral-400 py-3">
                    No service history records for {vehicle.id}.
                  </div>
                )}
              </div>
            </div>

            <div className="pt-3 border-t border-neutral-100 mt-3 space-y-2">
              <div className="text-[10px] font-mono uppercase tracking-wider text-neutral-400 font-bold">
                LIVE HEALTH
              </div>

              <div className="space-y-1.5 text-xs">
                {mergedLiveHealth.map((lh) => (
                  <div key={lh.id} className="flex items-center justify-between py-0.5 gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {lh.status === 'warning' || lh.status === 'alert' ? (
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#10B981] shrink-0" />
                      )}
                      <span className="text-neutral-600 truncate">{lh.label}</span>
                    </div>
                    <span
                      className={`font-medium shrink-0 ${
                        lh.status === 'warning' || lh.status === 'alert'
                          ? 'text-amber-600'
                          : 'text-[#111113]'
                      }`}
                    >
                      {lh.value}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Schedule Service Modal */}
      <ScheduleServiceModal
        isOpen={isScheduleModalOpen}
        onClose={() => setIsScheduleModalOpen(false)}
        vehicle={vehicle}
        onBookingSuccess={handleBookingSuccess}
      />
    </main>
  );
};
