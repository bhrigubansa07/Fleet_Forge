import * as THREE from 'three';

// ---------------------------------------------------------------------------
// CONTINUOUS COMMERCIAL LOGISTICS HIGHWAY NETWORK (INTERCONNECTED SPLINES)
// Calibrated at Y = 0.08 to sit seamlessly on top of terrain and apron
// ---------------------------------------------------------------------------

// 1. MAIN COMMERCIAL HIGHWAY (Continuous ~320m Corridor)
// Sweeps from Terminal Hub 01 Apron through S-Curves, Junction 14, Mile 14 Incident, and South Merge
export const MAIN_ROAD_SPLINE_POINTS: THREE.Vector3[] = [
  new THREE.Vector3(12, 0.08, 75),    // Terminal Hub 01 Apron Connection
  new THREE.Vector3(12, 0.08, 48),    // Apron exit into open road
  new THREE.Vector3(2, 0.08, 30),     // First gentle curve into valley
  new THREE.Vector3(-16, 0.08, 14),   // S-Curve upper apex
  new THREE.Vector3(-24, 0.08, -2),   // S-Curve mid-point
  new THREE.Vector3(-18, 0.08, -18),  // S-Curve lower apex
  new THREE.Vector3(-2, 0.08, -32),   // Junction 14 Interchange (Bypass Divergence)
  new THREE.Vector3(12, 0.08, -44),   // Approach to Mile 14
  new THREE.Vector3(18, 0.08, -62),   // Mile 14 Incident Zone (Obstruction)
  new THREE.Vector3(18, 0.08, -82),   // Downstream buffer zone
  new THREE.Vector3(10, 0.08, -106),  // Industrial south curve
  new THREE.Vector3(-4, 0.08, -132),  // South Interchange (Bypass Re-merge)
  new THREE.Vector3(-12, 0.08, -165), // Outbound freight corridor
  new THREE.Vector3(-14, 0.08, -210), // Southern horizon
];
export const mainRoadCurve = new THREE.CatmullRomCurve3(MAIN_ROAD_SPLINE_POINTS, false, 'catmullrom', 0.5);

// 2. SECONDARY BYPASS DIVERSION (Exit 14 -> Around Incident -> South Re-Merge)
export const BYPASS_ROAD_SPLINE_POINTS: THREE.Vector3[] = [
  new THREE.Vector3(-2, 0.08, -32),   // Seamless diverge at Junction 14
  new THREE.Vector3(12, 0.08, -36),   // Deceleration exit lane
  new THREE.Vector3(28, 0.08, -46),   // Clear of main highway
  new THREE.Vector3(36, 0.08, -68),   // Outer bypass around Mile 14 incident
  new THREE.Vector3(32, 0.08, -94),   // Warehouse logistics bypass
  new THREE.Vector3(18, 0.08, -118),  // Transition curve toward interchange
  new THREE.Vector3(4, 0.08, -128),   // Acceleration approach
  new THREE.Vector3(-4, 0.08, -132),  // Seamless merge back onto Main Highway
];
export const bypassRoadCurve = new THREE.CatmullRomCurve3(BYPASS_ROAD_SPLINE_POINTS, false, 'catmullrom', 0.5);

// 3. WESTERN INTERMODAL ARTERIAL (Parallel Corridor)
export const WEST_ROAD_SPLINE_POINTS: THREE.Vector3[] = [
  new THREE.Vector3(-46, 0.08, 140),
  new THREE.Vector3(-46, 0.08, 60),
  new THREE.Vector3(-46, 0.08, -10),
  new THREE.Vector3(-44, 0.08, -70),
  new THREE.Vector3(-38, 0.08, -130),
  new THREE.Vector3(-32, 0.08, -190),
];
export const westRoadCurve = new THREE.CatmullRomCurve3(WEST_ROAD_SPLINE_POINTS, false, 'catmullrom', 0.5);

// ---------------------------------------------------------------------------
// VEHICLE WAYPOINTS (ACCURATELY PLACED ALONG ROAD RIGHT LANE)
// ---------------------------------------------------------------------------

