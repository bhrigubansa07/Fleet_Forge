export type VehicleStatus = 'optimal' | 'warning' | 'critical' | 'in-transit' | 'charging';

export interface Vehicle {
  id: string;
  name: string;
  type: string;
  vin: string;
  status: VehicleStatus;
  speed: number;
  batterySoc: number;
  rangeKm: number;
  tempCelsius: number;
  tirePressurePsi: number;
  routeProgress: number;
  eta: string;
  location: {
    lat: number;
    lng: number;
    corridor: string;
  };
  anomalyIndex: number;
  lastPingMs: number;
}

export interface TelemetryPoint {
  time: string;
  speed: number;
  powerKw: number;
  batteryTemp: number;
  anomalyScore: number;
}

export interface IncidentAlert {
  id: string;
  vehicleId: string;
  title: string;
  category: 'Geofence' | 'Thermal' | 'Telemetry Anomaly' | 'Brake Degradation' | 'Route Deviation';
  severity: 'low' | 'medium' | 'high' | 'critical';
  timestamp: string;
  status: 'active' | 'investigating' | 'resolved';
  deltaMetric: string;
  recommendation: string;
}

export interface MetricCard {
  label: string;
  value: string;
  change: string;
  isPositive: boolean;
  subtext: string;
}
