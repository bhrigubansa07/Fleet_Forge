import React, { useMemo } from 'react';
import * as THREE from 'three';

interface Scene2WindingEnvironmentProps {
  activeSceneIndex?: number;
}

/**
 * Scene2WindingEnvironment:
 * High-fidelity, continuous 3D miniature environment for Scene 2 ("02 FIRST MILE").
 * 
 * Accurately implements the reference image features with 1:1 camera-projected placement:
 * 1. Central Multi-Tiered Low-Poly Sculpted Knoll with fully continuous winding earthen dirt trail & split-rail fences
 * 2. Distinct saddle depression: North Pine Grove vs South Deciduous Crest framing the trail
 * 3. Continuous wooden post-and-rail roadside guardrails (15 smooth spline-sampled posts) & granite boulders along inner road curve
 * 4. Background quarry rock cliff & dark cave/tunnel portal in upper-right background with top plateau trees & fence
 * 5. Left forest embankment with tall wooden telephone/utility poles, crossarms & overhead wires
 * 6. Lower-right fenced agricultural plot with parallel cultivated crop rows, produce accents, flower tree & roadside milestone
 */
export const Scene2WindingEnvironment: React.FC<Scene2WindingEnvironmentProps> = () => {
  // Shared PBR Materials matching Haulix 1:1 Diorama Palette
  const materials = useMemo(() => {
    return {
      knollGrass: new THREE.MeshStandardMaterial({
        color: '#4FA028',
        roughness: 0.82,
        metalness: 0.02,
        flatShading: true,
      }),
      knollHighGrass: new THREE.MeshStandardMaterial({
        color: '#68AC14',
        roughness: 0.75,
        metalness: 0.02,
        flatShading: true,
      }),
      knollShadeGrass: new THREE.MeshStandardMaterial({
        color: '#367B18',
        roughness: 0.85,
        metalness: 0.02,
        flatShading: true,
      }),
      dirtTrail: new THREE.MeshStandardMaterial({
        color: '#C49A65',
        roughness: 0.88,
        metalness: 0.02,
      }),
      dirtTrailBorder: new THREE.MeshStandardMaterial({
        color: '#8A6237',
        roughness: 0.95,
        metalness: 0.02,
      }),
      tilledSoil: new THREE.MeshStandardMaterial({
        color: '#382319',
        roughness: 0.95,
        metalness: 0.02,
      }),
      cropGreen: new THREE.MeshStandardMaterial({
        color: '#15803D',
        roughness: 0.70,
        metalness: 0.05,
      }),
      cropFoliageAlt: new THREE.MeshStandardMaterial({
        color: '#22C55E',
        roughness: 0.65,
        metalness: 0.05,
      }),
      rockGranite: new THREE.MeshStandardMaterial({
        color: '#6B7A8D',
        roughness: 0.85,
        metalness: 0.10,
        flatShading: true,
      }),
      rockCliffDark: new THREE.MeshStandardMaterial({
        color: '#475569',
        roughness: 0.88,
        metalness: 0.12,
        flatShading: true,
      }),
      rockHighlight: new THREE.MeshStandardMaterial({
        color: '#94A3B8',
        roughness: 0.80,
        metalness: 0.08,
        flatShading: true,
      }),
      caveDark: new THREE.MeshBasicMaterial({
        color: '#070A10',
      }),
      woodFence: new THREE.MeshStandardMaterial({
        color: '#714B27',
        roughness: 0.85,
        metalness: 0.05,
      }),
      utilityPoleWood: new THREE.MeshStandardMaterial({
        color: '#453224',
        roughness: 0.90,
        metalness: 0.05,
      }),
      utilityCrossarm: new THREE.MeshStandardMaterial({
        color: '#553E2D',
        roughness: 0.85,
        metalness: 0.08,
      }),
      wireDark: new THREE.MeshBasicMaterial({
        color: '#1E293B',
      }),
      insulatorWhite: new THREE.MeshStandardMaterial({
        color: '#F8FAFC',
        roughness: 0.3,
        metalness: 0.3,
      }),
      pineDark: new THREE.MeshStandardMaterial({
        color: '#123A16',
        roughness: 0.80,
        flatShading: true,
      }),
      pineMid: new THREE.MeshStandardMaterial({
        color: '#1A5A20',
        roughness: 0.75,
        flatShading: true,
      }),
      pineLight: new THREE.MeshStandardMaterial({
        color: '#246D29',
        roughness: 0.70,
        flatShading: true,
      }),
      deciduousLime: new THREE.MeshStandardMaterial({
        color: '#65A30D',
        roughness: 0.65,
        flatShading: true,
      }),
      deciduousEmerald: new THREE.MeshStandardMaterial({
        color: '#16A34A',
        roughness: 0.70,
        flatShading: true,
      }),
      deciduousForest: new THREE.MeshStandardMaterial({
        color: '#15803D',
        roughness: 0.74,
        flatShading: true,
      }),
      treeTrunk: new THREE.MeshStandardMaterial({
        color: '#4A3525',
        roughness: 0.88,
      }),
      shrubGreen: new THREE.MeshStandardMaterial({
        color: '#286D2C',
        roughness: 0.78,
        flatShading: true,
      }),
      flowerRed: new THREE.MeshStandardMaterial({ color: '#DC2626', roughness: 0.5 }),
      flowerYellow: new THREE.MeshStandardMaterial({ color: '#EAB308', roughness: 0.5 }),
      flowerPurple: new THREE.MeshStandardMaterial({ color: '#9333EA', roughness: 0.5 }),
      flowerWhite: new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.4 }),
    };
  }, []);

  return (
    <group name="scene2-winding-environment">
      {/* ================================================================
          1. CENTRAL MULTI-TIERED LOW-POLY SCULPTED GREEN KNOLL
             (Two distinct peaks with central saddle valley for the trail)
         ================================================================ */}
      <group name="central-knoll-complex">
        {/* Southwest Hill (Houses Deciduous Trees & Foothill) */}
        <mesh position={[-11.5, 0, -5.0]} scale={[8.0, 3.4, 7.5]} castShadow receiveShadow>
          <icosahedronGeometry args={[1, 2]} />
          <primitive object={materials.knollGrass} />
        </mesh>

        {/* Northeast Pine Hill (Higher peak housing Pine Grove) */}
        <mesh position={[-2.0, 0, 7.5]} scale={[8.5, 4.4, 8.0]} castShadow receiveShadow>
          <icosahedronGeometry args={[1, 2]} />
          <primitive object={materials.knollHighGrass} />
        </mesh>

        {/* Central Saddle Bed (Connects the two peaks, dips down for trail) */}
        <mesh position={[-6.5, 0, 1.0]} scale={[8.5, 2.5, 8.0]} castShadow receiveShadow>
          <icosahedronGeometry args={[1, 2]} />
          <primitive object={materials.knollGrass} />
        </mesh>

        {/* Eastern Lower Terrace (Leading toward cave cliff) */}
        <mesh position={[4.0, 0, 11.0]} scale={[6.5, 1.8, 6.5]} castShadow receiveShadow>
          <icosahedronGeometry args={[1, 2]} />
          <primitive object={materials.knollShadeGrass} />
        </mesh>

        {/* Southeastern Slope Mound */}
        <mesh position={[-2.0, 0, 14.0]} scale={[7.0, 2.0, 7.0]} castShadow receiveShadow>
          <icosahedronGeometry args={[1, 2]} />
          <primitive object={materials.knollGrass} />
        </mesh>

        {/* Rock Retaining Faces embedded along the Knoll slopes */}
        {[
          { x: -14.0, y: 0.8, z: -2.0, s: 1.4, rx: 0.2, ry: 0.4 },
          { x: -12.5, y: 1.4, z: 4.0, s: 1.6, rx: -0.1, ry: 0.6 },
          { x: -7.0, y: 1.8, z: 8.5, s: 1.5, rx: 0.3, ry: -0.2 },
          { x: 0.0, y: 1.6, z: 12.0, s: 1.7, rx: 0.2, ry: 0.5 },
          { x: 3.5, y: 1.1, z: 7.0, s: 1.4, rx: -0.2, ry: 0.8 },
          { x: -8.0, y: 1.4, z: -7.0, s: 1.5, rx: 0.1, ry: -0.5 },
          { x: -4.0, y: 1.8, z: -4.5, s: 1.3, rx: 0.2, ry: 0.3 },
        ].map((rk, idx) => (
          <mesh
            key={`knoll-face-rock-${idx}`}
            position={[rk.x, rk.y, rk.z]}
            rotation={[rk.rx, rk.ry, 0]}
            scale={[rk.s, rk.s * 0.7, rk.s]}
            material={materials.rockGranite}
            castShadow
            receiveShadow
          >
            <dodecahedronGeometry args={[1.0, 0]} />
          </mesh>
        ))}

        {/* ==============================================================
            WINDING EARTHEN DIRT TRAIL PROUDLY RESTING ON TERRAIN SURFACE
            (Connects road valley at [-15.5, -6.5] all the way to cave at [10, 12])
           ============================================================== */}
        {[
          { x: -15.2, y: 0.95, z: -6.5, rot: -0.45, l: 3.6, w: 2.5, rx: 0.15 },
          { x: -12.5, y: 1.85, z: -4.0, rot: -0.50, l: 4.0, w: 2.5, rx: 0.12 },
          { x: -9.5, y: 2.65, z: -1.2, rot: -0.55, l: 4.2, w: 2.6, rx: 0.10 },
          { x: -6.5, y: 3.05, z: 1.6, rot: -0.50, l: 4.4, w: 2.6, rx: 0.02 }, // Saddle crest
          { x: -3.0, y: 3.45, z: 4.8, rot: -0.40, l: 4.6, w: 2.6, rx: 0.05 },
          { x: 0.5, y: 3.20, z: 7.8, rot: -0.25, l: 4.4, w: 2.6, rx: -0.08 },
          { x: 4.0, y: 2.45, z: 10.2, rot: -0.15, l: 4.2, w: 2.5, rx: -0.10 },
          { x: 7.2, y: 1.75, z: 11.8, rot: 0.05, l: 4.0, w: 2.5, rx: -0.05 },
          { x: 9.8, y: 1.45, z: 12.2, rot: 0.15, l: 3.4, w: 2.5, rx: 0.00 }, // Approaches cave
        ].map((seg, idx) => (
          <group key={`trail-group-${idx}`} position={[seg.x, seg.y, seg.z]} rotation={[seg.rx || 0, seg.rot, 0]}>
            {/* Slightly wider dark earthen under-bed */}
            <mesh position={[0, -0.02, 0]} material={materials.dirtTrailBorder} receiveShadow>
              <boxGeometry args={[seg.w + 0.6, 0.12, seg.l]} />
            </mesh>
            {/* Earthen Dirt Trail surface */}
            <mesh position={[0, 0.05, 0]} material={materials.dirtTrail} receiveShadow>
              <boxGeometry args={[seg.w, 0.14, seg.l]} />
            </mesh>
          </group>
        ))}

        {/* Trailside Rustic Wooden Fence Rails (South side of trail) */}
        {[
          { x: -13.0, y: 2.10, z: -2.8, rot: -0.50 },
          { x: -9.5, y: 2.90, z: 0.2, rot: -0.55 },
          { x: -6.0, y: 3.30, z: 3.2, rot: -0.50 },
          { x: 1.0, y: 3.40, z: 6.8, rot: -0.28 },
          { x: 4.5, y: 2.65, z: 9.2, rot: -0.16 },
          { x: 7.5, y: 1.95, z: 10.8, rot: -0.05 },
        ].map((fPos, fIdx) => (
          <group key={`trail-fence-south-${fIdx}`} position={[fPos.x, fPos.y, fPos.z]} rotation={[0, fPos.rot, 0]}>
            <mesh position={[-1.0, 0.45, 0]} material={materials.woodFence}>
              <cylinderGeometry args={[0.06, 0.08, 0.95, 6]} />
            </mesh>
            <mesh position={[1.0, 0.45, 0]} material={materials.woodFence}>
              <cylinderGeometry args={[0.06, 0.08, 0.95, 6]} />
            </mesh>
            <mesh position={[0, 0.75, 0]} material={materials.woodFence}>
              <boxGeometry args={[2.2, 0.07, 0.07]} />
            </mesh>
            <mesh position={[0, 0.40, 0]} material={materials.woodFence}>
              <boxGeometry args={[2.2, 0.07, 0.07]} />
            </mesh>
          </group>
        ))}

        {/* Trailside Rustic Wooden Fence Rails (North side of trail along Pine Grove) */}
        {[
          { x: -6.5, y: 3.30, z: -0.1, rot: -0.50 },
          { x: -3.0, y: 3.70, z: 3.2, rot: -0.42 },
          { x: 0.8, y: 3.45, z: 9.0, rot: -0.22 },
          { x: 4.8, y: 2.60, z: 11.4, rot: -0.10 },
        ].map((fPos, fIdx) => (
          <group key={`trail-fence-north-${fIdx}`} position={[fPos.x, fPos.y, fPos.z]} rotation={[0, fPos.rot, 0]}>
            <mesh position={[-1.0, 0.45, 0]} material={materials.woodFence}>
              <cylinderGeometry args={[0.06, 0.08, 0.95, 6]} />
            </mesh>
            <mesh position={[1.0, 0.45, 0]} material={materials.woodFence}>
              <cylinderGeometry args={[0.06, 0.08, 0.95, 6]} />
            </mesh>
            <mesh position={[0, 0.75, 0]} material={materials.woodFence}>
              <boxGeometry args={[2.2, 0.07, 0.07]} />
            </mesh>
            <mesh position={[0, 0.40, 0]} material={materials.woodFence}>
              <boxGeometry args={[2.2, 0.07, 0.07]} />
            </mesh>
          </group>
        ))}
      </group>

      {/* ================================================================
          2. DENSE CENTRAL FOREST (TIERED ALPINE PINES & DECIDUOUS CANOPY)
             (Cleanly separated into north pine crest and south deciduous hills)
         ================================================================ */}
      <group name="central-knoll-forest">
        {/* TIERED ALPINE PINE CONIFERS (Northern crest evergreen grove) */}
        {[
          { x: -4.0, y: 4.0, z: 7.5, h: 6.0, r: 1.8, mat: materials.pineDark },
          { x: -2.0, y: 4.4, z: 9.0, h: 6.4, r: 1.9, mat: materials.pineMid },
          { x: 0.0, y: 4.1, z: 7.0, h: 6.1, r: 1.8, mat: materials.pineDark },
          { x: -2.5, y: 3.8, z: 5.0, h: 5.6, r: 1.7, mat: materials.pineLight },
          { x: 0.5, y: 3.4, z: 4.5, h: 5.2, r: 1.6, mat: materials.pineMid },
          { x: -4.5, y: 3.2, z: 5.0, h: 5.0, r: 1.6, mat: materials.pineLight },
          { x: 2.0, y: 2.8, z: 8.0, h: 5.0, r: 1.6, mat: materials.pineDark },
          { x: -1.0, y: 4.2, z: 11.0, h: 5.8, r: 1.7, mat: materials.pineMid },
        ].map((pine, idx) => (
          <group key={`central-pine-${idx}`} position={[pine.x, pine.y, pine.z]}>
            {/* Trunk */}
            <mesh position={[0, pine.h * 0.22, 0]} material={materials.treeTrunk}>
              <cylinderGeometry args={[0.15, 0.26, pine.h * 0.45, 7]} />
            </mesh>
            {/* Tier 1 Cone (Bottom, widest) */}
            <mesh position={[0, pine.h * 0.42, 0]} material={pine.mat} castShadow>
              <coneGeometry args={[pine.r, pine.h * 0.40, 7]} />
            </mesh>
            {/* Tier 2 Cone (Middle) */}
            <mesh position={[0, pine.h * 0.62, 0]} material={pine.mat} castShadow>
              <coneGeometry args={[pine.r * 0.76, pine.h * 0.35, 7]} />
            </mesh>
            {/* Tier 3 Cone (Top spire) */}
            <mesh position={[0, pine.h * 0.82, 0]} material={pine.mat} castShadow>
              <coneGeometry args={[pine.r * 0.52, pine.h * 0.28, 7]} />
            </mesh>
          </group>
        ))}

        {/* ROUNDED DECIDUOUS TREES (Southwestern & peripheral knoll contours) */}
        {[
          { x: -12.5, y: 2.0, z: -4.5, s: 1.50, mat: materials.deciduousLime },
          { x: -10.0, y: 2.6, z: -8.0, s: 1.45, mat: materials.deciduousEmerald },
          { x: -6.0, y: 2.8, z: -8.5, s: 1.55, mat: materials.deciduousForest },
          { x: -14.0, y: 1.5, z: 0.5, s: 1.40, mat: materials.deciduousLime },
          { x: -11.0, y: 2.0, z: 5.0, s: 1.50, mat: materials.deciduousEmerald },
          { x: -7.5, y: 2.4, z: 11.0, s: 1.55, mat: materials.deciduousForest },
          { x: -3.5, y: 2.2, z: 14.0, s: 1.45, mat: materials.deciduousLime },
          { x: 0.5, y: 1.8, z: 13.5, s: 1.50, mat: materials.deciduousEmerald },
          { x: 3.5, y: 1.8, z: 3.5, s: 1.45, mat: materials.deciduousForest },
          { x: -0.5, y: 2.0, z: -2.5, s: 1.40, mat: materials.deciduousEmerald },
        ].map((dt, idx) => (
          <group key={`central-decid-${idx}`} position={[dt.x, dt.y, dt.z]} scale={[dt.s, dt.s, dt.s]}>
            <mesh position={[0, 1.1, 0]} material={materials.treeTrunk}>
              <cylinderGeometry args={[0.18, 0.30, 2.2, 7]} />
            </mesh>
            <mesh position={[0, 2.8, 0]} material={dt.mat} castShadow>
              <dodecahedronGeometry args={[1.5, 0]} />
            </mesh>
            <mesh position={[0.45, 3.3, 0.3]} material={dt.mat} castShadow>
              <dodecahedronGeometry args={[1.1, 0]} />
            </mesh>
            <mesh position={[-0.4, 3.1, -0.3]} material={dt.mat} castShadow>
              <dodecahedronGeometry args={[1.15, 0]} />
            </mesh>
          </group>
        ))}

        {/* Shrub Mounds along Hill Slopes */}
        {[
          { x: -13.0, y: 1.0, z: -2.0, r: 1.1 },
          { x: -9.5, y: 1.5, z: 7.5, r: 1.2 },
          { x: -5.0, y: 2.2, z: 11.0, r: 1.0 },
          { x: 2.0, y: 1.4, z: 12.0, r: 1.15 },
          { x: -8.0, y: 1.6, z: -5.5, r: 1.25 },
        ].map((sh, idx) => (
          <mesh key={`c-shrub-${idx}`} position={[sh.x, sh.y, sh.z]} material={materials.shrubGreen} castShadow>
            <dodecahedronGeometry args={[sh.r, 0]} />
          </mesh>
        ))}
      </group>

      {/* ================================================================
          3. CONTINUOUS INNER ROAD CURVE GUARDRAIL FENCE & BOULDERS
             (15 spline-calculated points hugging knoll without clipping road)
         ================================================================ */}
      <group name="inner-road-guardrail">
        {[
          { x: 2.04, z: 22.73 },
          { x: -2.99, z: 18.53 },
          { x: -7.84, z: 14.67 },
          { x: -11.82, z: 11.02 },
          { x: -14.60, z: 7.50 },
          { x: -16.57, z: 4.35 },
          { x: -18.21, z: 1.05 },
          { x: -19.12, z: -2.14 },
          { x: -19.09, z: -4.92 },
          { x: -18.31, z: -7.15 },
          { x: -17.20, z: -9.46 },
          { x: -15.66, z: -12.21 },
          { x: -13.65, z: -15.15 },
          { x: -11.13, z: -17.88 },
          { x: -7.80, z: -20.75 },
        ].map((post, pIdx, arr) => (
          <group key={`inner-fence-post-${pIdx}`} position={[post.x, 0, post.z]}>
            {/* Vertical Timber Post */}
            <mesh position={[0, 0.55, 0]} material={materials.woodFence} castShadow>
              <cylinderGeometry args={[0.08, 0.11, 1.1, 6]} />
            </mesh>
            {/* Chamfered Post Cap */}
            <mesh position={[0, 1.12, 0]} material={materials.woodFence}>
              <coneGeometry args={[0.10, 0.10, 6]} />
            </mesh>

            {/* Connecting Rails to Next Post */}
            {pIdx < arr.length - 1 && (
              <group
                position={[
                  (arr[pIdx + 1].x - post.x) / 2,
                  0,
                  (arr[pIdx + 1].z - post.z) / 2,
                ]}
                rotation={[
                  0,
                  Math.atan2(arr[pIdx + 1].x - post.x, arr[pIdx + 1].z - post.z) + Math.PI / 2,
                  0,
                ]}
              >
                {/* Upper Horizontal Rail */}
                <mesh position={[0, 0.88, 0]} material={materials.woodFence}>
                  <boxGeometry
                    args={[
                      Math.hypot(arr[pIdx + 1].x - post.x, arr[pIdx + 1].z - post.z) + 0.15,
                      0.09,
                      0.08,
                    ]}
                  />
                </mesh>
                {/* Lower Horizontal Rail */}
                <mesh position={[0, 0.48, 0]} material={materials.woodFence}>
                  <boxGeometry
                    args={[
                      Math.hypot(arr[pIdx + 1].x - post.x, arr[pIdx + 1].z - post.z) + 0.15,
                      0.09,
                      0.08,
                    ]}
                  />
                </mesh>
              </group>
            )}
          </group>
        ))}

        {/* Roadside Natural Granite Boulders along Inner Curve Verge */}
        {[
          { x: 1.0, z: 21.5, s: 1.35 },
          { x: -4.0, z: 17.5, s: 1.45 },
          { x: -9.0, z: 13.5, s: 1.55 },
          { x: -13.0, z: 10.0, s: 1.50 },
          { x: -15.5, z: 6.5, s: 1.65 },
          { x: -17.5, z: 3.0, s: 1.40 },
          { x: -18.8, z: -0.5, s: 1.55 },
          { x: -18.6, z: -4.0, s: 1.45 },
          { x: -17.5, z: -8.0, s: 1.50 },
          { x: -15.0, z: -11.0, s: 1.40 },
          { x: -12.5, z: -14.0, s: 1.50 },
          { x: -9.5, z: -17.0, s: 1.35 },
          { x: -6.5, z: -19.5, s: 1.40 },
        ].map((rk, idx) => (
          <mesh
            key={`inner-rock-${idx}`}
            position={[rk.x, 0.45, rk.z]}
            scale={[rk.s, rk.s * 0.75, rk.s]}
            material={materials.rockGranite}
            castShadow
            receiveShadow
          >
            <dodecahedronGeometry args={[0.85, 0]} />
          </mesh>
        ))}
      </group>

      {/* ================================================================
          4. BACKGROUND TIERED ROCK CLIFF, QUARRY TERRACE & CAVE PORTAL
             (Upper-right background, X = 6 to 26, Z = 4 to 22)
         ================================================================ */}
      <group name="background-quarry-cliff">
        {/* Base Cliff Strata Blocks */}
        {[
          { x: 6, y: 1.8, z: 6, w: 8, h: 3.6, d: 6, rot: 0.12, mat: materials.rockCliffDark },
          { x: 12, y: 2.2, z: 10, w: 9, h: 4.4, d: 7, rot: -0.10, mat: materials.rockGranite },
          { x: 18, y: 2.5, z: 14, w: 9, h: 5.0, d: 7, rot: 0.15, mat: materials.rockCliffDark },
          { x: 24, y: 2.8, z: 18, w: 9, h: 5.4, d: 6, rot: -0.10, mat: materials.rockGranite },

          // Middle Tier Stepped Blocks
          { x: 9, y: 4.6, z: 8, w: 8, h: 3.8, d: 6, rot: 0.08, mat: materials.rockHighlight },
          { x: 15, y: 5.4, z: 12, w: 9, h: 4.2, d: 6, rot: -0.12, mat: materials.rockGranite },
          { x: 21, y: 6.0, z: 16, w: 8, h: 4.6, d: 6, rot: 0.10, mat: materials.rockHighlight },

          // High Ridge Blocks
          { x: 13, y: 7.5, z: 10, w: 9, h: 3.2, d: 5, rot: 0.05, mat: materials.rockCliffDark },
          { x: 19, y: 8.2, z: 14, w: 10, h: 3.6, d: 6, rot: -0.08, mat: materials.rockGranite },
        ].map((blk, idx) => (
          <mesh
            key={`cliff-block-${idx}`}
            position={[blk.x, blk.y, blk.z]}
            rotation={[0, blk.rot, 0]}
            material={blk.mat}
            castShadow
            receiveShadow
          >
            <boxGeometry args={[blk.w, blk.h, blk.d]} />
          </mesh>
        ))}

        {/* Shaded Cave / Tunnel Portal in the Cliff Base */}
        <group position={[10.0, 1.8, 12.0]} rotation={[0, -0.35, 0]}>
          {/* Dark Recessed Interior Void */}
          <mesh position={[0, 0, 0.4]} material={materials.caveDark}>
            <boxGeometry args={[3.6, 3.4, 2.0]} />
          </mesh>
          {/* Arch Stone Lintel Overhang */}
          <mesh position={[0, 1.9, -0.2]} material={materials.rockCliffDark} castShadow>
            <boxGeometry args={[4.4, 1.0, 1.8]} />
          </mesh>
          {/* Flanking Rock Pillars */}
          <mesh position={[-2.0, 0, -0.1]} material={materials.rockGranite} castShadow>
            <boxGeometry args={[1.2, 3.4, 1.6]} />
          </mesh>
          <mesh position={[2.0, 0, -0.1]} material={materials.rockGranite} castShadow>
            <boxGeometry args={[1.2, 3.4, 1.6]} />
          </mesh>
        </group>

        {/* Upper Cliff Grassy Plateau Terrace */}
        <mesh position={[18.0, 9.6, 13.0]} scale={[14, 1.8, 10]} castShadow receiveShadow>
          <boxGeometry args={[1.2, 1.0, 1.2]} />
          <primitive object={materials.knollHighGrass} />
        </mesh>

        {/* Upper Terrace Trees (Silhouetted against upper sky/backdrop) */}
        {[
          { x: 12, y: 7.2, z: 7, s: 1.4, mat: materials.deciduousLime },
          { x: 15, y: 9.8, z: 9, s: 1.5, mat: materials.pineDark },
          { x: 18, y: 10.2, z: 12, s: 1.6, mat: materials.pineMid },
          { x: 22, y: 9.8, z: 15, s: 1.4, mat: materials.deciduousEmerald },
        ].map((ct, idx) => (
          <group key={`cliff-tree-${idx}`} position={[ct.x, ct.y, ct.z]} scale={[ct.s, ct.s, ct.s]}>
            <mesh position={[0, 1.2, 0]} material={materials.treeTrunk}>
              <cylinderGeometry args={[0.18, 0.30, 2.4, 7]} />
            </mesh>
            <mesh position={[0, 3.2, 0]} material={ct.mat} castShadow>
              <dodecahedronGeometry args={[1.5, 0]} />
            </mesh>
          </group>
        ))}

        {/* Wooden Fence along Top Cliff Rim */}
        {[
          { x: 13, y: 9.8, z: 8.5, rot: 0.40 },
          { x: 16, y: 10.2, z: 11.5, rot: 0.45 },
          { x: 19, y: 10.4, z: 14.5, rot: 0.50 },
          { x: 22, y: 10.5, z: 17.5, rot: 0.55 },
        ].map((fPos, idx) => (
          <group key={`cliff-fence-${idx}`} position={[fPos.x, fPos.y, fPos.z]} rotation={[0, fPos.rot, 0]}>
            <mesh position={[-0.9, 0.45, 0]} material={materials.woodFence}>
              <cylinderGeometry args={[0.07, 0.08, 0.9, 6]} />
            </mesh>
            <mesh position={[0.9, 0.45, 0]} material={materials.woodFence}>
              <cylinderGeometry args={[0.07, 0.08, 0.9, 6]} />
            </mesh>
            <mesh position={[0, 0.75, 0]} material={materials.woodFence}>
              <boxGeometry args={[2.0, 0.08, 0.07]} />
            </mesh>
            <mesh position={[0, 0.40, 0]} material={materials.woodFence}>
              <boxGeometry args={[2.0, 0.08, 0.07]} />
            </mesh>
          </group>
        ))}

        {/* Talus & Scree Boulders along the Base of the Cliff */}
        {[
          { x: 6, y: 0.5, z: 8, s: 1.4 },
          { x: 9, y: 0.6, z: 5, s: 1.2 },
          { x: 13, y: 0.7, z: 7, s: 1.5 },
          { x: 15, y: 0.6, z: 17, s: 1.3 },
          { x: 19, y: 0.5, z: 19, s: 1.4 },
        ].map((r, idx) => (
          <mesh key={`scree-${idx}`} position={[r.x, r.y, r.z]} scale={[r.s, r.s * 0.7, r.s]} material={materials.rockGranite} castShadow>
            <dodecahedronGeometry args={[0.9, 0]} />
          </mesh>
        ))}
      </group>

      {/* ================================================================
          5. LEFT FOREST EMBANKMENT & WOODEN UTILITY POLES
             (Western Corridor: X = -16 to -32, Z = -34 to -6)
         ================================================================ */}
      <group name="left-forest-utility-corridor">
        {/* Raised Green Ridge Mound framing the far left */}
        <mesh position={[-34, 1.8, -20]} scale={[16, 4.5, 30]} castShadow receiveShadow>
          <sphereGeometry args={[1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <primitive object={materials.knollGrass} />
        </mesh>

        {/* Dense Wall of Green Trees on Left Ridge */}
        {[
          { x: -28, z: -32, s: 1.6, mat: materials.pineDark },
          { x: -32, z: -26, s: 1.7, mat: materials.deciduousLime },
          { x: -35, z: -20, s: 1.5, mat: materials.pineMid },
          { x: -33, z: -14, s: 1.8, mat: materials.deciduousEmerald },
          { x: -36, z: -8, s: 1.6, mat: materials.deciduousForest },
          { x: -38, z: -2, s: 1.75, mat: materials.pineDark },
          { x: -30, z: -36, s: 1.5, mat: materials.deciduousLime },
          { x: -37, z: -28, s: 1.65, mat: materials.pineMid },
        ].map((lt, idx) => (
          <group key={`left-tree-${idx}`} position={[lt.x, 1.4, lt.z]} scale={[lt.s, lt.s, lt.s]}>
            <mesh position={[0, 1.4, 0]} material={materials.treeTrunk}>
              <cylinderGeometry args={[0.2, 0.32, 2.8, 7]} />
            </mesh>
            <mesh position={[0, 3.6, 0]} material={lt.mat} castShadow>
              <dodecahedronGeometry args={[1.7, 0]} />
            </mesh>
          </group>
        ))}

        {/* RUSTIC WOODEN TELEPHONE / UTILITY POLES WITH CROSSARMS & WIRES */}
        {[
          { x: -16.0, z: -32.0, rotY: -0.3 },
          { x: -20.0, z: -26.0, rotY: -0.2 },
          { x: -24.0, z: -20.0, rotY: 0.0 },
          { x: -28.0, z: -14.0, rotY: 0.2 },
        ].map((pole, pIdx, arr) => (
          <group key={`util-pole-${pIdx}`} position={[pole.x, 0, pole.z]} rotation={[0, pole.rotY, 0]}>
            {/* Base Concrete Footing */}
            <mesh position={[0, 0.25, 0]} material={materials.rockGranite}>
              <cylinderGeometry args={[0.3, 0.4, 0.5, 7]} />
            </mesh>
            {/* Main Tall Cylindrical Timber Pole (Height 10.5m) */}
            <mesh position={[0, 5.25, 0]} material={materials.utilityPoleWood} castShadow>
              <cylinderGeometry args={[0.15, 0.22, 10.5, 7]} />
            </mesh>

            {/* Horizontal Wooden Crossarm at Y = 9.4m */}
            <mesh position={[0, 9.4, 0]} material={materials.utilityCrossarm}>
              <boxGeometry args={[2.5, 0.16, 0.15]} />
            </mesh>

            {/* Diagonal Metal Bracing Struts */}
            <mesh position={[-0.5, 8.85, 0]} rotation={[0, 0, -0.65]} material={materials.utilityCrossarm}>
              <cylinderGeometry args={[0.025, 0.025, 1.2, 5]} />
            </mesh>
            <mesh position={[0.5, 8.85, 0]} rotation={[0, 0, 0.65]} material={materials.utilityCrossarm}>
              <cylinderGeometry args={[0.025, 0.025, 1.2, 5]} />
            </mesh>

            {/* Ceramic Insulator Pegs on Crossarm */}
            {[-0.9, -0.3, 0.3, 0.9].map((ix, iIdx) => (
              <group key={`ins-${iIdx}`} position={[ix, 9.55, 0]}>
                <mesh material={materials.insulatorWhite}>
                  <cylinderGeometry args={[0.05, 0.07, 0.20, 6]} />
                </mesh>
              </group>
            ))}

            {/* Overhead Power Cables connecting to Next Pole */}
            {pIdx < arr.length - 1 && (
              <group
                position={[
                  (arr[pIdx + 1].x - pole.x) / 2,
                  9.52,
                  (arr[pIdx + 1].z - pole.z) / 2,
                ]}
                rotation={[
                  0,
                  Math.atan2(arr[pIdx + 1].x - pole.x, arr[pIdx + 1].z - pole.z) + Math.PI / 2,
                  0,
                ]}
              >
                {/* 2 Parallel Suspended Electrical Wires */}
                {[-0.4, 0.4].map((wOffset, wIdx) => (
                  <mesh key={`wire-${wIdx}`} position={[0, -0.12, wOffset]} material={materials.wireDark}>
                    <cylinderGeometry
                      args={[
                        0.015,
                        0.015,
                        Math.hypot(arr[pIdx + 1].x - pole.x, arr[pIdx + 1].z - pole.z),
                        5,
                      ]}
                    />
                  </mesh>
                ))}
              </group>
            )}
          </group>
        ))}

        {/* Scattered Boulders along West Shoulder */}
        {[
          { x: -19, z: -29, s: 1.3 },
          { x: -23, z: -23, s: 1.4 },
          { x: -27, z: -17, s: 1.5 },
          { x: -30, z: -11, s: 1.4 },
        ].map((r, idx) => (
          <mesh key={`west-rock-${idx}`} position={[r.x, 0.4, r.z]} scale={[r.s, r.s * 0.7, r.s]} material={materials.rockGranite} castShadow>
            <dodecahedronGeometry args={[0.9, 0]} />
          </mesh>
        ))}
      </group>

      {/* ================================================================
          6. LOWER-RIGHT FENCED AGRICULTURAL PLOT / CROP FIELD
             (Southern roadside: X = -12 to 0, Z = 34 to 46, aligned to road)
         ================================================================ */}
      <group position={[-6.0, 0, 39.0]} rotation={[0, -0.38, 0]} name="lower-right-agricultural-plot">
        {/* Dark Tilled Soil Field Bed */}
        <mesh position={[0, 0.08, 0]} rotation={[-Math.PI / 2, 0, 0]} material={materials.tilledSoil} receiveShadow>
          <planeGeometry args={[12.5, 9.5]} />
        </mesh>

        {/* 6 Parallel Raised Rows of Cultivated Crops */}
        {[-3.6, -2.1, -0.7, 0.7, 2.1, 3.6].map((rowZ, rIdx) => (
          <group key={`crop-row-${rIdx}`} position={[0, 0.20, rowZ]}>
            {/* Earthen Soil Mound Ridge */}
            <mesh position={[0, 0, 0]} material={materials.tilledSoil}>
              <boxGeometry args={[11.5, 0.20, 0.8]} />
            </mesh>

            {/* Continuous Foliage Canopy */}
            <mesh position={[0, 0.24, 0]} material={rIdx % 2 === 0 ? materials.cropGreen : materials.cropFoliageAlt} castShadow>
              <boxGeometry args={[11.2, 0.38, 0.65]} />
            </mesh>

            {/* Clustered Crop Bush Tufts along Row */}
            {[-4.5, -3.0, -1.5, 0, 1.5, 3.0, 4.5].map((cx, cIdx) => (
              <mesh
                key={`crop-tuft-${cIdx}`}
                position={[cx, 0.44, (cIdx % 2 === 0 ? 0.06 : -0.06)]}
                material={materials.cropFoliageAlt}
                castShadow
              >
                <sphereGeometry args={[0.26, 7, 7]} />
              </mesh>
            ))}

            {/* Red & White Produce Accents (Tomatoes/Produce Dots matching reference) */}
            {[-3.8, -1.8, 0.8, 2.8, 4.2].map((px, pIdx) => (
              <mesh
                key={`produce-${pIdx}`}
                position={[px, 0.58, (pIdx % 2 === 0 ? 0.08 : -0.08)]}
                material={rIdx % 2 === 0 ? materials.flowerRed : materials.flowerWhite}
                castShadow
              >
                <sphereGeometry args={[0.12, 6, 6]} />
              </mesh>
            ))}
          </group>
        ))}

        {/* Perimeter Wooden Fence Enclosing Agricultural Plot */}
        <group name="farm-perimeter-fence">
          {/* North Fence Rail (Z = 4.8) */}
          <group position={[0, 0, 4.8]}>
            <mesh position={[0, 0.65, 0]} material={materials.woodFence}><boxGeometry args={[12.6, 0.07, 0.07]} /></mesh>
            <mesh position={[0, 0.32, 0]} material={materials.woodFence}><boxGeometry args={[12.6, 0.07, 0.07]} /></mesh>
            {[-6.0, -3.0, 0, 3.0, 6.0].map((px, idx) => (
              <mesh key={`np-${idx}`} position={[px, 0.42, 0]} material={materials.woodFence}>
                <cylinderGeometry args={[0.06, 0.08, 0.90, 6]} />
              </mesh>
            ))}
          </group>

          {/* South Fence Rail (Z = -4.8) */}
          <group position={[0, 0, -4.8]}>
            <mesh position={[0, 0.65, 0]} material={materials.woodFence}><boxGeometry args={[12.6, 0.07, 0.07]} /></mesh>
            <mesh position={[0, 0.32, 0]} material={materials.woodFence}><boxGeometry args={[12.6, 0.07, 0.07]} /></mesh>
            {[-6.0, -3.0, 0, 3.0, 6.0].map((px, idx) => (
              <mesh key={`sp-${idx}`} position={[px, 0.42, 0]} material={materials.woodFence}>
                <cylinderGeometry args={[0.06, 0.08, 0.90, 6]} />
              </mesh>
            ))}
          </group>

          {/* West Fence Rail (X = -6.2) */}
          <group position={[-6.2, 0, 0]}>
            <mesh position={[0, 0.65, 0]} material={materials.woodFence}><boxGeometry args={[0.07, 0.07, 9.7]} /></mesh>
            <mesh position={[0, 0.32, 0]} material={materials.woodFence}><boxGeometry args={[0.07, 0.07, 9.7]} /></mesh>
            {[-3.0, 0, 3.0].map((pz, idx) => (
              <mesh key={`wp-${idx}`} position={[0, 0.42, pz]} material={materials.woodFence}>
                <cylinderGeometry args={[0.06, 0.08, 0.90, 6]} />
              </mesh>
            ))}
          </group>

          {/* East Fence Rail (X = 6.2) */}
          <group position={[6.2, 0, 0]}>
            <mesh position={[0, 0.65, 0]} material={materials.woodFence}><boxGeometry args={[0.07, 0.07, 9.7]} /></mesh>
            <mesh position={[0, 0.32, 0]} material={materials.woodFence}><boxGeometry args={[0.07, 0.07, 9.7]} /></mesh>
            {[-3.0, 0, 3.0].map((pz, idx) => (
              <mesh key={`ep-${idx}`} position={[0, 0.42, pz]} material={materials.woodFence}>
                <cylinderGeometry args={[0.06, 0.08, 0.90, 6]} />
              </mesh>
            ))}
          </group>
        </group>

        {/* Large Round Green Tree with Colorful Flowers beside Field (Matching Reference Image) */}
        <group position={[-7.5, 0, -2.0]} scale={[1.4, 1.4, 1.4]}>
          <mesh position={[0, 1.3, 0]} material={materials.treeTrunk}>
            <cylinderGeometry args={[0.20, 0.32, 2.6, 7]} />
          </mesh>
          <mesh position={[0, 3.6, 0]} material={materials.deciduousLime} castShadow>
            <dodecahedronGeometry args={[1.8, 0]} />
          </mesh>
          {/* Flower patch at base */}
          {[materials.flowerRed, materials.flowerWhite, materials.flowerPurple, materials.flowerYellow].map((fMat, idx) => (
            <mesh key={`farm-fl-${idx}`} position={[(idx - 1.5) * 0.5, 0.22, 0.6]} material={fMat} castShadow>
              <sphereGeometry args={[0.25, 7, 7]} />
            </mesh>
          ))}
        </group>

        {/* Roadside Mileage Milestone Marker Sign */}
        <group position={[-7.6, 0, 4.5]}>
          <mesh position={[0, 0.45, 0]} material={materials.rockGranite}>
            <boxGeometry args={[0.35, 0.9, 0.25]} />
          </mesh>
          <mesh position={[0, 0.70, 0.14]} material={materials.insulatorWhite}>
            <boxGeometry args={[0.25, 0.30, 0.04]} />
          </mesh>
        </group>
      </group>
    </group>
  );
};