// VEHICLE 1 (FF-104): Lead hauler departs Terminal Hub 01, cruises through S-curve,
// and safely decelerates to a controlled halt 13m before obstruction at Z = -62.
export const V1_WAYPOINTS: THREE.Vector3[] = [
  new THREE.Vector3(12, 0.08, 65),    // Terminal Hub 01 bay departure
  new THREE.Vector3(12, 0.08, 48),    // Apron exit
  new THREE.Vector3(2, 0.08, 30),     // Valley curve
  new THREE.Vector3(-16, 0.08, 14),   // S-curve apex
  new THREE.Vector3(-24, 0.08, -2),   // Mid-turn
  new THREE.Vector3(-18, 0.08, -18),  // Exiting curve
  new THREE.Vector3(-2, 0.08, -32),   // Passing Junction 14
  new THREE.Vector3(12, 0.08, -44),   // Deceleration zone
  new THREE.Vector3(18, 0.08, -49),   // Safe halt point (13m before obstruction)
  new THREE.Vector3(18, 0.08, -49),   // Stable hold
  new THREE.Vector3(18, 0.08, -49),
];
export const v1Curve = new THREE.CatmullRomCurve3(V1_WAYPOINTS, false, 'catmullrom', 0.5);

// VEHICLE 2 (FF-219): Approaching Freight Carrier.
// Approaches along highway behind FF-104, reaches Junction 14, executes autonomous reroute
// onto Secondary Bypass, and merges back onto Main Highway.
export const V2_WAYPOINTS: THREE.Vector3[] = [
  new THREE.Vector3(12, 0.08, 110),   // Approaching from north
  new THREE.Vector3(12, 0.08, 65),    // Passing Terminal Hub 01
  new THREE.Vector3(12, 0.08, 48),    // Entering highway
  new THREE.Vector3(2, 0.08, 30),
  new THREE.Vector3(-16, 0.08, 14),
  new THREE.Vector3(-24, 0.08, -2),
  new THREE.Vector3(-18, 0.08, -18),
  new THREE.Vector3(-2, 0.08, -32),   // Reaches Junction 14 -> Diverges onto Bypass
  new THREE.Vector3(12, 0.08, -36),   // Bypass exit ramp
  new THREE.Vector3(28, 0.08, -46),   // Passing clear of incident
  new THREE.Vector3(36, 0.08, -68),   // Outer bypass
  new THREE.Vector3(32, 0.08, -94),
  new THREE.Vector3(18, 0.08, -118),
  new THREE.Vector3(4, 0.08, -128),
  new THREE.Vector3(-4, 0.08, -132),  // Re-merges onto Main Highway
  new THREE.Vector3(-12, 0.08, -165), // Cruising southbound
  new THREE.Vector3(-14, 0.08, -200),
];
export const v2Curve = new THREE.CatmullRomCurve3(V2_WAYPOINTS, false, 'catmullrom', 0.5);

// VEHICLE 3 (FF-302): Regional intermodal carrier on western arterial
export const V3_WAYPOINTS: THREE.Vector3[] = [
  new THREE.Vector3(-46, 0.08, 110),
  new THREE.Vector3(-46, 0.08, 50),
  new THREE.Vector3(-46, 0.08, -10),
  new THREE.Vector3(-44, 0.08, -70),
  new THREE.Vector3(-38, 0.08, -130),
  new THREE.Vector3(-32, 0.08, -180),
];
export const v3Curve = new THREE.CatmullRomCurve3(V3_WAYPOINTS, false, 'catmullrom', 0.5);

// ---------------------------------------------------------------------------
// 7 SCENE STORY DEFINITIONS (HAULIX 1:1 EDITORIAL FORMAT)
// ---------------------------------------------------------------------------
export interface HaulixSceneDef {
  step: string;
  badge: string;
  headlineMain: string;
  headlineAccent: string;
  description: string;
  kmTravelled: string;
  statusTag: string;
  statusTagColor: string;
}

