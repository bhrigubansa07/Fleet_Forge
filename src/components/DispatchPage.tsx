import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Sparkles,
  Search,
  Bell,
  HelpCircle,
  Plus,
  Lock,
  ArrowUpDown,
  AlertTriangle,
  Package,
  Building2,
  Star,
  Check,
  X,
} from 'lucide-react';
import { NavPage } from './Sidebar';
import { LiveFleetMap, SelectedShipmentData } from './map/LiveFleetMap';
import { AutoAssignModal } from './dispatch/AutoAssignModal';
import { RouteApprovalModal, RouteApprovalData } from './dispatch/RouteApprovalModal';
import {
  fleetforgeApi,
  LiveAction,
  LiveVehicle,
  LivePlannedRoute,
  LiveIncident,
  subscribeToIncidentUpdates,
} from '../services/fleetforgeApi';

interface DispatchPageProps {
  onNavigate: (page: NavPage) => void;
  onBackToLanding?: () => void;
  onSelectShipment?: (id: string) => void;
  onOpenShipmentDetail?: (id: string) => void;
}

export interface DispatchShipmentItem extends SelectedShipmentData {
  driverAvatar?: string;
}

const SignalBars: React.FC<{ level: 'Low' | 'Medium' | 'High' }> = ({ level }) => {
  const bars = level === 'Low' ? 1 : level === 'Medium' ? 2 : 3;
  const color = level === 'Low' ? '#10B981' : level === 'Medium' ? '#B45309' : '#DC2626';
  return (
    <span className="inline-flex items-end gap-[2px] h-3">
      <span className="w-[3px] h-1.5 rounded-[1px]" style={{ backgroundColor: color }} />
      <span className="w-[3px] h-2.5 rounded-[1px]" style={{ backgroundColor: bars >= 2 ? color : '#E5E7EB' }} />
      <span className="w-[3px] h-3.5 rounded-[1px]" style={{ backgroundColor: bars >= 3 ? color : '#E5E7EB' }} />
    </span>
  );
};

export const DISPATCH_SHIPMENTS: DispatchShipmentItem[] = [
  {
    id: 'SF-48291',
    customerName: 'Acme Retail',
    pallets: 14,
    origin: 'Oakland, CA',
    originTime: '09:14',
    destination: 'Sacramento, CA',
    destinationTime: '15:49',
    status: 'at_risk',
    statusLabel: 'At Risk',
    driverName: 'Marcus Johnson',
    driverAvatar: '/avatar-marcus.png',
    vehicleId: 'V-204',
    riskLevel: 'Medium',
    currentHighway: 'I-80 E · current',
    currentDelayMins: 47,
    currentEta: '15:49',
    detourHighway: 'I-680 · proposed',
    detourSavingsMins: 31,
    detourEta: '15:18',
    recommendationTitle: 'Reroute SF-48291 via I-680',
  },
  {
    id: 'SF-49281',
    customerName: 'Atlas Home Goods',
    pallets: 8,
    origin: 'Tracy, CA',
    originTime: '10:05',
    destination: 'Pleasanton, CA',
    destinationTime: '13:05',
    status: 'delayed',
    statusLabel: 'Delayed',
    driverName: 'Emily Rodriguez',
    driverAvatar: '/avatar-emily.png',
    vehicleId: 'V-118',
    riskLevel: 'High',
    currentHighway: 'Tracy DC · dock delay',
    currentDelayMins: 42,
    currentEta: '13:05',
    detourHighway: 'Reassign to Luis H.',
    detourSavingsMins: 22,
    detourEta: '12:43',
    recommendationTitle: 'Move SF-49281 to Luis Hernandez',
  },
  {
    id: 'SF-49305',
    customerName: 'Northstar Supply',
    pallets: 22,
    origin: 'Stockton, CA',
    originTime: '11:30',
    destination: 'Fremont, CA',
    destinationTime: '14:40',
    status: 'booked',
    statusLabel: 'Booked',
    vehicleId: null, // Unassigned! No fake vehicle marker
    isUnassigned: true,
    unassignedText: 'Unassigned • 2 AI matches',
    riskLevel: 'Low',
    currentHighway: 'Stockton → Fremont',
    currentEta: '14:40',
    detourHighway: 'Assign Luis H.',
    detourSavingsMins: 0,
    detourEta: 'On time',
    recommendationTitle: 'Assign SF-49305 to Luis Hernandez',
  },
  {
    id: 'SF-49311',
    customerName: 'Vertex Commerce',
    pallets: 6,
    origin: 'San Jose, CA',
    originTime: 'Tomorrow',
    destination: 'Reno, NV',
    destinationTime: '18:00',
    status: 'booked',
    statusLabel: 'Booked',
    vehicleId: null,
    isUnassigned: true,
    riskLevel: 'Low',
  },
];

