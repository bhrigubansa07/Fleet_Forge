import { Vehicle, IncidentAlert, TelemetryPoint } from '../types';

export const SIMULATED_VEHICLES: Vehicle[] = [
  {
    id: 'FF-802',
    name: 'Heavy Hauler E-Max',
    type: 'Class 8 Electric Truck',
    vin: '1FT8W3BT7NED9281',
    status: 'optimal',
    speed: 62,
    batterySoc: 88,
    rangeKm: 342,
    tempCelsius: 31.4,
    tirePressurePsi: 104,
    routeProgress: 68,
    eta: '18:42 PST',
    location: {
      lat: 37.7749,
      lng: -122.4194,
      corridor: 'I-80 Bay Corridor'
    },
    anomalyIndex: 0.02,
    lastPingMs: 14
  },
  {
    id: 'FF-104',
    name: 'Urban Transit Van 04',
    type: 'Last-Mile EV Carrier',
    vin: '1FT8W2BN8MED1140',
    status: 'critical',
    speed: 41,
    batterySoc: 64,
    rangeKm: 180,
    tempCelsius: 44.8,
    tirePressurePsi: 88,
    routeProgress: 42,
    eta: '19:15 PST',
    location: {
      lat: 37.7312,
      lng: -122.3921,
      corridor: 'District 4 Industrial'
    },
    anomalyIndex: 0.87,
    lastPingMs: 18
  },
  {
    id: 'FF-219',
    name: 'Aero Freight Liner 2',
    type: 'Autonomous Intercity Semi',
    vin: '3AKJH5DF9RED4021',
    status: 'optimal',
    speed: 68,
    batterySoc: 92,
    rangeKm: 410,
    tempCelsius: 28.6,
    tirePressurePsi: 106,
    routeProgress: 85,
    eta: '17:50 PST',
    location: {
      lat: 37.8044,
      lng: -122.2712,
      corridor: 'East Bay Express'
    },
    anomalyIndex: 0.04,
    lastPingMs: 9
  },
  {
    id: 'FF-408',
    name: 'Rapid Shuttle Pro',
    type: 'Specialized Passenger Fleet',
    vin: '1GKS2CKC6LR10992',
    status: 'warning',
    speed: 35,
    batterySoc: 48,
    rangeKm: 120,
    tempCelsius: 38.2,
    tirePressurePsi: 96,
    routeProgress: 24,
    eta: '20:10 PST',
    location: {
      lat: 37.6213,
      lng: -122.3790,
      corridor: 'Airport Transit Ring'
    },
    anomalyIndex: 0.46,
    lastPingMs: 22
  },
  {
    id: 'FF-512',
    name: 'Distribution Hauler 12',
    type: 'Medium Duty Box EV',
    vin: '4UZAA2FC8KCGL8420',
    status: 'optimal',
    speed: 54,
    batterySoc: 76,
    rangeKm: 260,
    tempCelsius: 32.1,
    tirePressurePsi: 102,
    routeProgress: 53,
    eta: '19:05 PST',
    location: {
      lat: 37.7018,
      lng: -122.4589,
      corridor: 'South Peninsula Spur'
    },
    anomalyIndex: 0.08,
    lastPingMs: 16
  }
];

export const SIMULATED_INCIDENTS: IncidentAlert[] = [
  {
    id: 'INC-4091',
    vehicleId: 'FF-104',
    title: 'Off-Corridor Deviation & Thermistor Delta',
    category: 'Route Deviation',
    severity: 'critical',
    timestamp: 'Just now (18:24:12)',
    status: 'active',
    deltaMetric: '+4.8°C thermal variance / 1.4km off nominal line',
    recommendation: 'Auto-reroute to Depot 2; hold rapid DC charging.'
  },
  {
    id: 'INC-4088',
    vehicleId: 'FF-408',
    title: 'Inverter Harmonic Oscillation Detected',
    category: 'Telemetry Anomaly',
    severity: 'medium',
    timestamp: '14 min ago (18:10:02)',
    status: 'investigating',
    deltaMetric: '142 Hz harmonic ripple vs 40 Hz baseline',
    recommendation: 'Throttle peak acceleration to 80% until next service stop.'
  },
  {
    id: 'INC-4075',
    vehicleId: 'FF-330',
    title: 'Predictive Brake Caliper Wear Alert',
    category: 'Brake Degradation',
    severity: 'low',
    timestamp: '48 min ago (17:36:20)',
    status: 'resolved',
    deltaMetric: 'Estimated 380 km remaining pad life',
    recommendation: 'Scheduled preventive brake pad swap for Depot B night shift.'
  }
];

export const SIMULATED_TELEMETRY_SERIES: TelemetryPoint[] = [
  { time: '18:15', speed: 58, powerKw: 112, batteryTemp: 31.2, anomalyScore: 0.02 },
  { time: '18:17', speed: 61, powerKw: 135, batteryTemp: 31.8, anomalyScore: 0.03 },
  { time: '18:19', speed: 64, powerKw: 148, batteryTemp: 32.5, anomalyScore: 0.02 },
  { time: '18:21', speed: 62, powerKw: 120, batteryTemp: 32.7, anomalyScore: 0.04 },
  { time: '18:23', speed: 59, powerKw: 115, batteryTemp: 32.9, anomalyScore: 0.03 },
  { time: '18:25', speed: 63, powerKw: 142, batteryTemp: 33.1, anomalyScore: 0.02 },
  { time: '18:27', speed: 65, powerKw: 155, batteryTemp: 33.4, anomalyScore: 0.05 },
  { time: '18:29', speed: 62, powerKw: 128, batteryTemp: 33.6, anomalyScore: 0.03 },
];
