import React, { useEffect, useRef, useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Sparkles, Check, Layers, Maximize2, Navigation, AlertTriangle, Clock, MapPin } from 'lucide-react';
import { EASE_PREMIUM } from '../../utils/motionVariants';
import {
  fleetforgeApi,
  LiveIncident,
  LivePlannedRoute,
  LiveRouteProposal,
  ReverseGeocodeResult,
  subscribeToIncidentUpdates,
} from '../../services/fleetforgeApi';

export interface VehicleMarkerData {
  id: string;
  driverName: string;
  avatar: string;
  shipmentId: string;
  status: 'at_risk' | 'delayed' | 'in_transit' | 'arriving';
  speedMph: number;
  speedDelta?: string;
  coords: [number, number];
  heading?: number;
  destination: string;
}

export interface SelectedShipmentData {
  id: string;
  customerName: string;
  pallets: number;
  origin: string;
  originTime: string;
  destination: string;
  destinationTime: string;
  status: 'at_risk' | 'delayed' | 'booked';
  statusLabel: string;
  driverName?: string;
  vehicleId?: string | null;
  riskLevel: 'Low' | 'Medium' | 'High';
  isUnassigned?: boolean;
  unassignedText?: string;
  currentHighway?: string;
  currentDelayMins?: number;
  currentEta?: string;
  detourHighway?: string;
  detourSavingsMins?: number;
  detourEta?: string;
  recommendationTitle?: string;
}

interface LiveFleetMapProps {
  variant?: 'overview' | 'dispatch' | 'tracking';
  selectedVehicleId?: string | null;
  selectedShipment?: SelectedShipmentData | null;
  onSelectVehicle?: (id: string) => void;
  className?: string;
  showDetour?: boolean;
  onApproveDetour?: () => void;
  onCompareDetour?: () => void;
  isInitialEntrance?: boolean;
}

// Preset vehicles exported for backwards compatibility
export const FLEET_VEHICLES: VehicleMarkerData[] = [
  {
    id: 'FF-639',
    driverName: 'Anil Choudhary',
    avatar: '/avatar-marcus.png',
    shipmentId: 'SHP-IN-639',
    status: 'in_transit',
    speedMph: 48,
    coords: [13.075, 77.41],
    heading: 140,
    destination: 'Electronic City, Bengaluru',
  },
  {
    id: 'FF-625',
    driverName: 'Praveen Shetty',
    avatar: '/avatar-emily.png',
    shipmentId: 'SHP-IN-625',
    status: 'delayed',
    speedMph: 24,
    coords: [13.007, 77.665],
    heading: 90,
    destination: 'Whitefield Cargo Terminal',
  },
];

// Helper: Haversine distance in km
function getDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

// Helper: Calculate progress along route polyline
function calculateRouteProgress(
  vehicleCoords: [number, number],
  routeCoords: [number, number][],
  totalDistanceMeters: number
): { progressPct: number; remainingKm: number } {
  if (!routeCoords || routeCoords.length < 2) {
    return { progressPct: 45, remainingKm: Math.round((totalDistanceMeters || 40000) / 1000) };
  }

  let minIdx = 0;
  let minDist = Infinity;
  for (let i = 0; i < routeCoords.length; i++) {
    const dist = getDistanceKm(vehicleCoords[0], vehicleCoords[1], routeCoords[i][0], routeCoords[i][1]);
    if (dist < minDist) {
      minDist = dist;
      minIdx = i;
    }
  }

  const traversedRatio = routeCoords.length > 1 ? minIdx / (routeCoords.length - 1) : 0;
  const progressPct = Math.min(100, Math.max(5, Math.round(traversedRatio * 100)));
  const totalKm = (totalDistanceMeters || 45000) / 1000;
  const remainingKm = Math.max(0, Math.round(totalKm * (1 - traversedRatio) * 10) / 10);

  return { progressPct, remainingKm };
}