export const DispatchPage: React.FC<DispatchPageProps> = ({
  onNavigate,
  onSelectShipment,
  onOpenShipmentDetail,
}) => {
  const [selectedQueue, setSelectedQueue] = useState<'all' | 'atrisk' | 'priority'>('all');
  const [selectedShipmentId, setSelectedShipmentId] = useState<string>('');
  const [selectedLiveVehicleId, setSelectedLiveVehicleId] = useState<string | null>(null);
  const [isAutoAssignOpen, setIsAutoAssignOpen] = useState(false);
  const [isRouteApprovalOpen, setIsRouteApprovalOpen] = useState(false);
  const [liveActions, setLiveActions] = useState<LiveAction[]>([]);
  const [liveVehicles, setLiveVehicles] = useState<LiveVehicle[]>([]);
  const [liveRoutes, setLiveRoutes] = useState<LivePlannedRoute[]>([]);
  const [liveIncidents, setLiveIncidents] = useState<LiveIncident[]>([]);
  const [actionsLoading, setActionsLoading] = useState(true);
  const [actionsError, setActionsError] = useState<string | null>(null);
  const [actionsLastUpdated, setActionsLastUpdated] = useState<string | null>(null);
  const [actionSearch, setActionSearch] = useState<string>('');
  const [busyActionId, setBusyActionId] = useState<string | null>(null);

  const loadActions = async () => {
    const [actRes, vehRes, routesRes, incRes] = await Promise.all([
      fleetforgeApi.getActions(100),
      fleetforgeApi.getFleetVehicles(100),
      fleetforgeApi.getRoutesOverview(100, false),
      fleetforgeApi.getActiveIncidents(50),
    ]);
    if (actRes?.items) {
      setLiveActions(actRes.items);
      setActionsError(null);
      setActionsLastUpdated(new Date().toLocaleTimeString());
    } else {
      setActionsError('Unable to load autonomous actions.');
    }
    if (vehRes?.items) setLiveVehicles(vehRes.items);
    if (routesRes?.routes) setLiveRoutes(routesRes.routes);
    if (incRes?.items) setLiveIncidents(incRes.items);
    setActionsLoading(false);
  };

  useEffect(() => {
    let mounted = true;
    loadActions();
    const timer = setInterval(() => {
      if (mounted) loadActions();
    }, 10000);
    const unsub = subscribeToIncidentUpdates(() => {
      if (mounted) loadActions();
    });
    return () => {
      mounted = false;
      clearInterval(timer);
      unsub();
    };
  }, []);
  const [approvalModalData, setApprovalModalData] = useState<RouteApprovalData | null>(null);
  const [approvedActionIds, setApprovedActionIds] = useState<string[]>([]);
  const [rejectedActionIds, setRejectedActionIds] = useState<string[]>([]);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const liveDispatchShipments = useMemo<DispatchShipmentItem[]>(() => {
    if (!liveVehicles.length) return DISPATCH_SHIPMENTS;
    const routeByShp = new Map<string, LivePlannedRoute>();
    const routeByVeh = new Map<string, LivePlannedRoute>();
    liveRoutes.forEach((r) => {
      if (r.shipment_id) routeByShp.set(r.shipment_id, r);
      routeByVeh.set(r.vehicle_id, r);
    });
    const affectedIds = new Set<string>();
    liveIncidents.forEach((inc) => {
      inc.affected_vehicles_live?.forEach((av) => affectedIds.add(av.vehicle_id));
    });

    return [...liveVehicles]
      .sort((a, b) =>
        (a.assigned_delivery || a.vehicle_id).localeCompare(b.assigned_delivery || b.vehicle_id)
      )
      .map((v) => {
        const shpId = v.assigned_delivery || `SHP-${v.vehicle_id}`;
        const route = routeByShp.get(shpId) || routeByVeh.get(v.vehicle_id);
        const isAffected = affectedIds.has(v.vehicle_id);
        const isCritical = v.status === 'CRITICAL' || isAffected;
        const isDelayed = v.status === 'WARNING' || v.status === 'STOPPED';
        const status: DispatchShipmentItem['status'] = isAffected
          ? 'at_risk'
          : isDelayed
          ? 'delayed'
          : 'booked';
        const statusLabel = isAffected
          ? 'At Risk'
          : isCritical
          ? 'Critical'
          : isDelayed
          ? 'Delayed'
          : v.status || 'In Transit';
        const originCity = (route?.origin?.name || route?.origin?.city || 'Origin').split(',')[0];
        const destCity = (route?.destination?.name || route?.destination?.city || 'Destination').split(',')[0];
        const depTime = route?.scheduled_departure
          ? new Date(route.scheduled_departure).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
          : '--:--';
        const etaTime = route?.scheduled_eta
          ? new Date(route.scheduled_eta).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
          : '--:--';
        return {
          id: shpId,
          customerName: `${v.make} ${v.model} · ${v.vehicle_id}`,
          pallets: 0,
          origin: originCity,
          originTime: depTime,
          destination: destCity,
          destinationTime: etaTime,
          status,
          statusLabel,
          driverName: v.assigned_driver || 'Unassigned',
          driverAvatar: '/avatar-marcus.png',
          vehicleId: v.vehicle_id,
          riskLevel: isAffected ? 'High' : isDelayed ? 'Medium' : 'Low',
          currentHighway: `${Math.round(v.current_speed ?? 0)} km/h · ${v.status}`,
          currentEta: etaTime,
        };
      });
  }, [liveVehicles, liveRoutes, liveIncidents]);

  useEffect(() => {
    if (!selectedShipmentId && liveDispatchShipments.length > 0) {
      setSelectedShipmentId(liveDispatchShipments[0].id);
      setSelectedLiveVehicleId(liveDispatchShipments[0].vehicleId || null);
    }
  }, [liveDispatchShipments, selectedShipmentId]);

  const selectedShipment =
    liveDispatchShipments.find((s) => s.id === selectedShipmentId) || liveDispatchShipments[0];

  const handleCardClick = (shipmentId: string) => {
    setSelectedShipmentId(shipmentId);
    const match = liveDispatchShipments.find((s) => s.id === shipmentId);
    if (match?.vehicleId) setSelectedLiveVehicleId(match.vehicleId);
    onSelectShipment?.(shipmentId);
  };

  const getApprovalDataForShipment = (shipmentId: string): RouteApprovalData => {
    if (shipmentId === 'SF-49281') {
      return {
        shipmentId: 'SF-49281',
        customerName: 'Atlas Home Goods',
        origin: 'Tracy, CA',
        destination: 'Pleasanton, CA',
        currentHighway: 'Tracy DC · dock delay',
        currentEta: '1:05 PM',
        currentDistance: '34.2 mi',
        currentDelayMins: 42,
        currentStatusNote: 'Overlaps dock appointment',
        proposedHighway: 'Reassign to Luis H.',
        proposedEta: '12:43 PM',
        proposedDistance: '31.8 mi',
        proposedStatusNote: 'Inside window',
        expectedImpact: 'Saves 22 min · clears overlap',
        additionalDistance: '-2.4 mi · est. -$3.40 fuel',
        customerImpact: 'Delivers on-time at 12:43 PM',
        driverName: 'Luis Hernandez',
        driverDriveTimeRemaining: '7h 40m drive time left',
        reasoning:
          'Emily Rodriguez has a dock appointment at 13:30 in Tracy that conflicts with this drop. Reassigning to Luis Hernandez (4.2 mi away in Stockton with 7h 40m drive time) clears the schedule conflict.',
      };
    }

    if (shipmentId === 'SF-49305') {
      return {
        shipmentId: 'SF-49305',
        customerName: 'Northstar Supply',
        origin: 'Stockton, CA',
        destination: 'Fremont, CA',
        currentHighway: 'Stockton DC · Unassigned',
        currentEta: '2:40 PM',
        currentDistance: '62.4 mi',
        currentDelayMins: 0,
        currentStatusNote: 'Needs driver assignment',
        proposedHighway: 'Assign Luis Hernandez',
        proposedEta: '2:25 PM',
        proposedDistance: '62.4 mi',
        proposedStatusNote: 'Inside window',
        expectedImpact: 'Arrives 15 min earlier',
        additionalDistance: '0.0 mi · Direct lane',
        customerImpact: 'Window 2:00–3:00 PM intact',
        driverName: 'Luis Hernandez',
        driverDriveTimeRemaining: '7h 40m drive time left',
        reasoning:
          'Stockton DC load is currently unassigned. Luis Hernandez is located 4.2 mi from pickup with 7h 40m remaining drive time, matching equipment spec and 96% fit score.',
      };
    }

    // Default: SF-48291 (matches reference screenshot exactly!)
    return {
      shipmentId: 'SF-48291',
      customerName: 'Acme Retail',
      origin: 'Oakland, CA',
      destination: 'Sacramento, CA',
      currentHighway: 'I-80 E',
      currentEta: '3:49 PM',
      currentDistance: '81.0 mi',
      currentDelayMins: 47,
      currentStatusNote: 'Misses window',
      proposedHighway: 'I-680',
      proposedEta: '3:18 PM',
      proposedDistance: '85.2 mi',
      proposedStatusNote: 'Inside window',
      expectedImpact: 'Arrives 31 min earlier',
      additionalDistance: '+4.2 mi · est. +$6.80 fuel',
      customerImpact: 'No change to 3:00–3:30 PM window',
      driverName: 'Marcus Johnson',
      driverDriveTimeRemaining: '4h 48m drive time left',
      reasoning:
        'Move SF-48291 from I-80 E to I-680 via Walnut Creek. Congestion near Vallejo slows corridor speed by 24%, producing a 47-minute delay and breaching the 3:30 PM dock cutoff. The I-680 bypass maintains free flow and saves 31 minutes.',
    };
  };

  interface DynamicDispatchCard {
    id: string;
    actionId?: string;
    vehicleId?: string;
    proposalId?: string | null;
    title: string;
    reason: string;
    badge: string;
    policy?: string;
    status?: string;
    approvedLabel?: string;
    rejectedLabel?: string;
    raw?: LiveAction;
  }

  const dynamicCards: DynamicDispatchCard[] = useMemo(() => {
    if (liveActions.length === 0) {
      return [
        {
          id: 'SF-48291',
          title: 'Reroute SF-48291 via I-680',
          reason: 'Congestion on I-80 E near Vallejo, speed -24%. Window stays intact.',
          badge: 'ETA -31 min',
          approvedLabel: 'Approved · I-680 active',
          rejectedLabel: 'Rejected · on I-80 E',
        },
        {
          id: 'SF-49281',
          title: 'Move SF-49281 to Luis Hernandez',
          reason: 'Emily has a dock appointment at 13:30 in Tracy that overlaps this drop.',
          badge: 'Saves 22 min',
          approvedLabel: 'Reassigned to Luis H.',
          rejectedLabel: 'Rejected',
        },
        {
          id: 'SF-49305',
          title: 'Assign SF-49305 to Luis Hernandez',
          reason: '4.2 mi from Stockton DC with 7h 40m of drive time left.',
          badge: 'Pickup on time',
          approvedLabel: 'Assigned to Luis H.',
          rejectedLabel: 'Dismissed',
        },
      ];
    }

    // Sort: PENDING_APPROVAL first, then by created_at desc
    const sorted = [...liveActions].sort((a, b) => {
      const aPending = a.status === 'PENDING_APPROVAL' ? 1 : 0;
      const bPending = b.status === 'PENDING_APPROVAL' ? 1 : 0;
      if (aPending !== bPending) return bPending - aPending;
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });

    const filtered = actionSearch.trim()
      ? sorted.filter((a) => {
          const q = actionSearch.toLowerCase();
          return (
            a.vehicle_id.toLowerCase().includes(q) ||
            a.action_type.toLowerCase().includes(q) ||
            a.policy_applied.toLowerCase().includes(q) ||
            a.reason.toLowerCase().includes(q) ||
            a.status.toLowerCase().includes(q)
          );
        })
      : sorted;

    return filtered.slice(0, 15).map((act) => {
      const isReroute = act.action_type === 'REROUTE';
      const title = isReroute
        ? `Reroute ${act.vehicle_id} via Alternative Route`
        : act.action_type === 'NOTIFY_DISPATCHER'
        ? `Monitor ${act.vehicle_id} · Spillover Corridor`
        : act.action_type === 'STOP_SAFELY'
        ? `Safe Stop for ${act.vehicle_id}`
        : `${act.action_type} for ${act.vehicle_id}`;

      let badge = 'Active Policy';
      if (act.payload?.estimated_delay_seconds) {
        badge = `ETA -${Math.round(act.payload.estimated_delay_seconds / 60)} min`;
      } else if (act.payload?.time_saved_minutes) {
        badge = `Saves ${act.payload.time_saved_minutes} min`;
      } else if (isReroute) {
        badge = 'Bypass Calculated';
      } else if (act.action_type === 'NOTIFY_DISPATCHER') {
        badge = 'Spillover Monitored';
      }

      const policy = act.policy_applied
        ? act.policy_applied.replace('POLICY_', '').replace(/_/g, ' ')
        : undefined;

      return {
        id: act.id,
        actionId: act.id,
        vehicleId: act.vehicle_id,
        proposalId: act.proposal_id,
        title,
        reason: act.reason,
        badge,
        policy,
        status: act.status,
        approvedLabel: isReroute ? 'Approved · Bypass active' : 'Approved',
        rejectedLabel: 'Dismissed',
        raw: act,
      };
    });
  }, [liveActions, actionSearch]);

  const pendingActionsCount = useMemo(() => {
    if (liveActions.length === 0) return 3;
    return liveActions.filter((a) => a.status === 'PENDING_APPROVAL').length;
  }, [liveActions]);

  const handleOpenApproval = (shipmentId: string, _openWithDetails: boolean = false) => {
    setSelectedShipmentId(shipmentId);
    const data = getApprovalDataForShipment(shipmentId);
    setApprovalModalData(data);
    setIsRouteApprovalOpen(true);
  };

  const handleApproveRoute = async (data: RouteApprovalData) => {
    try {
      if (data.actionId) {
        await fleetforgeApi.approveAction(data.actionId, 'Sarah (Dispatcher)');
      }
      if (data.routeId) {
        await fleetforgeApi.approveRouteProposal(data.routeId);
      } else {
        const matchedRoute = liveRoutes.find(
          (r) => r.shipment_id === data.shipmentId
        );
        if (matchedRoute && matchedRoute.route_coordinates?.length >= 2) {
          await fleetforgeApi.activateVehicleRoute({
            vehicle_id: matchedRoute.vehicle_id,
            shipment_id: matchedRoute.shipment_id || data.shipmentId,
            origin: matchedRoute.origin,
            destination: matchedRoute.destination,
            route_coordinates: matchedRoute.route_coordinates,
            ordered_stops: matchedRoute.ordered_stops || matchedRoute.destination?.stops || [],
            distance_meters: matchedRoute.distance_meters,
            estimated_duration_seconds: matchedRoute.estimated_duration_seconds,
            scheduled_departure: matchedRoute.scheduled_departure,
            scheduled_eta: matchedRoute.scheduled_eta,
            sla_deadline: matchedRoute.sla_deadline,
            source: matchedRoute.source,
            route_label: matchedRoute.route_label || matchedRoute.destination?.route_label || undefined,
            alternative_id: matchedRoute.alternative_id || matchedRoute.destination?.alternative_id || undefined,
            approval_status: 'APPROVED',
            approved_by: 'Sarah (Dispatcher)',
          });
        }
      }
    } catch (err) {
      console.error('Failed to persist route approval', err);
    }

    setApprovedActionIds((prev) => [...prev, data.shipmentId]);
    setRejectedActionIds((prev) => prev.filter((id) => id !== data.shipmentId));
    loadActions();
    setTimeout(() => {
      setToastMessage(`✓ Route change approved · ${data.shipmentId} rerouted via ${data.proposedHighway}`);
      setTimeout(() => setToastMessage(null), 4000);
    }, 950);
  };

  const handleRejectRoute = async (data: RouteApprovalData) => {
    if (data.actionId) {
      try {
        await fleetforgeApi.rejectAction(data.actionId, 'Sarah (Dispatcher)', 'Dismissed by dispatcher');
      } catch (err) {
        console.error('Failed to dismiss action', err);
      }
    }
    setRejectedActionIds((prev) => [...prev, data.shipmentId]);
    setApprovedActionIds((prev) => prev.filter((id) => id !== data.shipmentId));
    loadActions();
    setToastMessage(`Route change rejected · ${data.shipmentId} remains on ${data.currentHighway}`);
    setTimeout(() => setToastMessage(null), 4000);
  };

  const handleApproveCard = async (card: DynamicDispatchCard) => {
    if (busyActionId) return;
    setBusyActionId(card.id);
    try {
      if (card.actionId && card.actionId.length > 10) {
        await fleetforgeApi.approveAction(card.actionId, 'Sarah (Dispatcher)');
        if (card.proposalId) {
          await fleetforgeApi.approveRouteProposal(card.proposalId);
        }
        setToastMessage(`✓ Approved ${card.title}`);
      } else {
        await handleApproveRoute(getApprovalDataForShipment(card.id));
      }
      setApprovedActionIds((prev) => [...prev, card.id]);
      setRejectedActionIds((prev) => prev.filter((id) => id !== card.id));
      setTimeout(() => setToastMessage(null), 4000);
      await loadActions();
    } catch (err) {
      console.error('Failed to approve action', err);
    } finally {
      setBusyActionId(null);
    }
  };

  const handleDismissCard = async (card: DynamicDispatchCard) => {
    if (busyActionId) return;
    setBusyActionId(card.id);
    try {
      if (card.actionId && card.actionId.length > 10) {
        await fleetforgeApi.rejectAction(card.actionId, 'Sarah (Dispatcher)', 'Dismissed by dispatcher');
        setToastMessage(`Dismissed ${card.title}`);
      } else {
        handleRejectRoute(getApprovalDataForShipment(card.id));
      }
      setRejectedActionIds((prev) => [...prev, card.id]);
      setApprovedActionIds((prev) => prev.filter((id) => id !== card.id));
      setTimeout(() => setToastMessage(null), 4000);
      await loadActions();
    } catch (err) {
      console.error('Failed to dismiss action', err);
    } finally {
      setBusyActionId(null);
    }
  };

  const handleReviewCard = (card: DynamicDispatchCard) => {
    setSelectedShipmentId(card.id);
    if (card.raw) {
      const isReroute = card.raw.action_type === 'REROUTE';
      const delayMins = card.raw.payload?.estimated_delay_seconds
        ? Math.round(card.raw.payload.estimated_delay_seconds / 60)
        : 10;
      const reviewData: RouteApprovalData = {
        shipmentId: card.vehicleId || card.id,
        customerName: `Fleet Vehicle ${card.vehicleId || card.id}`,
        origin: 'Live Corridor',
        destination: 'Scheduled Destination',
        currentHighway: 'Obstructed Corridor',
        currentEta: 'Delay detected',
        currentDistance: '12.4 mi',
        currentDelayMins: delayMins,
        currentStatusNote: card.raw.reason || 'Road event impact detected',
        proposedHighway: isReroute ? 'Alternative Route' : 'Assigned Alternative Lane',
        proposedEta: card.badge || 'Fastest bypass',
        proposedDistance: '14.2 mi',
        proposedStatusNote: 'Active alternative path',
        expectedImpact: card.badge || 'Saves time & maintains schedule',
        additionalDistance: '+1.8 mi detour',
        customerImpact: 'Delivery SLA window preserved',
        driverName: `Operator (${card.vehicleId || 'Assigned'})`,
        driverDriveTimeRemaining: 'Standard HOS',
        reasoning: card.raw.reason || card.reason,
        actionId: card.actionId,
        routeId: card.proposalId || undefined,
      };
      setApprovalModalData(reviewData);
      setIsRouteApprovalOpen(true);
    } else {
      handleOpenApproval(card.id, true);
    }
  };

  // Filter queue cards if tab selected
  const atRiskCount = liveDispatchShipments.filter(
    (s) => s.status === 'at_risk' || s.status === 'delayed'
  ).length;
  const priorityCount = liveDispatchShipments.filter(
    (s) => s.riskLevel === 'High' || s.riskLevel === 'Medium'
  ).length;

  const visibleShipments = liveDispatchShipments.filter((s) => {
    if (selectedQueue === 'atrisk') return s.status === 'at_risk' || s.status === 'delayed';
    if (selectedQueue === 'priority') return s.riskLevel === 'High' || s.riskLevel === 'Medium';
    return true;
  });

  return (
    <main className="flex-1 min-w-0 flex flex-col p-2.5 sm:p-3 lg:p-3.5 lg:h-[calc(100vh-22px)] lg:max-h-[calc(100vh-22px)] overflow-y-auto lg:overflow-hidden bg-white">
      <div className="w-full flex-1 min-h-0 flex flex-col gap-2.5 sm:gap-3">
        {/* ================================================================
            HEADER: Operations / Dispatch Breadcrumb & Action Controls
            Refined with larger, more prominent controls matching reference
           ================================================================ */}
        <header className="shrink-0 flex flex-col md:flex-row items-start md:items-center justify-between gap-2.5 pb-0.5">
          <div>
            <div className="text-[10px] font-mono tracking-wider uppercase text-neutral-400 font-semibold">
              OPERATIONS / DISPATCH
            </div>
            <h1 className="text-2xl sm:text-[26px] font-semibold tracking-tight text-[#111113] mt-0.5 leading-tight font-sans">
              Dispatch
            </h1>
          </div>

          {/* Header Right Controls */}
          <div className="flex items-center flex-wrap gap-2.5">
            {/* Search Input - Enlarged & wider */}
            <div className="relative flex items-center bg-[#F3F4F6] rounded-full pl-3.5 pr-3 h-9 sm:h-9.5 text-[12.5px] text-[#111113] w-56 sm:w-68">
              <Search className="w-4 h-4 text-neutral-400 mr-2 pointer-events-none shrink-0" />
              <input
                type="text"
                value={actionSearch}
                onChange={(e) => setActionSearch(e.target.value)}
                placeholder="Search vehicle, policy, action..."
                className="bg-transparent border-none outline-none text-[12.5px] text-[#111113] placeholder-neutral-400 w-full font-sans"
              />
              <span className="text-[10px] font-mono text-neutral-400 font-medium pointer-events-none select-none pl-1 shrink-0">
                ⌘K
              </span>
            </div>

            {/* Monitoring Pill - Balanced height */}
            <div className="flex items-center gap-2 bg-white border border-neutral-200/90 rounded-full px-3.5 h-9 sm:h-9.5 shadow-2xs text-[12px] select-none">
              <div className="w-4.5 h-4.5 rounded-full bg-[#0F1026] flex items-center justify-center text-[#6C3BFF] shrink-0">
                <Sparkles className="w-3 h-3 fill-[#6C3BFF]" />
              </div>
              <span className="text-neutral-800 font-medium whitespace-nowrap">
                {liveActions.length} actions
              </span>
              <span className="text-neutral-300">|</span>
              <span className="text-[#6C3BFF] font-semibold whitespace-nowrap">
                {pendingActionsCount} pending
              </span>
            </div>

            {/* Auto-assign Button */}
            <button 
              onClick={() => setIsAutoAssignOpen(true)}
              className="h-9 sm:h-9.5 px-4 bg-white border border-neutral-200/90 hover:bg-neutral-50 text-neutral-800 text-[12px] font-semibold rounded-full shadow-2xs transition-colors cursor-pointer whitespace-nowrap"
            >
              Auto-assign 12
            </button>

            {/* + New Shipment Button */}
            <button
              onClick={() => onNavigate('new-shipment')}
              className="h-9 sm:h-9.5 px-4.5 flex items-center gap-1.5 bg-[#6C3BFF] hover:bg-[#5828E8] text-white text-[12px] font-semibold rounded-full shadow-xs shadow-[#6C3BFF]/25 transition-all cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              <span>New shipment</span>
            </button>

            {/* Notifications Button */}
            <button className="relative w-9 h-9 sm:w-9.5 sm:h-9.5 rounded-full border border-neutral-200/90 bg-white flex items-center justify-center text-neutral-700 hover:bg-neutral-50 transition-colors cursor-pointer shadow-2xs shrink-0">
              <Bell className="w-4 h-4" />
              <span className="absolute -top-1 -right-0.5 bg-[#F0484A] text-white text-[9px] font-bold rounded-full w-4 h-4 flex items-center justify-center shadow-xs">
                {liveActions.filter((a) => a.status === 'PENDING_APPROVAL').length}
              </span>
            </button>

            {/* Help Button */}
            <button className="w-9 h-9 sm:w-9.5 sm:h-9.5 rounded-full border border-neutral-200/90 bg-white flex items-center justify-center text-neutral-700 hover:bg-neutral-50 transition-colors cursor-pointer shadow-2xs shrink-0">
              <HelpCircle className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* ================================================================
            3-COLUMN DISPATCH DESK LAYOUT
            Proportions: Queue ~23.5% | Center ~51.5% | Agent ~25%
           ================================================================ */}
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row gap-3 items-stretch w-full">
          {/* -------------------------------------------------------------
              LEFT COLUMN: DISPATCH QUEUE (~23.5%)
             ------------------------------------------------------------- */}
          <div className="w-full lg:w-[23.5%] shrink-0 flex flex-col gap-2 min-h-0 lg:h-full overflow-hidden">
            <div className="shrink-0 flex items-center justify-between">
              <div>
                <h2 className="text-[15px] font-bold text-[#111113]">Dispatch queue</h2>
                <p className="text-[11px] text-neutral-400 mt-0.5">
                  {liveDispatchShipments.length} loads • {atRiskCount} need attention
                </p>
              </div>
              <button
                className="w-8 h-8 rounded-full border border-neutral-200/80 bg-white flex items-center justify-center text-neutral-500 hover:text-neutral-800 shadow-2xs transition-colors cursor-pointer"
                title="Sort"
              >
                <ArrowUpDown className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Queue Filter Tabs */}
            <div className="shrink-0 flex items-center gap-1.5 text-[11px] font-medium">
              <button
                onClick={() => setSelectedQueue('all')}
                className={`h-7 px-3.5 rounded-full transition-all cursor-pointer ${
                  selectedQueue === 'all'
                    ? 'bg-[#111113] text-white font-bold'
                    : 'bg-white border border-neutral-200 text-neutral-600 hover:bg-neutral-100'
                }`}
              >
                ✓ All {liveDispatchShipments.length}
              </button>
              <button
                onClick={() => setSelectedQueue('atrisk')}
                className={`h-7 px-3.5 rounded-full transition-all cursor-pointer ${
                  selectedQueue === 'atrisk'
                    ? 'bg-[#111113] text-white font-bold'
                    : 'bg-white border border-neutral-200 text-neutral-600 hover:bg-neutral-100'
                }`}
              >
                At risk {atRiskCount}
              </button>
              <button
                onClick={() => setSelectedQueue('priority')}
                className={`h-7 px-3.5 rounded-full transition-all cursor-pointer ${
                  selectedQueue === 'priority'
                    ? 'bg-[#111113] text-white font-bold'
                    : 'bg-white border border-neutral-200 text-neutral-600 hover:bg-neutral-100'
                }`}
              >
                Priority {priorityCount}
              </button>
            </div>

            {/* Queue Cards List - Independently Scrollable within fixed container */}
            <div className="flex-1 min-h-0 overflow-y-auto pr-1 space-y-2.5 pb-0.5">
              {visibleShipments.map((shipment) => {
                const isSelected = shipment.id === selectedShipmentId;

                // Color accents per customer
                const iconBg =
                  shipment.id === 'SF-48291'
                    ? 'bg-[#6C3BFF]'
                    : shipment.id === 'SF-49281'
                    ? 'bg-[#F59E0B]'
                    : shipment.id === 'SF-49305'
                    ? 'bg-[#111113]'
                    : 'bg-[#10B981]';

                const iconElement =
                  shipment.id === 'SF-48291' ? (
                    <Package className="w-4.5 h-4.5 text-white" />
                  ) : shipment.id === 'SF-49281' ? (
                    <Building2 className="w-4.5 h-4.5 text-white" />
                  ) : shipment.id === 'SF-49305' ? (
                    <Star className="w-4 h-4 text-white fill-white" />
                  ) : (
                    <Package className="w-4.5 h-4.5 text-white" />
                  );

                return (
                  <div
                    key={shipment.id}
                    onClick={() => handleCardClick(shipment.id)}
                    className={`bg-white rounded-[20px] p-3.5 sm:p-4 transition-all cursor-pointer relative ${
                      isSelected
                        ? 'border-2 border-[#6C3BFF] shadow-sm ring-2 ring-[#6C3BFF]/15'
                        : 'border border-neutral-200/90 shadow-2xs hover:border-neutral-300'
                    }`}
                  >
                    {/* Top row: ID & Status badge */}
                    <div className="flex items-center justify-between">
                      <span className="text-[13.5px] font-bold text-[#111113] tracking-tight">
                        {shipment.id}
                      </span>
                      {shipment.status === 'at_risk' ? (
                        <span className="inline-flex items-center gap-1.5 bg-[#FFFBEB] text-[#B45309] text-[11px] font-semibold px-2.5 py-0.5 rounded-full border border-[#FDE68A]/60">
                          <AlertTriangle className="w-3 h-3 text-[#B45309]" />
                          <span>At Risk</span>
                        </span>
                      ) : shipment.status === 'delayed' ? (
                        <span className="inline-flex items-center gap-1.5 bg-[#FEF2F2] text-[#DC2626] text-[11px] font-semibold px-2.5 py-0.5 rounded-full border border-[#FECACA]">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#DC2626]" />
                          <span>Delayed</span>
                        </span>
                      ) : (
                        <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full">
                          {shipment.statusLabel || 'Active'}
                        </span>
                      )}
                    </div>

                    {/* Customer & Vehicle */}
                    <div className="flex items-center gap-2.5 mt-2.5">
                      <div
                        className={`w-8 h-8 rounded-xl ${iconBg} flex items-center justify-center shrink-0 shadow-2xs`}
                      >
                        {iconElement}
                      </div>
                      <div className="truncate">
                        <span className="text-[14px] font-bold text-[#111113]">
                          {shipment.customerName}
                        </span>
                        {shipment.pallets > 0 && (
                          <span className="font-normal text-neutral-400 text-[12px] ml-1.5">
                            • {shipment.pallets} pallets
                          </span>
                        )}
                      </div>
                    </div>

                    {/* LOCATION CONTAINER: Distinct subtle grey rounded box matching Reference */}
                    {shipment.origin && shipment.destination && (
                      <div className="mt-2.5 bg-[#F8F9FA] rounded-xl px-3.5 py-2.5 flex flex-col justify-between">
                        {/* Origin Row */}
                        <div className="flex items-center justify-between text-[13px]">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="w-2 h-2 rounded-full bg-[#111113] shrink-0" />
                            <span className="font-medium text-[#111113] truncate">
                              {shipment.origin}
                            </span>
                          </div>
                          <span className="text-neutral-400 font-normal text-[12.5px] shrink-0 pl-2">
                            {shipment.originTime}
                          </span>
                        </div>

                        {/* Connecting vertical line stem */}
                        <div className="ml-[3px] my-0.5 w-[2px] h-3 bg-neutral-200" />

                        {/* Destination Row */}
                        <div className="flex items-center justify-between text-[13px]">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="w-2 h-2 rounded-full border-2 border-[#6C3BFF] bg-white shrink-0" />
                            <span className="font-medium text-[#111113] truncate">
                              {shipment.destination}
                            </span>
                          </div>
                          <span
                            className={`font-semibold text-[12.5px] shrink-0 pl-2 ${
                              shipment.status === 'at_risk'
                                ? 'text-[#B45309]'
                                : shipment.status === 'delayed'
                                ? 'text-[#DC2626]'
                                : 'text-neutral-500'
                            }`}
                          >
                            {shipment.destinationTime}
                          </span>
                        </div>
                      </div>
                    )}

                    {/* Bottom row: Driver / Unassigned status + Signal level */}
                    <div className="mt-2.5 pt-2 border-t border-neutral-100 flex items-center justify-between text-[12px]">
                      {shipment.driverName ? (
                        <div className="flex items-center gap-2">
                          {shipment.driverAvatar && (
                            <img
                              src={shipment.driverAvatar}
                              alt={shipment.driverName}
                              className="w-6 h-6 rounded-full object-cover shadow-2xs"
                            />
                          )}
                          <span className="text-[#374151] font-medium text-[12.5px]">
                            {shipment.driverName}
                          </span>
                        </div>
                      ) : (
                        <span className="text-[#6C3BFF] font-semibold text-[12px]">
                          {shipment.unassignedText || 'Unassigned'}
                        </span>
                      )}
                      <div className="flex items-center gap-2">
                        <div
                          className={`flex items-center gap-1.5 font-semibold text-[12px] ${
                            shipment.riskLevel === 'High'
                              ? 'text-[#DC2626]'
                              : shipment.riskLevel === 'Medium'
                              ? 'text-[#B45309]'
                              : 'text-[#059669]'
                          }`}
                        >
                          <SignalBars level={shipment.riskLevel} />
                          <span>{shipment.riskLevel}</span>
                        </div>
                        {onOpenShipmentDetail && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenShipmentDetail(shipment.id);
                            }}
                            className="text-[10.5px] font-semibold text-[#6C3BFF] hover:underline bg-[#F5F0FF] px-2 py-0.5 rounded-full cursor-pointer"
                          >
                            View →
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* -------------------------------------------------------------
              MIDDLE COLUMN: MAP & DRIVER TIMELINE (~51.5%)
              Flexible Map + Fixed 200px Timeline aligned to bottom boundary
             ------------------------------------------------------------- */}
          <div className="w-full lg:flex-1 min-w-0 flex flex-col gap-2.5 min-h-0 lg:h-full">
            {/* Real Live Fleet Map Card */}
            <div className="bg-white border border-neutral-200/80 rounded-2xl overflow-hidden shadow-xs relative h-[440px] lg:h-auto lg:flex-1 min-h-[340px]">
              <LiveFleetMap
                variant="dispatch"
                selectedVehicleId={selectedLiveVehicleId || selectedShipment.vehicleId}
                selectedShipment={selectedShipment}
                onSelectVehicle={(id) => {
                  setSelectedLiveVehicleId(id);
                  const match = DISPATCH_SHIPMENTS.find((s) => s.vehicleId === id);
                  if (match) setSelectedShipmentId(match.id);
                }}
                onApproveDetour={() => handleOpenApproval(selectedShipment.id)}
                onCompareDetour={() => handleOpenApproval(selectedShipment.id, true)}
              />
            </div>

            {/* Driver Timeline Gantt Card (200px) */}
            <div className="bg-white border border-neutral-200/80 rounded-2xl p-3 shadow-xs flex flex-col justify-between relative h-[200px] shrink-0">
              <div className="flex items-center justify-between pb-1.5 border-b border-neutral-100">
                <div>
                  <h3 className="text-xs font-bold text-[#111113]">Driver timeline</h3>
                  <p className="text-[10px] text-neutral-400">
                    Today • 08:00 to 17:00 • AI suggestions are dashed
                  </p>
                </div>
              </div>

              {/* Gantt scale & rows */}
              <div className="relative flex-1 flex flex-col justify-around pt-0.5">
                {/* Time Scale Bar */}
                <div className="flex items-center text-[9px] font-mono text-neutral-400 pb-1 border-b border-neutral-50">
                  <div className="w-[22%] font-semibold uppercase tracking-wider text-neutral-400">
                    DRIVER
                  </div>
                  <div className="w-[78%] relative flex justify-between pr-2">
                    <span className="w-10 text-center">08:00</span>
                    <span className="w-10 text-center">10:00</span>
                    <span className="w-12 text-center relative -ml-1">
                      <span className="bg-[#6C3BFF] text-white text-[8.5px] font-bold px-2 py-0.5 rounded-md shadow-xs inline-block">
                        11:58
                      </span>
                    </span>
                    <span className="w-10 text-center">14:00</span>
                    <span className="w-10 text-center">16:00</span>
                  </div>
                </div>

                {/* Global Vertical Current Time Needle */}
                <div
                  className="absolute top-5 bottom-1 w-[1.5px] bg-[#6C3BFF] z-20 pointer-events-none"
                  style={{ left: 'calc(22% + 78% * 0.44)' }}
                />

                {/* Marcus Row (SF-48291) */}
                <div
                  onClick={() => handleCardClick('SF-48291')}
                  className={`flex items-center py-1 border-b border-neutral-50 cursor-pointer rounded-lg px-1 transition-colors ${
                    selectedShipmentId === 'SF-48291' ? 'bg-[#F9F7FE]' : 'hover:bg-neutral-50'
                  }`}
                >
                  <div className="w-[22%] flex items-center gap-1.5 pr-2">
                    <img
                      src="/avatar-marcus.png"
                      alt="Marcus"
                      className="w-5 h-5 rounded-full object-cover shrink-0"
                    />
                    <div className="truncate">
                      <div className="text-[10.5px] font-bold text-[#111113] leading-none">
                        Marcus J.
                      </div>
                      <div className="text-[9px] font-mono text-neutral-400 mt-0.5">SF-48291</div>
                    </div>
                  </div>
                  <div className="w-[78%] flex items-center gap-1 h-6">
                    <div className="w-[18%] h-6 bg-neutral-100 rounded-md text-[9px] font-mono text-neutral-600 flex items-center justify-center font-medium">
                      48117
                    </div>
                    <div
                      className={`w-[48%] h-6 rounded-md text-[9px] font-mono flex items-center justify-center font-bold shadow-xs transition-all ${
                        selectedShipmentId === 'SF-48291'
                          ? 'bg-[#6C3BFF] text-white ring-2 ring-[#6C3BFF]/40'
                          : 'bg-[#6C3BFF] text-white'
                      }`}
                    >
                      48291
                    </div>
                    <div className="border border-[#F0484A] text-[#F0484A] text-[8.5px] font-bold px-1.5 py-0.5 rounded-full bg-red-50/50">
                      +47m
                    </div>
                  </div>
                </div>

                {/* Emily Row (SF-49281) */}
                <div
                  onClick={() => handleCardClick('SF-49281')}
                  className={`flex items-center py-1 border-b border-neutral-50 cursor-pointer rounded-lg px-1 transition-colors ${
                    selectedShipmentId === 'SF-49281' ? 'bg-[#F9F7FE]' : 'hover:bg-neutral-50'
                  }`}
                >
                  <div className="w-[22%] flex items-center gap-1.5 pr-2">
                    <img
                      src="/avatar-emily.png"
                      alt="Emily"
                      className="w-5 h-5 rounded-full object-cover shrink-0"
                    />
                    <div className="truncate">
                      <div className="text-[10.5px] font-bold text-[#111113] leading-none">
                        Emily R.
                      </div>
                      <div className="text-[9px] font-mono text-neutral-400 mt-0.5">SF-49281</div>
                    </div>
                  </div>
                  <div className="w-[78%] flex items-center gap-1 h-6">
                    <div className="w-[28%] h-6 bg-neutral-100 rounded-md text-[9px] font-mono text-neutral-600 flex items-center justify-center font-medium">
                      49102
                    </div>
                    <div
                      className={`w-[22%] h-6 rounded-md text-[9px] font-mono flex items-center justify-center font-bold shadow-xs transition-all ${
                        selectedShipmentId === 'SF-49281'
                          ? 'bg-[#F0484A] text-white ring-2 ring-[#F0484A]/40'
                          : 'bg-[#F0484A] text-white'
                      }`}
                    >
                      49281
                    </div>
                    <div className="border border-[#6C3BFF] border-dashed text-[#6C3BFF] text-[8.5px] font-semibold px-2 py-0.5 rounded-full bg-[#FAF5FF]">
                      • Reassign
                    </div>
                  </div>
                </div>

                {/* Luis Row (Available / Suggestions) */}
                <div
                  onClick={() => handleCardClick('SF-49305')}
                  className={`flex items-center py-1 cursor-pointer rounded-lg px-1 transition-colors ${
                    selectedShipmentId === 'SF-49305' ? 'bg-[#F9F7FE]' : 'hover:bg-neutral-50'
                  }`}
                >
                  <div className="w-[22%] flex items-center gap-1.5 pr-2">
                    <img
                      src="/avatar-luis.png"
                      alt="Luis"
                      className="w-5 h-5 rounded-full object-cover shrink-0"
                    />
                    <div className="truncate">
                      <div className="text-[10.5px] font-bold text-[#111113] leading-none">
                        Luis H.
                      </div>
                      <div className="text-[9px] font-medium text-emerald-600 mt-0.5">
                        Available
                      </div>
                    </div>
                  </div>
                  <div className="w-[78%] flex items-center gap-1.5 h-6">
                    <div className="w-[22%] h-6 bg-neutral-100 rounded-md text-[9px] font-mono text-neutral-600 flex items-center justify-center font-medium">
                      48874
                    </div>
                    <div className="w-[12%]" />
                    <div
                      className={`h-6 px-2.5 border border-dashed rounded-md text-[9px] font-mono flex items-center justify-center font-bold transition-all ${
                        selectedShipmentId === 'SF-49305'
                          ? 'border-[#6C3BFF] text-[#6C3BFF] bg-[#F5F0FF] ring-2 ring-[#6C3BFF]/40'
                          : 'border-[#6C3BFF] text-[#6C3BFF] bg-[#FAF5FF]'
                      }`}
                    >
                      • 49305
                    </div>
                    <div
                      className={`h-6 px-2.5 border border-dashed rounded-md text-[9px] font-mono flex items-center justify-center font-bold transition-all ${
                        selectedShipmentId === 'SF-49281'
                          ? 'border-[#6C3BFF] text-[#6C3BFF] bg-[#F5F0FF] ring-2 ring-[#6C3BFF]/40'
                          : 'border-[#6C3BFF] text-[#6C3BFF] bg-[#FAF5FF]'
                      }`}
                    >
                      • 49281
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* -------------------------------------------------------------
              RIGHT COLUMN: DISPATCH AGENT PANEL (~25%)
              Compact Lavender Surface (#F5F0FF) with Independently Scrollable Action Cards
             ------------------------------------------------------------- */}
          <div className="w-full lg:w-[25%] shrink-0 flex flex-col bg-[#F5F0FF] border border-[#E8E1FC] rounded-2xl p-3 sm:p-3.5 shadow-xs min-h-0 lg:h-full overflow-hidden">
            {/* Agent Header */}
            <div className="shrink-0 flex items-center justify-between pb-2 border-b border-[#E8E1FC]">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-6 h-6 rounded-full bg-[#0F1026] flex items-center justify-center text-[#6C3BFF] shadow-xs shrink-0">
                  <Sparkles className="w-3 h-3 fill-[#6C3BFF]" />
                </div>
                <div className="min-w-0">
                  <div className="text-[13px] font-bold text-[#111113] truncate">Dispatch Agent</div>
                  <div className="text-[9.5px] font-mono text-[#6C3BFF] font-bold tracking-wider mt-0.5 truncate">
                    {pendingActionsCount > 0
                      ? `${pendingActionsCount} ACTION${pendingActionsCount > 1 ? 'S' : ''} NEED YOU`
                      : dynamicCards.length > 0
                      ? `${dynamicCards.length} ACTIONS TRACKED`
                      : 'ALL ACTIONS UP TO DATE'}
                  </div>
                </div>
              </div>
              <span className="inline-flex items-center gap-1 bg-white/90 border border-[#EDE9FE] text-[#6C3BFF] text-[9.5px] font-semibold px-2 py-0.5 rounded-full shadow-2xs shrink-0">
                <Lock className="w-2.5 h-2.5" />
                <span>Approve first</span>
              </span>
            </div>

            {/* Dynamic Action Proposals Container - Independently Scrollable */}
            <div className="flex-1 min-h-0 overflow-y-auto pr-1 space-y-2.5 mt-2.5">
              {dynamicCards.map((card, index) => (
                <div
                  key={card.id}
                  onClick={() => handleCardClick(card.id)}
                  className={`rounded-2xl p-3 bg-white transition-all cursor-pointer ${
                    selectedShipmentId === card.id
                      ? 'border-2 border-[#6C3BFF] shadow-sm ring-2 ring-[#6C3BFF]/15'
                      : 'border border-[#E8E1FC] shadow-2xs hover:border-[#6C3BFF]/50'
                  }`}
                >
                  <div className="flex items-start gap-2">
                    <span className="w-5.5 h-5.5 rounded-full bg-[#6C3BFF] text-white font-mono text-[10.5px] font-bold flex items-center justify-center shrink-0 shadow-2xs">
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <div className="flex-1 min-w-0">
                      <div className="text-[12.5px] font-bold text-[#111113] leading-snug">
                        {card.title}
                      </div>
                      <p className="text-[11.5px] text-neutral-600 mt-1 leading-snug font-normal">
                        {card.reason}
                      </p>
                      <div className="mt-2 flex items-center gap-1.5 flex-wrap">
                        <span className="inline-flex items-center bg-[#ECFDF5] text-[#059669] text-[10.5px] font-bold px-2 py-0.5 rounded-md border border-[#A7F3D0]/60">
                          {card.badge}
                        </span>
                        {card.policy && (
                          <span className="text-[9.5px] font-mono text-neutral-400">
                            {card.policy}
                          </span>
                        )}
                      </div>
                      <div className="mt-2.5 flex items-center gap-1.5 flex-wrap">
                        {card.status === 'APPROVED' || approvedActionIds.includes(card.id) ? (
                          <span className="inline-flex items-center gap-1 bg-emerald-50 text-emerald-700 text-[10.5px] font-bold px-2.5 py-1 rounded-full border border-emerald-200">
                            <Check className="w-3 h-3 stroke-[2.5]" />
                            <span>{card.approvedLabel || 'Approved'}</span>
                          </span>
                        ) : card.status === 'REJECTED' || rejectedActionIds.includes(card.id) ? (
                          <span className="inline-flex items-center gap-1 bg-neutral-100 text-neutral-500 text-[10.5px] font-bold px-2.5 py-1 rounded-full border border-neutral-200">
                            <X className="w-3 h-3 stroke-[2.5]" />
                            <span>{card.rejectedLabel || 'Dismissed'}</span>
                          </span>
                        ) : card.status === 'VERIFIED' ? (
                          <span className="inline-flex items-center gap-1 bg-emerald-50 text-emerald-700 text-[10.5px] font-bold px-2.5 py-1 rounded-full border border-emerald-200">
                            <Check className="w-3 h-3 stroke-[2.5]" />
                            <span>Verified · in transit</span>
                          </span>
                        ) : card.status === 'DISPATCHED' ? (
                          <span className="inline-flex items-center gap-1 bg-purple-50 text-[#6C3BFF] text-[10.5px] font-bold px-2.5 py-1 rounded-full border border-purple-200">
                            <Check className="w-3 h-3 stroke-[2.5]" />
                            <span>Dispatched</span>
                          </span>
                        ) : (
                          <>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleApproveCard(card);
                              }}
                              disabled={busyActionId === card.actionId}
                              className="bg-[#111113] hover:bg-black text-white text-[11px] font-semibold px-3.5 py-1 rounded-full transition-colors cursor-pointer shadow-xs disabled:opacity-50"
                            >
                              {busyActionId === card.actionId ? 'Approving...' : 'Approve'}
                            </button>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleReviewCard(card);
                              }}
                              className="bg-white border border-neutral-300 hover:border-neutral-400 text-neutral-800 text-[11px] font-medium px-3 py-1 rounded-full hover:bg-neutral-50 cursor-pointer shadow-2xs"
                            >
                              Review
                            </button>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDismissCard(card);
                              }}
                              disabled={busyActionId === card.actionId}
                              className="text-neutral-500 hover:text-neutral-700 text-[11px] font-medium px-1.5 py-1 cursor-pointer transition-colors"
                            >
                              Dismiss
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Sub-section: AUTO-HANDLED • NO APPROVAL NEEDED */}
            <div className="shrink-0 mt-2.5 pt-2.5 border-t border-[#E8E1FC]">
              <div className="text-[9.5px] font-mono uppercase tracking-wider text-neutral-400 font-semibold mb-1.5">
                AUTO-HANDLED · NO APPROVAL NEEDED
              </div>
              <ul className="space-y-1.5 text-[11px] text-neutral-700">
                <li className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 min-w-0">
                    <span className="w-3.5 h-3.5 rounded-full bg-[#10B981] text-white flex items-center justify-center text-[9px] font-bold shrink-0 shadow-2xs">
                      <Check className="w-2.5 h-2.5 stroke-[3]" />
                    </span>
                    <span className="truncate">Flagged 7 delays and opened exceptions</span>
                  </span>
                  <span className="text-[10.5px] font-mono text-neutral-400 pl-2 shrink-0">10:38</span>
                </li>
                <li className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 min-w-0">
                    <span className="w-3.5 h-3.5 rounded-full bg-[#10B981] text-white flex items-center justify-center text-[9px] font-bold shrink-0 shadow-2xs">
                      <Check className="w-2.5 h-2.5 stroke-[3]" />
                    </span>
                    <span className="truncate">Drafted 4 customer ETA updates</span>
                  </span>
                  <span className="text-[10.5px] font-mono text-neutral-400 pl-2 shrink-0">10:36</span>
                </li>
                <li className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 min-w-0">
                    <span className="w-3.5 h-3.5 rounded-full bg-[#10B981] text-white flex items-center justify-center text-[9px] font-bold shrink-0 shadow-2xs">
                      <Check className="w-2.5 h-2.5 stroke-[3]" />
                    </span>
                    <span className="truncate">Checked 212 ELD logs for hours conflicts</span>
                  </span>
                  <span className="text-[10.5px] font-mono text-neutral-400 pl-2 shrink-0">10:30</span>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </div>

      {/* Auto-assign Modal */}
      <AutoAssignModal
        isOpen={isAutoAssignOpen}
        onClose={() => setIsAutoAssignOpen(false)}
      />

      {/* Route Approval Modal */}
      {approvalModalData && (
        <RouteApprovalModal
          isOpen={isRouteApprovalOpen}
          onClose={() => setIsRouteApprovalOpen(false)}
          data={approvalModalData}
          onApprove={handleApproveRoute}
          onReject={handleRejectRoute}
        />
      )}

      {/* Confirmation Toast */}
      <AnimatePresence>
        {toastMessage && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 bg-[#111113] text-white px-5 py-3 rounded-full shadow-2xl text-xs font-semibold flex items-center gap-2 border border-neutral-700 pointer-events-none"
          >
            <span>{toastMessage}</span>
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  );
};
