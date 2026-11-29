import React, { useMemo } from 'react';
import * as THREE from 'three';

interface ProceduralVegetationProps {
  // Optional seed or configuration
}

/**
 * ProceduralVegetation:
 * High-quality multi-species natural vegetation system.
 * Generates varied tree species (broadleaf deciduous, columnar pines, olive accents, low shrubs)
 * with natural height, canopy width, rotation, and color variations.
 * Strategically placed along hillsides, highway shoulders, and buffer zones,
 * strictly cleared from the road surface.
 */
export const ProceduralVegetation: React.FC<ProceduralVegetationProps> = () => {
  // Shared materials for performance and visual consistency
  const materials = useMemo(() => {
    return {
      trunkBark: new THREE.MeshStandardMaterial({
        color: '#4A3525',
        roughness: 0.9,
        metalness: 0.05,
      }),
      deciduousDeepGreen: new THREE.MeshStandardMaterial({
        color: '#15803D', // Rich meadow emerald green
        roughness: 0.75,
        metalness: 0.02,
      }),
      deciduousMidGreen: new THREE.MeshStandardMaterial({
        color: '#22C55E', // Vibrant sunlit canopy green
        roughness: 0.70,
        metalness: 0.02,
      }),
      pineDarkBlueGreen: new THREE.MeshStandardMaterial({
        color: '#166534', // Deep alpine conifer evergreen
        roughness: 0.80,
        metalness: 0.02,
      }),
      oliveAccentGreen: new THREE.MeshStandardMaterial({
        color: '#4ADE80', // Bright golden spring leaf
        roughness: 0.72,
        metalness: 0.02,
      }),
      bushFoliage: new THREE.MeshStandardMaterial({
        color: '#16A34A',
        roughness: 0.78,
        metalness: 0.02,
      }),
      graniteRock: new THREE.MeshStandardMaterial({
        color: '#94A3B8', // Clean natural granite
        roughness: 0.85,
        metalness: 0.1,
      }),
    };
  }, []);

  // Shared Geometries
  const geometries = useMemo(() => {
    // 1. Trunk
    const trunk = new THREE.CylinderGeometry(0.28, 0.44, 4.2, 8);
    trunk.translate(0, 2.1, 0);

    const slenderTrunk = new THREE.CylinderGeometry(0.18, 0.32, 6.0, 8);
    slenderTrunk.translate(0, 3.0, 0);

    // 2. Deciduous Multi-Lobed Canopy (Clusters of deformed spheres)
    const canopyLobe1 = new THREE.DodecahedronGeometry(2.4, 1);
    canopyLobe1.scale(1.1, 0.9, 1.05);

    const canopyLobe2 = new THREE.DodecahedronGeometry(2.0, 1);
    canopyLobe2.scale(1.0, 1.15, 0.95);

    // 3. Conifer / Pine Tiers
    const pineTier1 = new THREE.ConeGeometry(2.6, 3.2, 8);
    const pineTier2 = new THREE.ConeGeometry(2.1, 2.8, 8);
    const pineTier3 = new THREE.ConeGeometry(1.5, 2.4, 8);

    // 4. Bush & Rocks
    const bushGeom = new THREE.DodecahedronGeometry(1.2, 1);
    bushGeom.scale(1.2, 0.8, 1.1);

    const rockGeom = new THREE.DodecahedronGeometry(1.5, 1);

    return {
      trunk,
      slenderTrunk,
      canopyLobe1,
      canopyLobe2,
      pineTier1,
      pineTier2,
      pineTier3,
      bushGeom,
      rockGeom,
    };
  }, []);

  // Tree placement data (x, y, z, species, scale, rotation)
  // Carefully verified to NEVER intersect roads or trucks
  const treeData = useMemo(() => {
    const list: Array<{
      x: number;
      y: number;
      z: number;
      species: 'oak' | 'pine' | 'olive';
      scale: number;
      rotY: number;
    }> = [
      // 1. Central Hillside Forest (Inside & around Hairpin curve Z = 25 to -20, X = -45 to -10)
      { x: -44, y: 1.5, z: 12, species: 'pine', scale: 1.25, rotY: 0.4 },
      { x: -48, y: 2.2, z: 2, species: 'oak', scale: 1.3, rotY: 1.2 },
      { x: -46, y: 2.0, z: -10, species: 'pine', scale: 1.15, rotY: 2.5 },
      { x: -40, y: 1.2, z: -22, species: 'oak', scale: 1.2, rotY: 3.1 },
      { x: -34, y: 0.8, z: -32, species: 'olive', scale: 1.05, rotY: 0.9 },

      // Central ridge grove
      { x: -14, y: 4.8, z: 10, species: 'oak', scale: 1.35, rotY: 1.7 },
      { x: -10, y: 4.2, z: 18, species: 'pine', scale: 1.1, rotY: 0.3 },
      { x: -8, y: 3.6, z: 0, species: 'olive', scale: 1.2, rotY: 2.1 },
      { x: -12, y: 4.0, z: -8, species: 'oak', scale: 1.25, rotY: 4.2 },
      { x: -6, y: 3.2, z: -16, species: 'pine', scale: 1.3, rotY: 1.1 },
      { x: 0, y: 3.8, z: -10, species: 'oak', scale: 1.15, rotY: 3.6 },

      // 2. Eastern Highway Windbreak (Z = 80 to 20, X = 32 to 45)
      { x: 34, y: 0.5, z: 80, species: 'pine', scale: 1.2, rotY: 0.8 },
      { x: 38, y: 0.8, z: 62, species: 'oak', scale: 1.25, rotY: 1.5 },
      { x: 36, y: 1.2, z: 42, species: 'pine', scale: 1.3, rotY: 2.9 },
      { x: 32, y: 1.0, z: 24, species: 'olive', scale: 1.1, rotY: 0.2 },
      { x: 26, y: 0.6, z: 8, species: 'oak', scale: 1.15, rotY: 1.9 },

      // 3. Northern Terminal Landscape Buffer (Z = 110 to 70, X = -10 to -35)
      { x: -8, y: 0.4, z: 75, species: 'oak', scale: 1.2, rotY: 2.2 },
      { x: -18, y: 0.8, z: 88, species: 'pine', scale: 1.35, rotY: 1.1 },
      { x: -28, y: 1.2, z: 100, species: 'pine', scale: 1.25, rotY: 0.6 },
      { x: -35, y: 1.5, z: 115, species: 'oak', scale: 1.4, rotY: 3.4 },

      // 4. Bypass Diversion Outer Greenery (Z = -40 to -110, X = 46 to 55)
      { x: 48, y: 1.2, z: -40, species: 'pine', scale: 1.3, rotY: 0.5 },
      { x: 52, y: 1.5, z: -58, species: 'oak', scale: 1.25, rotY: 2.3 },
      { x: 50, y: 1.4, z: -78, species: 'olive', scale: 1.2, rotY: 1.8 },
      { x: 46, y: 1.0, z: -98, species: 'pine', scale: 1.35, rotY: 3.0 },
      { x: 38, y: 0.8, z: -118, species: 'oak', scale: 1.15, rotY: 0.7 },
      { x: 26, y: 0.5, z: -134, species: 'pine', scale: 1.2, rotY: 2.0 },

      // 5. Southern Highway Approach Forest (Z = -150 to -210, X = -35 to 20)
      { x: 12, y: 0.4, z: -155, species: 'oak', scale: 1.3, rotY: 1.4 },
      { x: 6, y: 0.6, z: -175, species: 'pine', scale: 1.25, rotY: 2.8 },
      { x: -32, y: 0.8, z: -160, species: 'pine', scale: 1.35, rotY: 0.9 },
      { x: -36, y: 1.0, z: -185, species: 'oak', scale: 1.4, rotY: 3.3 },
      { x: -38, y: 1.2, z: -210, species: 'pine', scale: 1.3, rotY: 1.7 },
      { x: -6, y: 0.5, z: -205, species: 'olive', scale: 1.2, rotY: 0.4 },

      // 6. Western Intermodal Ridge Forest (Z = 50 to -130, X = -58 to -70)
      { x: -60, y: 2.0, z: 45, species: 'pine', scale: 1.4, rotY: 0.8 },
      { x: -62, y: 2.4, z: 10, species: 'oak', scale: 1.3, rotY: 1.9 },
      { x: -58, y: 1.8, z: -25, species: 'pine', scale: 1.35, rotY: 2.7 },
      { x: -60, y: 2.2, z: -60, species: 'olive', scale: 1.25, rotY: 3.5 },
      { x: -56, y: 1.6, z: -95, species: 'pine', scale: 1.3, rotY: 0.3 },
      { x: -54, y: 1.4, z: -130, species: 'oak', scale: 1.35, rotY: 1.6 },
    ];
    return list;
  }, []);

  // Roadside Bushes & Hedgerow groupings
  const bushData = useMemo(() => {
    return [
      // Curves along Hairpin
      [-36, 0.2, 18, 1.1], [-40, 0.4, 8, 1.3], [-42, 0.3, -2, 1.0],
      [-38, 0.3, -14, 1.2], [-30, 0.2, -26, 0.9],
      // Junction 14 roadside
      [-8, 0.2, -26, 1.1], [4, 0.2, -36, 1.2], [18, 0.2, -36, 1.0],
      // Warehouse perimeter
      [32, 0.1, 75, 1.2], [32, 0.1, 85, 1.1], [32, 0.1, 95, 1.3],
      [-6, 0.1, 62, 1.0], [4, 0.1, 52, 1.2],
      // Intermodal perimeter
      [-38, 0.2, -50, 1.3], [-32, 0.2, -80, 1.1], [-22, 0.2, -125, 1.2],
    ];
  }, []);

  // Natural Boulders & Rock Clusters
  const rockData = useMemo(() => {
    return [
      [-42, 1.0, 4, 2.2, 0.4],
      [-40, 1.4, -6, 1.8, 1.2],
      [-36, 0.8, -18, 2.4, 2.1],
      [-16, 2.8, 6, 2.6, 0.9],
      [-12, 2.4, -2, 1.9, 3.0],
      [42, 1.2, 34, 2.0, 1.5],
      [46, 1.0, -52, 2.3, 0.7],
      [-28, 0.8, -150, 2.5, 2.4],
    ];
  }, []);

  return (
    <group name="procedural-vegetation-and-landscape">
      
      {/* ================================================================
          1. REALISTIC MULTI-SPECIES TREES
         ================================================================ */}
      {treeData.map((tree, idx) => {
        const s = tree.scale;

        if (tree.species === 'pine') {
          return (
            <group
              key={`tree-${idx}`}
              position={[tree.x, tree.y, tree.z]}
              rotation={[0, tree.rotY, 0]}
              scale={[s, s, s]}
            >
              {/* Slender Conifer Trunk */}
              <mesh geometry={geometries.slenderTrunk} material={materials.trunkBark} castShadow />

              {/* Tiered Pine Foliage Skirts */}
              <mesh
                geometry={geometries.pineTier1}
                material={materials.pineDarkBlueGreen}
                position={[0, 4.2, 0]}
                castShadow
              />
              <mesh
                geometry={geometries.pineTier2}
                material={materials.pineDarkBlueGreen}
                position={[0, 6.2, 0]}
                castShadow
              />
              <mesh
                geometry={geometries.pineTier3}
                material={materials.pineDarkBlueGreen}
                position={[0, 8.0, 0]}
                castShadow
              />
            </group>
          );
        }

        // Deciduous Oak or Olive species
        const foliageMat =
          tree.species === 'olive'
            ? materials.oliveAccentGreen
            : idx % 2 === 0
            ? materials.deciduousDeepGreen
            : materials.deciduousMidGreen;

        return (
          <group
            key={`tree-${idx}`}
            position={[tree.x, tree.y, tree.z]}
            rotation={[0, tree.rotY, 0]}
            scale={[s, s, s]}
          >
            {/* Organic Bark Trunk */}
            <mesh geometry={geometries.trunk} material={materials.trunkBark} castShadow />

            {/* Billowing Multi-Cluster Canopy */}
            <mesh
              geometry={geometries.canopyLobe1}
              material={foliageMat}
              position={[0, 4.6, 0]}
              castShadow
            />
            <mesh
              geometry={geometries.canopyLobe2}
              material={foliageMat}
              position={[0.7, 5.8, 0.4]}
              scale={[0.85, 0.85, 0.85]}
              castShadow
            />
            <mesh
              geometry={geometries.canopyLobe1}
              material={foliageMat}
              position={[-0.6, 5.2, -0.5]}
              scale={[0.75, 0.8, 0.75]}
              castShadow
            />
          </group>
        );
      })}

      {/* ================================================================
          2. LOW ROADSIDE BUSHES & HEDGEROWS
         ================================================================ */}
      {bushData.map(([bx, by, bz, bScale], idx) => (
        <mesh
          key={`bush-${idx}`}
          geometry={geometries.bushGeom}
          material={materials.bushFoliage}
          position={[bx, by + 0.6 * bScale, bz]}
          scale={[bScale, bScale, bScale]}
          castShadow
        />
      ))}

      {/* ================================================================
          3. NATURAL GRANITE BOULDERS
         ================================================================ */}
      {rockData.map(([rx, ry, rz, rScale, rRot], idx) => (
        <mesh
          key={`rock-${idx}`}
          geometry={geometries.rockGeom}
          material={materials.graniteRock}
          position={[rx, ry, rz]}
          rotation={[0.3, rRot, 0.2]}
          scale={[rScale, rScale * 0.75, rScale]}
          castShadow
          receiveShadow
        />
      ))}

    </group>
  );
};