export const HAULIX_SCENES: HaulixSceneDef[] = [
  {
    step: '01',
    badge: 'LOGISTICS NETWORK',
    headlineMain: 'One network.',
    headlineAccent: 'Every mile.',
    description:
      'Commercial haulers, regional hubs, and freight corridors synchronized on a single continuous map. Unit FF-104 departs Terminal Hub 01 onto the corridor.',
    kmTravelled: '000',
    statusTag: 'OVERVIEW',
    statusTagColor: '#3B82F6', // Blue
  },
  {
    step: '02',
    badge: 'FIRST MILE',
    headlineMain: 'From dock to',
    headlineAccent: 'open road.',
    description:
      'Continuous 20 Hz telematics monitor powertrain health, GPS coordinates, and road conditions with zero latency across active corridors.',
    kmTravelled: '090',
    statusTag: 'CRUISING',
    statusTagColor: '#10B981', // Green
  },
  {
    step: '03',
    badge: 'ROAD INCIDENT',
    headlineMain: 'One disruption affects',
    headlineAccent: 'an entire operation.',
    description:
      'A stationary maintenance vehicle blocks the Mile 14 corridor. Unit FF-104 detects the obstruction 320m ahead, decelerates, and stops safely 15m prior.',
    kmTravelled: '122',
    statusTag: 'HAZARD AHEAD',
    statusTagColor: '#EF4444', // Red
  },
  {
    step: '04',
    badge: 'FLEET IMPACT',
    headlineMain: 'FleetForge understands',
    headlineAccent: 'the impact.',
    description:
      'FleetForge instantly evaluates the corridor bottleneck. Approaching freight hauler FF-219 is identified as at-risk, and the open Exit 14 bypass route is calculated.',
    kmTravelled: '158',
    statusTag: 'MULTI-UNIT SYNC',
    statusTagColor: '#F59E0B', // Amber
  },
  {
    step: '05',
    badge: 'AUTONOMOUS RESPONSE',
    headlineMain: 'It decides. It acts.',
    headlineAccent: 'It reroutes.',
    description:
      'Unit FF-219 smoothly steers onto the secondary arterial bypass around the industrial sector, circumventing the bottleneck with zero delay.',
    kmTravelled: '195',
    statusTag: 'REROUTED',
    statusTagColor: '#3B82F6', // Blue
  },
  {
    step: '06',
    badge: 'NETWORK RECOVERY',
    headlineMain: 'Corridor cleared.',
    headlineAccent: 'Freight on schedule.',
    description:
      'Unit FF-219 re-merges onto the expressway, while unit FF-302 coordinates regional distribution, maintaining network-wide ETA precision.',
    kmTravelled: '240',
    statusTag: 'ACCELERATING',
    statusTagColor: '#10B981', // Green
  },
  {
    step: '07',
    badge: 'MISSION COMPLETE',
    headlineMain: 'Intelligence',
    headlineAccent: 'in motion.',
    description:
      'Predictive safety, dynamic rerouting, and multi-vehicle orchestration — delivering 100% mission reliability across every commercial mile.',
    kmTravelled: '280',
    statusTag: 'ON SCHEDULE',
    statusTagColor: '#10B981', // Emerald
  },
];

// Telemetry readout per scene
export function GET_VEHICLE_TELEMETRY(sceneIndex: number) {
  switch (sceneIndex) {
    case 0:
      return { v1Speed: '32 MPH', v2Speed: '56 MPH', v3Speed: '44 MPH', activeUnit: 'FF-104' };
    case 1:
      return { v1Speed: '58.4 MPH', v2Speed: '56 MPH', v3Speed: '44 MPH', activeUnit: 'FF-104' };
    case 2:
      return { v1Speed: '0 MPH (HALT)', v2Speed: '56 MPH', v3Speed: '44 MPH', activeUnit: 'FF-104' };
    case 3:
      return { v1Speed: '0 MPH', v2Speed: '56 MPH', v3Speed: '44 MPH', activeUnit: 'FF-219' };
    case 4:
      return { v1Speed: '0 MPH', v2Speed: '46.5 MPH', v3Speed: '48.2 MPH', activeUnit: 'FF-219' };
    case 5:
      return { v1Speed: '0 MPH', v2Speed: '54.0 MPH', v3Speed: '45.0 MPH', activeUnit: 'FF-219' };
    case 6:
    default:
      return { v1Speed: '0 MPH', v2Speed: '58.0 MPH', v3Speed: '48.0 MPH', activeUnit: 'FLEET' };
  }
}
