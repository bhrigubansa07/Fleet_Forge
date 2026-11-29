import React, { useMemo } from 'react';
import * as THREE from 'three';

interface RoadsideInfrastructureProps {
  // Optional configuration
}

/**
 * RoadsideInfrastructure:
 * Adds commercial highway infrastructure:
 * 1. Overhead highway sign gantry (Junction 14 exit & corridor signs)
 * 2. Steel W-beam guardrails along curves and high embankments
 * 3. Regularly spaced cobra-head streetlights with ground illumination pools
 * 4. Terminal facility signboards and perimeter security fences
 * 5. Distant industrial warehouse silhouettes to establish continuous scale
 */
export const RoadsideInfrastructure: React.FC<RoadsideInfrastructureProps> = () => {
  // Shared materials
  const materials = useMemo(() => {
    return {
      galvanizedSteel: new THREE.MeshStandardMaterial({
        color: '#CBD5E1',
        metalness: 0.85,
        roughness: 0.28,
      }),
      darkSteelTruss: new THREE.MeshStandardMaterial({
        color: '#475569',
        metalness: 0.75,
        roughness: 0.35,
      }),
      highwaySignGreen: new THREE.MeshStandardMaterial({
        color: '#065F46', // Interstate Highway Green
        roughness: 0.4,
      }),
      signWhiteLettering: new THREE.MeshBasicMaterial({
        color: '#F8FAFC',
      }),
      signYellowWarning: new THREE.MeshBasicMaterial({
        color: '#F59E0B',
      }),
      poleSilver: new THREE.MeshStandardMaterial({
        color: '#94A3B8',
        metalness: 0.8,
        roughness: 0.3,
      }),
      lampBulb: new THREE.MeshBasicMaterial({
        color: '#FEF08A',
      }),
      distantBuilding: new THREE.MeshStandardMaterial({
        color: '#E2E8F0', // Clean architectural beige/white logistics facilities
        roughness: 0.7,
      }),
      distantWindowGlow: new THREE.MeshBasicMaterial({
        color: '#38BDF8',
      }),
      fenceWire: new THREE.MeshStandardMaterial({
        color: '#475569',
        metalness: 0.6,
        roughness: 0.5,
      }),
    };
  }, []);

  // Guardrail segments along Hairpin curve (Outer boundary X = -38 to -26, Z = 16 to -22)
  const guardrailPoints = useMemo(() => {
    const pts: THREE.Vector3[] = [
      new THREE.Vector3(-22, 0, 20),
      new THREE.Vector3(-28, 0, 14),
      new THREE.Vector3(-35, 0, 6),
      new THREE.Vector3(-37, 0, -2),
      new THREE.Vector3(-33, 0, -12),
      new THREE.Vector3(-26, 0, -20),
      new THREE.Vector3(-18, 0, -26),
    ];
    return pts;
  }, []);

  // Streetlight coordinate list (regular 28m spacing along highway shoulders)
  const streetlightPositions: Array<[number, number, number, number]> = useMemo(() => {
    return [
      // Northern corridor
      [25.5, 0, 130, -Math.PI / 2],
      [25.5, 0, 95, -Math.PI / 2],
      [25.5, 0, 60, -Math.PI / 2],
      // Valley curve
      [8.0, 0, 32, -Math.PI / 2 - 0.4],
      // Hairpin apex
      [-37.5, 0, -4, Math.PI / 2],
      // Junction 14 approach
      [4.0, 0, -28, -Math.PI / 2],
      // Mile 14 corridor
      [25.5, 0, -50, -Math.PI / 2],
      [25.5, 0, -78, -Math.PI / 2],
      // South corridor
      [20.0, 0, -105, -Math.PI / 2 + 0.3],
      [-1.0, 0, -135, -Math.PI / 2 + 0.5],
      [-22.5, 0, -165, Math.PI / 2],
      [-26.5, 0, -195, Math.PI / 2],
      // Secondary bypass corridor
      [43.0, 0, -62, -Math.PI / 2],
      [41.0, 0, -92, -Math.PI / 2],
    ];
  }, []);

  // Distant Industrial Warehouses / Facilities for Horizon Continuity
  const distantFacilities = useMemo(() => {
    return [
      // Far North-East (Terminal Logistics Zone)
      { x: 95, y: 0, z: 120, w: 90, h: 22, d: 55, rot: 0.1 },
      { x: 125, y: 0, z: 50, w: 75, h: 18, d: 45, rot: -0.2 },
      // Far North-West (Intermodal Rail Depot)
      { x: -105, y: 0, z: 100, w: 85, h: 20, d: 50, rot: 0.3 },
      { x: -115, y: 0, z: 30, w: 65, h: 16, d: 40, rot: 0 },
      // Far South-East (Industrial Distribution Center 3)
      { x: 90, y: 0, z: -110, w: 80, h: 20, d: 50, rot: -0.15 },
      { x: 110, y: 0, z: -170, w: 95, h: 24, d: 60, rot: 0.1 },
      // Far South-West (Freight Logistics Terminal 4)
      { x: -95, y: 0, z: -130, w: 85, h: 22, d: 55, rot: 0.2 },
      { x: -85, y: 0, z: -200, w: 90, h: 20, d: 50, rot: -0.1 },
    ];
  }, []);

  return (
    <group name="roadside-commercial-infrastructure">
      
      {/* ================================================================
          1. OVERHEAD HIGHWAY SIGN GANTRY (AT JUNCTION 14, Z = -22)
         ================================================================ */}
      <group position={[3.5, 0, -26]} name="overhead-highway-sign-gantry">
        {/* Left Vertical Steel Support Column */}
        <mesh position={[-9.5, 4.8, 0]} material={materials.darkSteelTruss}>
          <cylinderGeometry args={[0.3, 0.38, 9.6, 12]} />
        </mesh>
        {/* Right Vertical Steel Support Column */}
        <mesh position={[9.5, 4.8, 0]} material={materials.darkSteelTruss}>
          <cylinderGeometry args={[0.3, 0.38, 9.6, 12]} />
        </mesh>

        {/* Overhead Horizontal Steel Truss Beam */}
        <mesh position={[0, 9.2, 0]} material={materials.darkSteelTruss}>
          <boxGeometry args={[19.6, 0.9, 0.9]} />
        </mesh>

        {/* Left Highway Signboard: Main Corridor */}
        <group position={[-4.0, 7.8, -0.45]}>
          <mesh material={materials.highwaySignGreen}>
            <boxGeometry args={[6.8, 2.6, 0.15]} />
          </mesh>
          {/* Sign Border & Lettering Representation */}
          <mesh position={[0, 0, -0.09]} material={materials.signWhiteLettering}>
            <planeGeometry args={[6.4, 2.3]} />
          </mesh>
          <mesh position={[0, 0, -0.1]} material={materials.highwaySignGreen}>
            <planeGeometry args={[6.1, 2.0]} />
          </mesh>
        </group>

        {/* Right Highway Signboard: Exit 14 Secondary Bypass */}
        <group position={[4.0, 7.8, -0.45]}>
          <mesh material={materials.highwaySignGreen}>
            <boxGeometry args={[6.8, 2.6, 0.15]} />
          </mesh>
          <mesh position={[0, 0, -0.09]} material={materials.signWhiteLettering}>
            <planeGeometry args={[6.4, 2.3]} />
          </mesh>
          <mesh position={[0, 0, -0.1]} material={materials.highwaySignGreen}>
            <planeGeometry args={[6.1, 2.0]} />
          </mesh>
          {/* Yellow Exit Header */}
          <mesh position={[0, 0.82, -0.11]} material={materials.signYellowWarning}>
            <planeGeometry args={[4.2, 0.45]} />
          </mesh>
        </group>

        {/* Gantry Downward Spotlights */}
        <pointLight position={[-4.0, 8.5, -1.2]} color="#FEF08A" intensity={1.8} distance={12} />
        <pointLight position={[4.0, 8.5, -1.2]} color="#FEF08A" intensity={1.8} distance={12} />
      </group>

      {/* ================================================================
          2. STEEL W-BEAM HIGHWAY GUARDRAILS (ALONG HAIRPIN CURVE)
         ================================================================ */}
      <group name="hairpin-guardrails">
        {guardrailPoints.map((pt, idx) => (
          <group key={`guard-post-${idx}`} position={[pt.x, 0, pt.z]}>
            {/* Vertical Galvanized Steel Post */}
            <mesh position={[0, 0.5, 0]} material={materials.galvanizedSteel}>
              <boxGeometry args={[0.15, 1.0, 0.15]} />
            </mesh>
            {/* W-Beam Corrugated Rail Panel */}
            {idx < guardrailPoints.length - 1 && (
              <group>
                <mesh
                  position={[
                    (guardrailPoints[idx + 1].x - pt.x) / 2,
                    0.65,
                    (guardrailPoints[idx + 1].z - pt.z) / 2,
                  ]}
                  rotation={[
                    0,
                    Math.atan2(
                      guardrailPoints[idx + 1].x - pt.x,
                      guardrailPoints[idx + 1].z - pt.z
                    ) + Math.PI / 2,
                    0,
                  ]}
                  material={materials.galvanizedSteel}
                >
                  <boxGeometry
                    args={[
                      pt.distanceTo(guardrailPoints[idx + 1]),
                      0.35,
                      0.08,
                    ]}
                  />
                </mesh>
              </group>
            )}
          </group>
        ))}
      </group>

      {/* ================================================================
          3. REGULAR HIGHWAY COBRA-HEAD STREETLIGHTS
         ================================================================ */}
      <group name="highway-streetlights">
        {streetlightPositions.map(([sx, sy, sz, rotY], idx) => (
          <group key={`slight-${idx}`} position={[sx, sy, sz]} rotation={[0, rotY, 0]}>
            {/* Vertical Steel Pole */}
            <mesh position={[0, 4.2, 0]} material={materials.poleSilver}>
              <cylinderGeometry args={[0.14, 0.22, 8.4, 8]} />
            </mesh>

            {/* Overhanging Curved Mast Arm */}
            <mesh position={[1.4, 8.4, 0]} rotation={[0, 0, -0.35]} material={materials.poleSilver}>
              <cylinderGeometry args={[0.08, 0.12, 3.2, 8]} />
            </mesh>

            {/* Cobra Luminaire Fixture Head */}
            <mesh position={[2.8, 8.8, 0]} material={materials.poleSilver}>
              <boxGeometry args={[1.1, 0.25, 0.5]} />
            </mesh>
            <mesh position={[2.8, 8.65, 0]} material={materials.lampBulb}>
              <boxGeometry args={[0.8, 0.08, 0.35]} />
            </mesh>

            {/* Streetlight Illuminating Pavement Pool */}
            <pointLight position={[2.8, 8.2, 0]} color="#FEF08A" intensity={3.5} distance={22} />
          </group>
        ))}
      </group>

      {/* ================================================================
          4. DISTANT LOGISTICS WAREHOUSES & HORIZON STRUCTURES
         ================================================================ */}
      <group name="distant-horizon-facilities">
        {distantFacilities.map((fac, idx) => (
          <group key={`fac-${idx}`} position={[fac.x, fac.y, fac.z]} rotation={[0, fac.rot, 0]}>
            {/* Warehouse Main Block */}
            <mesh position={[0, fac.h / 2, 0]} material={materials.distantBuilding}>
              <boxGeometry args={[fac.w, fac.h, fac.d]} />
            </mesh>
            {/* Subtle Cyan/Blue Office Window Band */}
            <mesh position={[0, fac.h * 0.7, fac.d / 2 + 0.1]} material={materials.distantWindowGlow}>
              <planeGeometry args={[fac.w * 0.6, 1.4]} />
            </mesh>
          </group>
        ))}
      </group>

    </group>
  );
};