export const LiveFleetMap: React.FC<LiveFleetMapProps> = ({
  variant = 'overview',
  selectedVehicleId = null,
  selectedShipment = null,
  onSelectVehicle,
  className = '',
  showDetour = true,
  onApproveDetour,
  onCompareDetour,
  isInitialEntrance = false,
}) => {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markersRef = useRef<{ [key: string]: L.Marker }>({});
  const clusterMarkersRef = useRef<L.Marker[]>([]);
  const endpointMarkersRef = useRef<L.Marker[]>([]);
  const polylinesRef = useRef<L.Polyline[]>([]);
  const liveIncidentLayersRef = useRef<L.Layer[]>([]);
  const hasFitBoundsRef = useRef<boolean>(false);
  const lastCenteredVehicleIdRef = useRef<string | null>(null);

  // Active state
  const [vehicles, setVehicles] = useState<VehicleMarkerData[]>([]);
  const [liveIncidents, setLiveIncidents] = useState<LiveIncident[]>([]);
  const [activeVehicle, setActiveVehicle] = useState<string | null>(selectedVehicleId || null);
  const [activeFilter, setActiveFilter] = useState<'all' | 'delayed' | 'at_risk' | 'warehouses'>('all');
  const [isMapReady, setIsMapReady] = useState(false);
  const [currentZoom, setCurrentZoom] = useState<number>(10);

  // Live Journey & Route Intelligence State
  const [activePlannedRoute, setActivePlannedRoute] = useState<LivePlannedRoute | null>(null);
  const [activeProposals, setActiveProposals] = useState<LiveRouteProposal[]>([]);
  const [reverseGeocodedPlace, setReverseGeocodedPlace] = useState<string>('');
  const [isLoadingRoute, setIsLoadingRoute] = useState<boolean>(false);

  // Sync prop changes for selectedVehicleId
  useEffect(() => {
    setActiveVehicle(selectedVehicleId || null);
  }, [selectedVehicleId]);

  // Sync prop changes for selectedShipment vehicleId
  useEffect(() => {
    if (selectedShipment?.vehicleId) {
      setActiveVehicle(selectedShipment.vehicleId);
    }
  }, [selectedShipment]);

  // Initialize Leaflet Map (Centered in Indian Logistics Corridor)
  useEffect(() => {
    if (!mapContainerRef.current) return;

    // Center on Karnataka / Bengaluru logistics hub
    const initialCenter: [number, number] = [13.08, 77.52];
    const initialZoom = variant === 'overview' ? 9 : 10;

    const map = L.map(mapContainerRef.current, {
      center: initialCenter,
      zoom: initialZoom,
      zoomControl: false,
      attributionControl: false,
      fadeAnimation: true,
      zoomAnimation: true,
    });

    mapInstanceRef.current = map;

    // ESRI World Light Gray Canvas for crisp, watermark-free enterprise SaaS styling
    L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}',
      { maxZoom: 16 }
    ).addTo(map);

    // Reference labels layer for clean highway & city typography
    L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
      { maxZoom: 16, pane: 'overlayPane' }
    ).addTo(map);

    map.on('zoomend', () => {
      setCurrentZoom(map.getZoom());
    });

    setIsMapReady(true);

    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize();
    });
    resizeObserver.observe(mapContainerRef.current);

    return () => {
      resizeObserver.disconnect();
      map.remove();
      mapInstanceRef.current = null;
    };
  }, [variant]);

  // Live backend fleet & incident polling (every 3s from real Kafka stream)
  useEffect(() => {
    let mounted = true;

    const loadLiveFleetAndIncidents = async () => {
      try {
        const [vehRes, incRes] = await Promise.all([
          fleetforgeApi.getFleetVehicles(100),
          fleetforgeApi.getActiveIncidents(50),
        ]);

        if (!mounted) return;

        const incidents = incRes?.items ?? [];
        setLiveIncidents(incidents);

        const affectedIds = new Set<string>();
        incidents.forEach((inc) => {
          inc.affected_vehicles_live?.forEach((av) => affectedIds.add(av.vehicle_id));
        });

        if (vehRes?.items?.length) {
          const mapped: VehicleMarkerData[] = vehRes.items
            .filter((v) => v.latitude != null && v.longitude != null)
            .map((v) => {
              const isAffected = affectedIds.has(v.vehicle_id);
              const mappedStatus: VehicleMarkerData['status'] = isAffected
                ? 'at_risk'
                : v.status === 'CRITICAL'
                ? 'delayed'
                : v.status === 'WARNING'
                ? 'at_risk'
                : 'in_transit';

              return {
                id: v.vehicle_id,
                driverName: v.assigned_driver || `${v.make} ${v.model}`,
                avatar: '/avatar-marcus.png',
                shipmentId: v.assigned_delivery || v.registration_number || v.vehicle_id,
                status: mappedStatus,
                speedMph: Math.round(v.current_speed ?? 0),
                speedDelta: isAffected ? 'INCIDENT' : `${Math.round(v.current_speed ?? 0)} km/h`,
                coords: [v.latitude as number, v.longitude as number],
                heading: v.heading ?? 0,
                destination: v.status,
              };
            });

          setVehicles(mapped);

          // Auto-select first vehicle only for non-tracking views if none selected
          if (!activeVehicle && mapped.length > 0 && variant !== 'tracking') {
            setActiveVehicle(mapped[0].id);
          }

          // Initial fit bounds over all real vehicles if in overview or dispatch
          if (mapInstanceRef.current && !hasFitBoundsRef.current && mapped.length > 0) {
            hasFitBoundsRef.current = true;
            if (variant !== 'tracking' || !activeVehicle) {
              const bounds = L.latLngBounds(mapped.map((m) => m.coords));
              mapInstanceRef.current.fitBounds(bounds, { padding: [40, 40], maxZoom: 11 });
            }
          }
        }
      } catch (err) {
        console.error('Failed to load fleet telemetry:', err);
      }
    };

    loadLiveFleetAndIncidents();
    const timer = setInterval(loadLiveFleetAndIncidents, 3000);
    const unsub = subscribeToIncidentUpdates(() => loadLiveFleetAndIncidents());

    return () => {
      mounted = false;
      clearInterval(timer);
      unsub();
    };
  }, [activeVehicle, variant]);

  // Fetch Authoritative Planned Route and Alternatives when activeVehicle changes
  useEffect(() => {
    if (!activeVehicle) {
      setActivePlannedRoute(null);
      setActiveProposals([]);
      return;
    }

    let isMounted = true;
    setIsLoadingRoute(true);

    async function fetchRouteData() {
      try {
        const [routeData, altData] = await Promise.all([
          fleetforgeApi.getVehicleActiveRoute(activeVehicle!).catch(() => null),
          fleetforgeApi.getVehicleRouteAlternatives(activeVehicle!).catch(() => []),
        ]);

        if (!isMounted) return;

        setActivePlannedRoute(routeData);
        setActiveProposals(altData || []);
        setIsLoadingRoute(false);
      } catch {
        if (isMounted) setIsLoadingRoute(false);
      }
    }

    fetchRouteData();

    return () => {
      isMounted = false;
    };
  }, [activeVehicle]);

  // Reverse Geocode Selected Vehicle Coordinates
  useEffect(() => {
    if (!activeVehicle) {
      setReverseGeocodedPlace('');
      return;
    }
    const v = vehicles.find((item) => item.id === activeVehicle);
    if (!v) return;

    let isMounted = true;
    fleetforgeApi.reverseGeocode(v.coords[0], v.coords[1]).then((res) => {
      if (isMounted && res) {
        const place =
          res.street && res.city
            ? `${res.street}, ${res.city}`
            : res.subdivision
            ? `${res.subdivision}, ${res.city}`
            : res.formatted_address || `${v.coords[0].toFixed(3)}, ${v.coords[1].toFixed(3)}`;
        setReverseGeocodedPlace(place);
      }
    });

    return () => {
      isMounted = false;
    };
  }, [activeVehicle, vehicles]);

  // Automatically center and zoom the map around the selected vehicle's latest live Kafka coordinates
  useEffect(() => {
    if (!mapInstanceRef.current || !activeVehicle) {
      lastCenteredVehicleIdRef.current = null;
      return;
    }
    const v = vehicles.find((item) => item.id === activeVehicle);
    if (!v) return;

    if (lastCenteredVehicleIdRef.current !== activeVehicle) {
      lastCenteredVehicleIdRef.current = activeVehicle;
      const targetZoom = variant === 'tracking' ? 14 : 12;
      mapInstanceRef.current.flyTo(v.coords, targetZoom, {
        duration: 0.8,
      });
    }
  }, [activeVehicle, vehicles, variant]);

  // Draw TomTom Active Route & Alternative Detour Polylines
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !isMapReady) return;

    // Clear old lines
    polylinesRef.current.forEach((line) => map.removeLayer(line));
    polylinesRef.current = [];

    // Clear endpoint markers
    endpointMarkersRef.current.forEach((m) => map.removeLayer(m));
    endpointMarkersRef.current = [];

    if (!activeVehicle || !activePlannedRoute || !activePlannedRoute.route_coordinates?.length) {
      return;
    }

    // Coordinates in GeoJSON are [lon, lat], Leaflet requires [lat, lon]
    const primaryLatLngs: [number, number][] = activePlannedRoute.route_coordinates.map((pt) => [
      pt[1],
      pt[0],
    ]);

    // 1. Draw Primary Authoritative Route Line (Dark Slate / Charcoal)
    const primaryLine = L.polyline(primaryLatLngs, {
      color: '#0F172A',
      weight: 4,
      opacity: 0.9,
      smoothFactor: 1,
    }).addTo(map);
    polylinesRef.current.push(primaryLine);

    // 2. Draw Alternative Bypass Route if available (Dashed Purple #6C3BFF)
    const bestProposal = activeProposals?.[0];
    if (showDetour && bestProposal && bestProposal.route_coordinates?.length) {
      const altLatLngs: [number, number][] = bestProposal.route_coordinates.map((pt) => [
        pt[1],
        pt[0],
      ]);
      const detourLine = L.polyline(altLatLngs, {
        color: '#6C3BFF',
        weight: 3.5,
        dashArray: '6, 6',
        opacity: 0.95,
        smoothFactor: 1,
      }).addTo(map);
      polylinesRef.current.push(detourLine);
    }

    // 3. Draw Origin Marker (A - Green Pin)
    if (activePlannedRoute.origin?.coordinates) {
      const originCoords: [number, number] = [
        activePlannedRoute.origin.coordinates[1],
        activePlannedRoute.origin.coordinates[0],
      ];
      const originName = activePlannedRoute.origin.name || activePlannedRoute.origin.city || 'Origin Hub';

      const originIcon = L.divIcon({
        className: 'fleet-origin-marker',
        html: `
          <div class="relative flex flex-col items-center group cursor-pointer">
            <div class="w-6 h-6 rounded-full bg-[#10B981] text-white font-bold text-xs flex items-center justify-center border-2 border-white shadow-md transition-transform group-hover:scale-110">
              A
            </div>
            <div class="whitespace-nowrap bg-[#111113] text-white text-[9px] font-sans font-medium px-2 py-0.5 rounded shadow-sm mt-0.5 pointer-events-none">
              ${originName.split(',')[0]}
            </div>
          </div>
        `,
        iconSize: [28, 40],
        iconAnchor: [14, 28],
      });

      const originMarker = L.marker(originCoords, { icon: originIcon }).addTo(map);
      endpointMarkersRef.current.push(originMarker);
    }

    // 4. Draw Destination Marker (B - Purple Pin)
    if (activePlannedRoute.destination?.coordinates) {
      const destCoords: [number, number] = [
        activePlannedRoute.destination.coordinates[1],
        activePlannedRoute.destination.coordinates[0],
      ];
      const destName = activePlannedRoute.destination.name || activePlannedRoute.destination.city || 'Destination';

      const destIcon = L.divIcon({
        className: 'fleet-dest-marker',
        html: `
          <div class="relative flex flex-col items-center group cursor-pointer">
            <div class="w-6 h-6 rounded-full bg-[#6C3BFF] text-white font-bold text-xs flex items-center justify-center border-2 border-white shadow-md transition-transform group-hover:scale-110">
              B
            </div>
            <div class="whitespace-nowrap bg-[#111113] text-white text-[9px] font-sans font-medium px-2 py-0.5 rounded shadow-sm mt-0.5 pointer-events-none">
              ${destName.split(',')[0]}
            </div>
          </div>
        `,
        iconSize: [28, 40],
        iconAnchor: [14, 28],
      });

      const destMarker = L.marker(destCoords, { icon: destIcon }).addTo(map);
      endpointMarkersRef.current.push(destMarker);
    }
  }, [activeVehicle, activePlannedRoute, activeProposals, showDetour, isMapReady]);

  // Focus Camera Smoothly on Selected Vehicle
  const focusVehicle = (id: string | null) => {
    if (!id || !mapInstanceRef.current) return;
    const v = vehicles.find((item) => item.id === id);
    if (!v) return;
    mapInstanceRef.current.flyTo(v.coords, Math.max(mapInstanceRef.current.getZoom(), 14), {
      duration: 0.8,
    });
  };

  // Render & Update Vehicle Markers
  // When variant === 'tracking': SHOW ONLY THE SELECTED VEHICLE; hide all others!
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !isMapReady) return;

    // Filter vehicles
    const visibleVehicles = vehicles.filter((v) => {
      if (activeFilter === 'delayed') return v.status === 'delayed';
      if (activeFilter === 'at_risk') return v.status === 'at_risk';
      return true;
    });

    // Clear cluster markers from previous frame
    clusterMarkersRef.current.forEach((m) => map.removeLayer(m));
    clusterMarkersRef.current = [];

    // Target vehicles to display
    let targetVehicles: VehicleMarkerData[] = [];

    if (variant === 'tracking') {
      // 1. Initially, if no vehicle selected, show NO vehicles on map.
      // 2. When selected, show ONLY that selected vehicle.
      // 5. Hide all unrelated vehicles.
      if (activeVehicle) {
        const sel = vehicles.find((v) => v.id === activeVehicle);
        if (sel) {
          targetVehicles = [sel];
        }
      }
    } else {
      // Overview & Dispatch variants: normal multi-vehicle / cluster display
      const isClusteringActive = currentZoom < 11;
      const pixelThreshold = 42;
      const clusters: { coords: [number, number]; count: number; vehicles: VehicleMarkerData[] }[] = [];
      const unclusteredVehicles: VehicleMarkerData[] = [];

      if (isClusteringActive) {
        const nonSelected = visibleVehicles.filter((v) => v.id !== activeVehicle);
        const visited = new Set<string>();

        for (let i = 0; i < nonSelected.length; i++) {
          const v1 = nonSelected[i];
          if (visited.has(v1.id)) continue;

          const p1 = map.latLngToContainerPoint(v1.coords);
          const group = [v1];
          visited.add(v1.id);

          for (let j = i + 1; j < nonSelected.length; j++) {
            const v2 = nonSelected[j];
            if (visited.has(v2.id)) continue;

            const p2 = map.latLngToContainerPoint(v2.coords);
            const dist = Math.hypot(p1.x - p2.x, p1.y - p2.y);
            if (dist < pixelThreshold) {
              group.push(v2);
              visited.add(v2.id);
            }
          }

          if (group.length > 1) {
            const avgLat = group.reduce((s, g) => s + g.coords[0], 0) / group.length;
            const avgLon = group.reduce((s, g) => s + g.coords[1], 0) / group.length;
            clusters.push({ coords: [avgLat, avgLon], count: group.length, vehicles: group });
          } else {
            unclusteredVehicles.push(v1);
          }
        }

        // Always render selected vehicle individually
        const selected = visibleVehicles.find((v) => v.id === activeVehicle);
        if (selected) {
          unclusteredVehicles.push(selected);
        }
      } else {
        unclusteredVehicles.push(...visibleVehicles);
      }

      // Render cluster markers for overview/dispatch
      clusters.forEach((c) => {
        const clusterHtml = `
          <div class="relative group cursor-pointer flex items-center justify-center">
            <div class="w-8 h-8 rounded-full bg-[#111113] border-2 border-white text-white font-mono text-[11px] font-bold flex items-center justify-center shadow-md transition-transform group-hover:scale-110">
              ${c.count}
            </div>
          </div>
        `;
        const clusterIcon = L.divIcon({
          className: 'fleet-cluster-marker',
          html: clusterHtml,
          iconSize: [32, 32],
          iconAnchor: [16, 16],
        });
        const marker = L.marker(c.coords, { icon: clusterIcon }).addTo(map);
        marker.on('click', () => {
          map.setView(c.coords, map.getZoom() + 2, { animate: true });
        });
        clusterMarkersRef.current.push(marker);
      });

      targetVehicles = unclusteredVehicles;
    }

    // Remove obsolete individual markers (crucial for removing all other 79 vehicles in tracking mode!)
    Object.keys(markersRef.current).forEach((id) => {
      if (!targetVehicles.some((v) => v.id === id)) {
        map.removeLayer(markersRef.current[id]);
        delete markersRef.current[id];
      }
    });

    // Add or update target markers
    targetVehicles.forEach((v) => {
      const isSelected = v.id === activeVehicle;

      const statusRing =
        v.status === 'at_risk'
          ? 'border-[#F0484A] ring-2 ring-[#F0484A]/30'
          : v.status === 'delayed'
          ? 'border-[#F59E0B] ring-2 ring-[#F59E0B]/30'
          : 'border-[#10B981] ring-2 ring-[#10B981]/30';

      const statusBadge =
        v.status === 'at_risk'
          ? 'bg-[#F0484A]'
          : v.status === 'delayed'
          ? 'bg-[#F59E0B]'
          : 'bg-[#10B981]';

      const iconHtml = `
        <div class="relative group cursor-pointer flex flex-col items-center">
          <!-- Pulse halo for selected or at-risk vehicle -->
          ${
            isSelected
              ? `<span class="absolute -inset-2 rounded-full bg-[#6C3BFF]/30 animate-ping opacity-80"></span>`
              : v.status === 'at_risk'
              ? `<span class="absolute -inset-1.5 rounded-full bg-[#F0484A]/30 animate-ping opacity-75"></span>`
              : ''
          }

          <!-- Micro Truck Callout Pill for Selected Vehicle -->
          ${
            isSelected
              ? `
            <div class="absolute -top-7 left-1/2 -translate-x-1/2 whitespace-nowrap bg-white/95 backdrop-blur-sm border border-neutral-200/90 shadow-md px-2 py-0.5 rounded-full text-[10px] font-mono font-medium text-[#111113] flex items-center gap-1 z-30">
              <span class="w-1.5 h-1.5 rounded-full ${statusBadge}"></span>
              <span class="font-bold">${v.id}</span>
              <span class="text-[#71717A]">• ${v.speedMph} km/h</span>
            </div>
          `
              : ''
          }

          <!-- Vehicle Bubble -->
          <div class="relative ${
            isSelected ? 'w-9 h-9' : 'w-7.5 h-7.5'
          } rounded-full bg-white shadow-md border-2 ${statusRing} overflow-hidden transition-transform duration-200 group-hover:scale-110 flex items-center justify-center">
            <img src="${v.avatar}" alt="${v.driverName}" class="w-full h-full object-cover" />
            <span class="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full ${statusBadge} border-2 border-white"></span>
          </div>

          <!-- Pointer pin -->
          <div class="w-1.5 h-1.5 bg-[#111113] rotate-45 -mt-0.5 shadow-xs"></div>
        </div>
      `;

      const customIcon = L.divIcon({
        className: 'fleet-vehicle-marker',
        html: iconHtml,
        iconSize: [36, 36],
        iconAnchor: [18, 34],
      });

      if (markersRef.current[v.id]) {
        // Synchronize marker coordinates on live Kafka telemetry without losing user selection
        markersRef.current[v.id].setLatLng(v.coords);
        markersRef.current[v.id].setIcon(customIcon);
        markersRef.current[v.id].setZIndexOffset(isSelected ? 1000 : 100);
      } else {
        const marker = L.marker(v.coords, {
          icon: customIcon,
          zIndexOffset: isSelected ? 1000 : 100,
        }).addTo(map);

        marker.on('click', () => {
          setActiveVehicle(v.id);
          onSelectVehicle?.(v.id);
          focusVehicle(v.id);
        });

        markersRef.current[v.id] = marker;
      }
    });
  }, [vehicles, activeVehicle, activeFilter, isMapReady, currentZoom, variant]);

  // Render Live Incidents
  // When variant === 'tracking': ONLY display incident if within configured impact radius of selected vehicle!
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !isMapReady) return;

    liveIncidentLayersRef.current.forEach((layer) => map.removeLayer(layer));
    liveIncidentLayersRef.current = [];

    let incidentsToDisplay: LiveIncident[] = [];

    if (variant === 'tracking') {
      // 4. If an active road incident exists within configured impact radius of that vehicle, display it.
      // 5. Hide all unrelated incidents.
      if (activeVehicle) {
        const selVehicle = vehicles.find((v) => v.id === activeVehicle);
        if (selVehicle) {
          incidentsToDisplay = liveIncidents.filter((inc) => {
            if (inc.latitude == null || inc.longitude == null) return false;

            // Check if backend Fleet Impact engine tagged this vehicle
            const isExplicitlyAffected = inc.affected_vehicles_live?.some(
              (av) => av.vehicle_id === activeVehicle
            );
            if (isExplicitlyAffected) return true;

            // Check geographic distance vs incident impact radius
            const distMeters =
              getDistanceKm(selVehicle.coords[0], selVehicle.coords[1], inc.latitude, inc.longitude) * 1000;
            const impactRadius = inc.radius_meters || 2000;
            return distMeters <= impactRadius;
          });
        }
      } else {
        incidentsToDisplay = [];
      }
    } else {
      // Overview & Dispatch: display all active incidents
      incidentsToDisplay = liveIncidents;
    }

    incidentsToDisplay.forEach((inc) => {
      if (inc.latitude == null || inc.longitude == null) return;

      const sevColor =
        inc.severity === 'CRITICAL'
          ? '#DC2626'
          : inc.severity === 'HIGH'
          ? '#EA580C'
          : inc.severity === 'MODERATE'
          ? '#F59E0B'
          : '#EAB308';

      const circle = L.circle([inc.latitude, inc.longitude], {
        radius: inc.radius_meters || 1200,
        color: sevColor,
        weight: 2,
        fillColor: sevColor,
        fillOpacity: 0.18,
      }).addTo(map);

      const incHtml = `
        <div class="relative flex flex-col items-center">
          <span class="absolute -inset-2 rounded-full animate-ping" style="background-color: ${sevColor}40"></span>
          <div class="relative w-6 h-6 rounded-full text-white flex items-center justify-center shadow-lg border-2 border-white text-[10px] font-bold" style="background-color: ${sevColor}">
            !
          </div>
          <div class="whitespace-nowrap bg-[#111113] text-white text-[9px] font-mono px-2 py-0.5 rounded-full shadow-md mt-1 flex items-center gap-1">
            <span class="w-1.5 h-1.5 rounded-full" style="background-color: ${sevColor}"></span>
            <span>${inc.incident_type}</span>
            <span class="text-neutral-300 font-bold">· ${inc.severity}</span>
          </div>
        </div>
      `;

      const marker = L.marker([inc.latitude, inc.longitude], {
        icon: L.divIcon({
          className: 'fleet-live-incident-marker',
          html: incHtml,
          iconSize: [30, 30],
          iconAnchor: [15, 15],
        }),
      }).addTo(map);

      liveIncidentLayersRef.current.push(circle, marker);
    });
  }, [liveIncidents, activeVehicle, vehicles, isMapReady, variant]);

  // Current selected vehicle data
  const selectedVehicleData = useMemo(() => {
    if (!activeVehicle) return null;
    return vehicles.find((v) => v.id === activeVehicle) || null;
  }, [vehicles, activeVehicle]);

  // Progress along active route
  const routeProgress = useMemo(() => {
    if (!selectedVehicleData || !activePlannedRoute?.route_coordinates) {
      return { progressPct: 52, remainingKm: 34.5 };
    }
    const routePts: [number, number][] = activePlannedRoute.route_coordinates.map((pt) => [
      pt[1],
      pt[0],
    ]);
    return calculateRouteProgress(
      selectedVehicleData.coords,
      routePts,
      activePlannedRoute.distance_meters
    );
  }, [selectedVehicleData, activePlannedRoute]);

  const originDisplay = activePlannedRoute?.origin?.name || 'Nelamangala Hub';
  const destDisplay = activePlannedRoute?.destination?.name || 'Electronic City';

  return (
    <div className={`relative w-full h-full min-h-[185px] bg-[#EAECEF] overflow-hidden select-none ${className}`}>
      {/* Leaflet DOM Anchor */}
      <div ref={mapContainerRef} className="w-full h-full z-0" />

      {/* OVERVIEW VARIANT: Floating Badge Top-Left */}
      {variant === 'overview' && (
        <motion.div
          initial={isInitialEntrance ? { opacity: 0, y: -6 } : false}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: isInitialEntrance ? 0.85 : 0, duration: 0.4, ease: EASE_PREMIUM }}
          className="absolute top-3 left-3 z-10 flex items-center gap-2 bg-white/95 backdrop-blur-sm border border-neutral-200/80 rounded-full px-2.5 py-1 shadow-sm text-xs font-medium text-[#111113]"
        >
          <span className="w-2 h-2 rounded-full bg-[#10B981] animate-pulse" />
          <span>Live Fleet Network</span>
          <span className="font-mono text-[11px] text-[#71717A]">{vehicles.length} on road</span>
        </motion.div>
      )}

      {/* DISPATCH & TRACKING: Live Vehicle Journey HUD (Top-Left) */}
      {(variant === 'dispatch' || variant === 'tracking') && selectedVehicleData ? (
        <motion.div
          key={selectedVehicleData.id}
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="absolute top-3 left-3 z-[400] max-w-sm bg-white/95 backdrop-blur-md rounded-2xl p-3 border border-neutral-200/90 shadow-md select-none"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-1.5">
              <span
                className={`w-2 h-2 rounded-full ${
                  selectedVehicleData.status === 'at_risk'
                    ? 'bg-[#F0484A]'
                    : selectedVehicleData.status === 'delayed'
                    ? 'bg-[#F59E0B]'
                    : 'bg-[#10B981]'
                } animate-pulse`}
              />
              <span className="text-[11px] font-bold text-[#111113] font-mono tracking-tight">
                {selectedVehicleData.id} · {selectedVehicleData.shipmentId}
              </span>
            </div>
            <span className="text-[10px] font-semibold text-[#6C3BFF] bg-[#F5F0FF] px-2 py-0.5 rounded-full font-mono">
              {routeProgress.progressPct}% completed
            </span>
          </div>

          {/* Journey Origin → Destination */}
          <div className="mt-2 text-xs font-semibold text-[#111113] flex items-center gap-1.5 truncate">
            <span className="text-[#10B981] text-sm leading-none">●</span>
            <span className="truncate">{originDisplay.split(',')[0]}</span>
            <span className="text-neutral-400">→</span>
            <span className="text-[#6C3BFF] text-sm leading-none">●</span>
            <span className="truncate">{destDisplay.split(',')[0]}</span>
          </div>

          {/* Nearest Place via Reverse Geocoding */}
          {reverseGeocodedPlace && (
            <div className="mt-1 text-[10.5px] text-neutral-500 flex items-center gap-1 truncate">
              <MapPin className="w-3 h-3 text-[#6C3BFF] shrink-0" />
              <span className="truncate font-medium text-neutral-700">{reverseGeocodedPlace}</span>
            </div>
          )}

          {/* Route Progress Bar */}
          <div className="w-full bg-neutral-100 h-1.5 rounded-full overflow-hidden mt-2">
            <div
              className="bg-[#6C3BFF] h-full rounded-full transition-all duration-500"
              style={{ width: `${routeProgress.progressPct}%` }}
            />
          </div>

          {/* Metrics Footer */}
          <div className="flex items-center justify-between text-[10px] font-mono text-neutral-500 mt-2 pt-1.5 border-t border-neutral-100">
            <span>
              Rem: <strong className="text-[#111113]">{routeProgress.remainingKm} km</strong>
            </span>
            <span>
              Speed: <strong className="text-[#111113]">{selectedVehicleData.speedMph} km/h</strong>
            </span>
            <span>
              Driver: <strong className="text-neutral-700">{selectedVehicleData.driverName.split(' ')[0]}</strong>
            </span>
          </div>
        </motion.div>
      ) : variant === 'tracking' && !selectedVehicleData ? (
        <div className="absolute top-3 left-3 z-[400] flex items-center gap-2 bg-white/95 backdrop-blur-sm border border-neutral-200/80 rounded-full px-3 py-1.5 shadow-sm text-xs font-medium text-[#111113] select-none">
          <span className="w-2 h-2 rounded-full bg-[#6C3BFF] animate-pulse" />
          <span>Select a vehicle from the left list to track live journey</span>
        </div>
      ) : null}

      {/* Floating Zoom & Controls (Top Right) */}
      <motion.div
        initial={isInitialEntrance ? { opacity: 0, x: 6 } : false}
        animate={{ opacity: 1, x: 0 }}
        transition={{ delay: isInitialEntrance ? 0.9 : 0, duration: 0.4, ease: EASE_PREMIUM }}
        className="absolute top-3 right-3 z-[400] flex flex-col gap-1.5"
      >
        <button
          onClick={() => mapInstanceRef.current?.zoomIn()}
          className="w-7 h-7 bg-white/95 hover:bg-white text-[#111113] rounded-lg border border-neutral-200 shadow-sm flex items-center justify-center font-bold text-sm transition-colors cursor-pointer"
          title="Zoom In"
        >
          +
        </button>
        <button
          onClick={() => mapInstanceRef.current?.zoomOut()}
          className="w-7 h-7 bg-white/95 hover:bg-white text-[#111113] rounded-lg border border-neutral-200 shadow-sm flex items-center justify-center font-bold text-sm transition-colors cursor-pointer"
          title="Zoom Out"
        >
          −
        </button>
        <button
          onClick={() => focusVehicle(activeVehicle)}
          className="w-7 h-7 bg-white/95 hover:bg-white text-[#6C3BFF] rounded-lg border border-neutral-200 shadow-sm flex items-center justify-center text-xs transition-colors cursor-pointer"
          title="Re-center on Selected Vehicle"
        >
          ⌖
        </button>
        <button
          className="w-7 h-7 bg-white/95 hover:bg-white text-neutral-700 rounded-lg border border-neutral-200 shadow-sm flex items-center justify-center transition-colors cursor-pointer"
          title="Layers"
        >
          <Layers className="w-3.5 h-3.5" />
        </button>
        <button
          className="w-7 h-7 bg-white/95 hover:bg-white text-neutral-700 rounded-lg border border-neutral-200 shadow-sm flex items-center justify-center transition-colors cursor-pointer"
          title="Maximize"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
      </motion.div>

      {/* Legend Bottom Left */}
      {variant !== 'overview' && (
        <div className="absolute bottom-3.5 left-3.5 z-[400] flex items-center gap-2.5 bg-white/95 backdrop-blur-sm px-3 py-1 rounded-full border border-neutral-200/90 text-[10px] text-[#71717A] shadow-xs select-none">
          <span className="flex items-center gap-1.5 font-medium text-[#111113]">
            <span className="w-2 h-2 rounded-full bg-[#10B981]" /> On route
          </span>
          <span className="flex items-center gap-1.5 font-medium text-[#111113]">
            <span className="w-2 h-2 rounded-full bg-[#F0484A]" /> Incident
          </span>
          <span className="flex items-center gap-1 font-medium text-[#6C3BFF]">
            <span className="text-[#6C3BFF] font-bold tracking-widest text-[9.5px]">•••</span> Alternative Route
          </span>
        </div>
      )}

      {/* DISPATCH: Floating Route Agent Card (Bottom Right) */}
      {variant === 'dispatch' && (
        <div className="absolute bottom-3.5 right-3.5 z-[400] w-[262px] bg-white/95 backdrop-blur-md border border-neutral-200/90 rounded-2xl p-3 shadow-lg select-none">
          <div className="flex items-center gap-2 mb-2">
            <span className="w-4.5 h-4.5 rounded-full bg-[#0F1026] flex items-center justify-center shrink-0">
              <span className="w-2 h-2 rounded-full bg-[#6C3BFF]" />
            </span>
            <span className="text-[10px] font-mono font-bold tracking-wider text-[#6C3BFF] uppercase truncate">
              ROUTE AGENT · {selectedShipment?.id || 'SF-48291'}
            </span>
          </div>

          <div className="space-y-1.5">
            {/* Current route */}
            <div className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-[#F8F9FA] border border-neutral-100">
              <div className="min-w-0">
                <div className="text-[11px] font-medium text-[#111113] truncate">
                  {selectedShipment?.currentHighway
                    ? selectedShipment.currentHighway.includes('·')
                      ? selectedShipment.currentHighway
                      : `${selectedShipment.currentHighway} · current`
                    : 'I-80 E · current'}
                </div>
                <div className="text-[10px] font-medium text-[#F0484A]">
                  +{selectedShipment?.currentDelayMins ?? 47} min
                </div>
              </div>
              <span className="text-[14px] font-bold text-[#111113] tabular-nums pl-2 shrink-0">
                {selectedShipment?.currentEta || '15:49'}
              </span>
            </div>

            {/* Proposed route */}
            <div className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-[#F5F0FF] border border-[#EDE9FE]">
              <div className="min-w-0">
                <div className="text-[11px] font-medium text-[#111113] truncate">
                  {selectedShipment?.detourHighway
                    ? selectedShipment.detourHighway.includes('·')
                      ? selectedShipment.detourHighway
                      : `${selectedShipment.detourHighway} · proposed`
                    : 'I-680 · proposed'}
                </div>
                <div className="text-[10px] font-medium text-[#6C3BFF]">
                  -{selectedShipment?.detourSavingsMins ?? 31} min
                </div>
              </div>
              <span className="text-[14px] font-bold text-[#6C3BFF] tabular-nums pl-2 shrink-0">
                {selectedShipment?.detourEta || '15:18'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 mt-2.5">
            <button
              type="button"
              onClick={onApproveDetour}
              className="flex-1 h-7 px-3 rounded-full bg-[#111113] hover:bg-black text-white text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-2xs"
            >
              <span>✓</span>
              <span>Approve reroute</span>
            </button>
            <button
              type="button"
              onClick={onCompareDetour}
              className="h-7 px-3 rounded-full bg-white border border-neutral-200 hover:bg-neutral-50 text-[#111113] text-[11px] font-medium transition-colors cursor-pointer shadow-2xs"
            >
              Compare
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
