import React, { useMemo } from 'react';
import * as THREE from 'three';
import { 
  mainRoadCurve, 
  bypassRoadCurve, 
  westRoadCurve,
} from './haulixConstants';
import { Scene2WindingEnvironment } from './Scene2WindingEnvironment';

interface RealisticLogisticsEnvironmentProps {
  activeSceneIndex: number;
}

/**
 * Procedural ribbon road geometry generator:
 * Generates continuous, seamless asphalt road surface, concrete border curbs,
 * and dashed center markings along 3D CatmullRom splines.
 * 
 * Normals point up into +Y using counter-clockwise winding.
 */
function createCurvedRoadGeometry(
  curve: THREE.Curve<THREE.Vector3>,
  numSegments = 280,
  roadWidth = 8.6,
  curbWidth = 0.50,
  exclusionZones: Array<{ center: THREE.Vector3; radius: number; suppressLeft?: boolean; suppressRight?: boolean; suppressDash?: boolean }> = []
) {
  const points = curve.getSpacedPoints(numSegments);
  const up = new THREE.Vector3(0, 1, 0);

  const roadPositions: number[] = [];
  const roadUvs: number[] = [];
  const roadIndices: number[] = [];

  const curbPositions: number[] = [];
  const curbIndices: number[] = [];

  const dashPositions: number[] = [];
  const dashIndices: number[] = [];

  const dashWidth = 0.28;

  function getSuppression(p: THREE.Vector3) {
    let sLeft = false;
    let sRight = false;
    let sDash = false;
    for (const ez of exclusionZones) {
      if (p.distanceTo(ez.center) <= ez.radius) {
        if (ez.suppressLeft) sLeft = true;
        if (ez.suppressRight) sRight = true;
        if (ez.suppressDash) sDash = true;
      }
    }
    return { sLeft, sRight, sDash };
  }

  const pointData = points.map((p, i) => {
    const u = i / numSegments;
    const tangent = curve.getTangentAt(u).normalize();
    const normal = new THREE.Vector3().crossVectors(tangent, up).normalize();
    const supp = getSuppression(p);
    return { p, u, tangent, normal, supp };
  });

  for (let i = 0; i <= numSegments; i++) {
    const { p, u, normal, supp } = pointData[i];
    const halfW = roadWidth / 2;

    const left = p.clone().addScaledVector(normal, halfW);
    const right = p.clone().addScaledVector(normal, -halfW);

    const vIdx = roadPositions.length / 3;
    // Road surface at Y = 0.12
    roadPositions.push(left.x, 0.12, left.z);
    roadPositions.push(right.x, 0.12, right.z);

    roadUvs.push(0, u * 40);
    roadUvs.push(1, u * 40);

    if (i < numSegments) {
      // Counter-clockwise winding so normal faces UP into +Y
      roadIndices.push(vIdx, vIdx + 2, vIdx + 1);
      roadIndices.push(vIdx + 1, vIdx + 2, vIdx + 3);

      const nextData = pointData[i + 1];
      const nextLeft = nextData.p.clone().addScaledVector(nextData.normal, halfW);
      const nextRight = nextData.p.clone().addScaledVector(nextData.normal, -halfW);

      // Left curb (Y = 0.18)
      if (!supp.sLeft && !nextData.supp.sLeft) {
        const outerL = left.clone().addScaledVector(normal, curbWidth);
        const nextOuterL = nextLeft.clone().addScaledVector(nextData.normal, curbWidth);
        const cIdx = curbPositions.length / 3;
        curbPositions.push(left.x, 0.18, left.z);
        curbPositions.push(outerL.x, 0.18, outerL.z);
        curbPositions.push(nextLeft.x, 0.18, nextLeft.z);
        curbPositions.push(nextOuterL.x, 0.18, nextOuterL.z);

        curbIndices.push(cIdx, cIdx + 2, cIdx + 1);
        curbIndices.push(cIdx + 1, cIdx + 2, cIdx + 3);
      }

      // Right curb (Y = 0.18)
      if (!supp.sRight && !nextData.supp.sRight) {
        const outerR = right.clone().addScaledVector(normal, -curbWidth);
        const nextOuterR = nextRight.clone().addScaledVector(nextData.normal, -curbWidth);
        const cIdx = curbPositions.length / 3;
        curbPositions.push(right.x, 0.18, right.z);
        curbPositions.push(outerR.x, 0.18, outerR.z);
        curbPositions.push(nextRight.x, 0.18, nextRight.z);
        curbPositions.push(nextOuterR.x, 0.18, nextOuterR.z);

        curbIndices.push(cIdx, cIdx + 1, cIdx + 2);
        curbIndices.push(cIdx + 1, cIdx + 3, cIdx + 2);
      }

      // Dashed center line (Y = 0.14)
      if (!supp.sDash && i % 4 < 2) {
        const dHalf = dashWidth / 2;
        const dL = p.clone().addScaledVector(normal, dHalf);
        const dR = p.clone().addScaledVector(normal, -dHalf);
        const ndL = nextData.p.clone().addScaledVector(nextData.normal, dHalf);
        const ndR = nextData.p.clone().addScaledVector(nextData.normal, -dHalf);

        const dIdx = dashPositions.length / 3;
        dashPositions.push(dL.x, 0.14, dL.z);
        dashPositions.push(dR.x, 0.14, dR.z);
        dashPositions.push(ndL.x, 0.14, ndL.z);
        dashPositions.push(ndR.x, 0.14, ndR.z);

        dashIndices.push(dIdx, dIdx + 2, dIdx + 1);
        dashIndices.push(dIdx + 1, dIdx + 2, dIdx + 3);
      }
    }
  }

  const roadGeom = new THREE.BufferGeometry();
  roadGeom.setAttribute('position', new THREE.Float32BufferAttribute(roadPositions, 3));
  roadGeom.setAttribute('uv', new THREE.Float32BufferAttribute(roadUvs, 2));
  roadGeom.setIndex(roadIndices);
  roadGeom.computeVertexNormals();

  const curbGeom = new THREE.BufferGeometry();
  if (curbPositions.length > 0) {
    curbGeom.setAttribute('position', new THREE.Float32BufferAttribute(curbPositions, 3));
    curbGeom.setIndex(curbIndices);
    curbGeom.computeVertexNormals();
  }

  const dashGeom = new THREE.BufferGeometry();
  if (dashPositions.length > 0) {
    dashGeom.setAttribute('position', new THREE.Float32BufferAttribute(dashPositions, 3));
    dashGeom.setIndex(dashIndices);
    dashGeom.computeVertexNormals();
  }

  return { roadGeom, curbGeom, dashGeom };
}

export const RealisticLogisticsEnvironment: React.FC<RealisticLogisticsEnvironmentProps> = ({
  activeSceneIndex,
}) => {
  // 1. High-Precision Road Geometries
  const mainRoad = useMemo(() => {
    return createCurvedRoadGeometry(mainRoadCurve, 280, 8.6, 0.50, [
      {
        center: new THREE.Vector3(-2, 0.08, -32), // Junction 14
        radius: 9.0,
        suppressRight: true,
      },
      {
        center: new THREE.Vector3(-4, 0.08, -132), // South Merge
        radius: 8.5,
        suppressRight: true,
      },
    ]);
  }, []);

  const bypassRoad = useMemo(() => {
    return createCurvedRoadGeometry(bypassRoadCurve, 180, 7.8, 0.50, [
      {
        center: new THREE.Vector3(-2, 0.08, -32), // Junction 14 entrance
        radius: 8.5,
        suppressLeft: true,
        suppressDash: true,
      },
      {
        center: new THREE.Vector3(-4, 0.08, -132), // South Merge exit
        radius: 8.5,
        suppressLeft: true,
      },
    ]);
  }, []);

  const westRoad = useMemo(() => {
    return createCurvedRoadGeometry(westRoadCurve, 160, 7.6, 0.50);
  }, []);

  // Dynamic Bay Number Placard Textures (01 to 06)
  const bayTextures = useMemo(() => {
    return [1, 2, 3, 4, 5, 6].map((num) => {
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 128;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#0F172A';
        ctx.fillRect(0, 0, 256, 128);
        ctx.strokeStyle = '#FBBF24';
        ctx.lineWidth = 6;
        ctx.strokeRect(4, 4, 248, 120);

        // Green status LED dot
        ctx.fillStyle = '#22C55E';
        ctx.beginPath();
        ctx.arc(36, 36, 10, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#FFFFFF';
        ctx.font = 'bold 64px monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`0${num}`, 138, 58);

        ctx.fillStyle = '#94A3B8';
        ctx.font = 'bold 18px sans-serif';
        ctx.fillText(`DOCK BAY 0${num}`, 138, 104);
      }
      const tex = new THREE.CanvasTexture(canvas);
      tex.needsUpdate = true;
      return tex;
    });
  }, []);

  // Painted Pavement Stall Ground Stencils (BAY 01 to BAY 06)
  const pavementStencils = useMemo(() => {
    return [1, 2, 3, 4, 5, 6].map((num) => {
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 128;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, 256, 128);
        ctx.fillStyle = '#F59E0B';
        ctx.font = 'bold 44px monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`BAY 0${num}`, 128, 48);
        ctx.font = 'bold 36px sans-serif';
        ctx.fillText(`▲  ▲`, 128, 96);
      }
      const tex = new THREE.CanvasTexture(canvas);
      tex.needsUpdate = true;
      return tex;
    });
  }, []);

  // Hub 01 Corporate Signage Texture
  const hubSignTexture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#1749ED';
      ctx.fillRect(0, 0, 1024, 128);
      ctx.strokeStyle = '#60A5FA';
      ctx.lineWidth = 4;
      ctx.strokeRect(4, 4, 1016, 120);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 48px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('FLEETFORGE // TERMINAL HUB 01', 512, 50);

      ctx.fillStyle = '#BAE6FD';
      ctx.font = 'bold 22px monospace';
      ctx.fillText('AUTOMATED FREIGHT LOGISTICS // REGION NORTHEAST', 512, 94);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.needsUpdate = true;
    return tex;
  }, []);

  // Yellow & Black Diagonal Hazard Caution Striping Texture
  const hazardStripeTexture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#FBBF24';
      ctx.fillRect(0, 0, 256, 64);
      ctx.fillStyle = '#0F172A';
      for (let x = -64; x < 320; x += 32) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x + 16, 0);
        ctx.lineTo(x - 16, 64);
        ctx.lineTo(x - 32, 64);
        ctx.closePath();
        ctx.fill();
      }
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(4, 1);
    tex.needsUpdate = true;
    return tex;
  }, []);

  // "LOADING DOCK" Sign Texture (Haulix Image_0 Reference)
  const loadingDockSignTexture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#CBD5E1';
      ctx.fillRect(0, 0, 256, 64);
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 3;
      ctx.strokeRect(2, 2, 252, 60);

      ctx.fillStyle = '#1E293B';
      ctx.font = 'bold 26px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('LOADING DOCK', 128, 32);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.needsUpdate = true;
    return tex;
  }, []);

  // 2. High-Quality Miniature PBR Materials (Haulix 1:1 Palette)
  const materials = useMemo(() => {
    return {
      asphalt: new THREE.MeshStandardMaterial({
        color: '#28303C', // Premium dark slate charcoal asphalt
        roughness: 0.65,
        metalness: 0.10,
        side: THREE.DoubleSide,
      }),
      concreteCurb: new THREE.MeshStandardMaterial({
        color: '#E2E8F0', // Clean architectural white-grey concrete
        roughness: 0.40,
        metalness: 0.05,
        side: THREE.DoubleSide,
      }),
      whiteMarkings: new THREE.MeshBasicMaterial({
        color: '#FFFFFF',
        side: THREE.DoubleSide,
      }),
      yellowMarkings: new THREE.MeshBasicMaterial({
        color: '#F59E0B',
        side: THREE.DoubleSide,
      }),
      baseTerrain: new THREE.MeshStandardMaterial({
        color: '#529E2E', // Vibrant rich lush meadow green (Haulix grass)
        roughness: 0.82,
        metalness: 0.02,
      }),
      rollingHills: new THREE.MeshStandardMaterial({
        color: '#468E24', // Sculpted hill green
        roughness: 0.80,
        metalness: 0.02,
      }),
      warehouseWhite: new THREE.MeshStandardMaterial({
        color: '#F8FAFC',
        roughness: 0.35,
        metalness: 0.10,
      }),
      warehousePanels: new THREE.MeshStandardMaterial({
        color: '#EDF2F7',
        roughness: 0.45,
        metalness: 0.15,
      }),
      warehouseTrimBlue: new THREE.MeshStandardMaterial({
        color: '#1749ED', // FleetForge Electric Blue
        roughness: 0.25,
        metalness: 0.30,
      }),
      warehouseRoof: new THREE.MeshStandardMaterial({
        color: '#CBD5E1',
        roughness: 0.70,
        metalness: 0.15,
      }),
      warehouseApron: new THREE.MeshStandardMaterial({
        color: '#D8E2EC', // Smooth concrete staging apron
        roughness: 0.55,
        metalness: 0.05,
        side: THREE.DoubleSide,
      }),
      dockDoor: new THREE.MeshStandardMaterial({
        color: '#334155',
        roughness: 0.70,
      }),
      dockYellowFrame: new THREE.MeshBasicMaterial({
        color: '#FBBF24',
      }),
      truckBlueCab: new THREE.MeshStandardMaterial({
        color: '#2563EB',
        roughness: 0.25,
        metalness: 0.35,
      }),
      truckWhiteTrailer: new THREE.MeshStandardMaterial({
        color: '#FFFFFF',
        roughness: 0.30,
        metalness: 0.10,
      }),
      chromeMetal: new THREE.MeshStandardMaterial({
        color: '#FFFFFF',
        roughness: 0.10,
        metalness: 0.95,
      }),
      darkRubber: new THREE.MeshStandardMaterial({
        color: '#1E293B',
        roughness: 0.85,
      }),
      craneWhite: new THREE.MeshStandardMaterial({
        color: '#F1F5F9',
        roughness: 0.35,
        metalness: 0.30,
      }),
      craneBlue: new THREE.MeshStandardMaterial({
        color: '#1D4ED8',
        roughness: 0.30,
        metalness: 0.30,
      }),
      containerBlue: new THREE.MeshStandardMaterial({ color: '#2563EB', roughness: 0.5 }),
      containerRed: new THREE.MeshStandardMaterial({ color: '#DC2626', roughness: 0.5 }),
      containerWhite: new THREE.MeshStandardMaterial({ color: '#F8FAFC', roughness: 0.4 }),
      containerGreen: new THREE.MeshStandardMaterial({ color: '#16A34A', roughness: 0.5 }),
      serviceOrange: new THREE.MeshStandardMaterial({
        color: '#EA580C',
        roughness: 0.4,
      }),
      treeTrunk: new THREE.MeshStandardMaterial({
        color: '#5C4033',
        roughness: 0.9,
      }),
      treeGreen1: new THREE.MeshStandardMaterial({
        color: '#2D8A29', // Deep Forest Green
        roughness: 0.75,
      }),
      treeGreen2: new THREE.MeshStandardMaterial({
        color: '#3BA337', // Vibrant Emerald
        roughness: 0.70,
      }),
      treeGreen3: new THREE.MeshStandardMaterial({
        color: '#54BD4F', // Sunlit Spring Green
        roughness: 0.68,
      }),
      hedgeDark: new THREE.MeshStandardMaterial({
        color: '#1B5E20', // Clipped boxwood
        roughness: 0.80,
      }),
      hedgeEmerald: new THREE.MeshStandardMaterial({
        color: '#2E7D32', // Compact shrub
        roughness: 0.75,
      }),
      hedgeLime: new THREE.MeshStandardMaterial({
        color: '#43A047', // Light green topiary
        roughness: 0.72,
      }),
      gardenMulch: new THREE.MeshStandardMaterial({
        color: '#3E2723', // Rich dark soil / bark mulch
        roughness: 0.95,
      }),
      palletWood: new THREE.MeshStandardMaterial({
        color: '#C49A6C', // Clean pine timber
        roughness: 0.85,
        metalness: 0.05,
      }),
      bollardYellow: new THREE.MeshStandardMaterial({
        color: '#FBBF24',
        roughness: 0.35,
        metalness: 0.20,
      }),
      wheelGuideYellow: new THREE.MeshStandardMaterial({
        color: '#F59E0B',
        roughness: 0.40,
        metalness: 0.30,
      }),
      officeGlass: new THREE.MeshStandardMaterial({
        color: '#38BDF8',
        roughness: 0.10,
        metalness: 0.85,
      }),
      darkSteel: new THREE.MeshStandardMaterial({
        color: '#1E293B',
        roughness: 0.40,
        metalness: 0.70,
      }),
      lampWarm: new THREE.MeshBasicMaterial({
        color: '#FEF08A',
      }),
      graniteRock: new THREE.MeshStandardMaterial({
        color: '#94A3B8',
        roughness: 0.85,
      }),
      treeFoliageShade: new THREE.MeshStandardMaterial({
        color: '#16501E', // Deep shaded foliage underside
        roughness: 0.76,
      }),
      treeFoliageMid: new THREE.MeshStandardMaterial({
        color: '#267C1E', // Rich emerald mid-canopy
        roughness: 0.70,
      }),
      treeFoliageSun: new THREE.MeshStandardMaterial({
        color: '#44A728', // Sunlit bright green
        roughness: 0.65,
      }),
      treeFoliageHighlight: new THREE.MeshStandardMaterial({
        color: '#62BD33', // Golden spring crown highlight
        roughness: 0.62,
      }),
      treeTrunkBark: new THREE.MeshStandardMaterial({
        color: '#4E3629', // Organic brown bark
        roughness: 0.88,
      }),
      cargoBoxBrown: new THREE.MeshStandardMaterial({
        color: '#B47A46', // Corrugated cardboard
        roughness: 0.82,
      }),
      cargoWrapWhite: new THREE.MeshStandardMaterial({
        color: '#F1F5F9', // Shrink-wrapped pallet cargo
        roughness: 0.35,
      }),
      hazardMat: new THREE.MeshBasicMaterial({
        map: hazardStripeTexture,
      }),
      terracottaPot: new THREE.MeshStandardMaterial({
        color: '#C2410C', // Warm clay pottery
        roughness: 0.85,
      }),
      flowerRed: new THREE.MeshStandardMaterial({
        color: '#EF4444',
        roughness: 0.5,
      }),
      flowerPurple: new THREE.MeshStandardMaterial({
        color: '#A855F7',
        roughness: 0.5,
      }),
      flowerWhite: new THREE.MeshStandardMaterial({
        color: '#FFFFFF',
        roughness: 0.4,
      }),
      flowerYellow: new THREE.MeshStandardMaterial({
        color: '#FBBF24',
        roughness: 0.5,
      }),
      solarBlue: new THREE.MeshStandardMaterial({
        color: '#1E40AF', // Vibrant photovoltaic blue
        roughness: 0.25,
        metalness: 0.60,
        emissive: '#1E3A8A',
        emissiveIntensity: 0.25,
      }),
      forkliftOrange: new THREE.MeshStandardMaterial({
        color: '#EA580C', // Industrial forklift orange
        roughness: 0.35,
        metalness: 0.30,
      }),
      ivyGreen: new THREE.MeshStandardMaterial({
        color: '#15803D', // Lush climbing vine
        roughness: 0.85,
      }),
      skidMarkMat: new THREE.MeshBasicMaterial({
        color: '#1E293B',
        opacity: 0.35,
        transparent: true,
        side: THREE.DoubleSide,
      }),
    };
  }, [hazardStripeTexture]);

  // 3. Vast Foundation Ground Plane (1200m x 1200m)
  const vastGroundPlane = useMemo(() => {
    const geom = new THREE.PlaneGeometry(1200, 1200);
    geom.rotateX(-Math.PI / 2);
    return geom;
  }, []);

  // 4. Clustered Miniature Trees Data (Preserved strictly for other scenes)
  const trees = useMemo(() => {
    return [
      // Eastern Highway Buffer
      { x: 26, z: 28, scale: 1.25, mat: 'treeGreen2' },
      { x: 32, z: 12, scale: 1.4, mat: 'treeGreen1' },
      { x: 28, z: -12, scale: 1.3, mat: 'treeGreen3' },

      // Bypass Outer Greenery
      { x: 48, z: -55, scale: 1.35, mat: 'treeGreen1' },
      { x: 46, z: -80, scale: 1.4, mat: 'treeGreen2' },
      { x: 42, z: -105, scale: 1.25, mat: 'treeGreen3' },

      // Southern Expressway Groves
      { x: -26, z: -150, scale: 1.4, mat: 'treeGreen1' },
      { x: -30, z: -175, scale: 1.5, mat: 'treeGreen2' },
      { x: 12, z: -150, scale: 1.3, mat: 'treeGreen3' },
      { x: 10, z: -180, scale: 1.35, mat: 'treeGreen1' },
    ];
  }, []);

  return (
    <group name="haulix-logistics-world">
      {/* ================================================================
          1. FOUNDATION VAST GROUND (RICH VIBRANT GREEN MEADOW)
         ================================================================ */}
      <mesh
        geometry={vastGroundPlane}
        material={materials.baseTerrain}
        position={[0, 0, 0]}
        receiveShadow
      />

      {/* ================================================================
          2. SCULPTED ROLLING GREEN HILLS (ORGANIC 3D TERRAIN)
          Strictly cleared from road corridors and structures
         ================================================================ */}
      <group name="rolling-hills">
        {/* Ridge Behind Terminal Hub 01 (Cleared with generous buffer zone) */}
        <mesh position={[12, 3.0, 160]} scale={[55, 7.5, 24]}>
          <sphereGeometry args={[1, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <primitive object={materials.rollingHills} />
        </mesh>

        {/* Western Hill behind warehouse (Set back clear of perimeter) */}
        <mesh position={[-72, 3.5, 115]} scale={[28, 8.0, 32]}>
          <sphereGeometry args={[1, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <primitive object={materials.rollingHills} />
        </mesh>

        {/* Eastern Hill behind warehouse (Pushed back to eliminate left-corner clipping) */}
        <mesh position={[96, 4.0, 120]} scale={[28, 9.0, 32]}>
          <sphereGeometry args={[1, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <primitive object={materials.rollingHills} />
        </mesh>

        {/* Eastern Scenic Knoll */}
        <mesh position={[48, 2.5, 15]} scale={[16, 5.5, 30]}>
          <sphereGeometry args={[1, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <primitive object={materials.rollingHills} />
        </mesh>

        {/* Bypass Outer Ridge */}
        <mesh position={[62, 3.0, -75]} scale={[18, 6.0, 40]}>
          <sphereGeometry args={[1, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <primitive object={materials.rollingHills} />
        </mesh>
      </group>

      {/* ================================================================
          SCENE 2: FIRST MILE SURROUNDING LOGISTICS ENVIRONMENT
          (Rich Multi-Tiered Central Knoll, Mixed Alpine Pines & Deciduous
           Canopy, Dirt Trails, Fences, Quarry Cliff, Utility Poles & Crops)
         ================================================================ */}
      <Scene2WindingEnvironment activeSceneIndex={activeSceneIndex} />

      {/* ================================================================
          3. SCENE 1: TERMINAL HUB 01 HIGH-DETAIL TRUCK GODOWN & LANDSCAPING
          (Image_0 Concept Reference: Rich Industrial Godown, Rooftop Solars,
           Lush Floral Garden Beds, Potted Plants, Forklifts, Skid Marks, Clutter)
         ================================================================ */}
      <group position={[10, 0, 92]} name="terminal-hub-01">
        
        {/* ==============================================================
            A. MAIN WAREHOUSE (GODOWN) BUILDING & ROOFTOP INFRASTRUCTURE
           ============================================================== */}
        {/* Main Warehouse Distribution Building Body */}
        <mesh position={[4, 8.25, 18]} castShadow receiveShadow material={materials.warehousePanels}>
          <boxGeometry args={[92, 16.5, 34]} />
        </mesh>

        {/* Roof Parapet & Grey Industrial Membrane Roof */}
        <mesh position={[4, 16.55, 18]} material={materials.warehouseRoof}>
          <boxGeometry args={[90, 0.35, 32]} />
        </mesh>
        <mesh position={[4, 16.85, 18]} material={materials.darkSteel}>
          <boxGeometry args={[92.4, 0.3, 34.4]} />
        </mesh>

        {/* Clear Roof Panel Lines across the warehouse roof */}
        {[-8, -2, 4, 10, 16, 22, 28].map((rz, idx) => (
          <mesh key={`roof-line-${idx}`} position={[4, 16.74, rz]} material={materials.darkSteel}>
            <boxGeometry args={[89.5, 0.04, 0.08]} />
          </mesh>
        ))}

        {/* Horizontal Wall Panelling Accent Grooves */}
        {[3.0, 6.0, 9.0, 12.0, 14.5].map((gy, idx) => (
          <mesh key={`groove-${idx}`} position={[4, gy, 0.96]} material={materials.darkSteel}>
            <boxGeometry args={[92.1, 0.08, 0.05]} />
          </mesh>
        ))}

        {/* Vertical Rainwater Downspouts / Drainage Pipes on Front Facade */}
        {[-38, -26, -14, -2, 10, 22, 34].map((px, idx) => (
          <mesh key={`downpipe-${idx}`} position={[px, 8.0, 0.98]} material={materials.darkSteel}>
            <cylinderGeometry args={[0.07, 0.07, 16.0, 8]} />
          </mesh>
        ))}

        {/* Continuous Architectural Blue Trim Band with Brand Plaque */}
        <mesh position={[4, 14.8, 0.98]} material={materials.warehouseTrimBlue}>
          <boxGeometry args={[92.2, 1.6, 0.15]} />
        </mesh>
        <mesh position={[4, 14.8, 0.88]} rotation={[0, Math.PI, 0]}>
          <planeGeometry args={[26, 1.35]} />
          <meshBasicMaterial map={hubSignTexture} side={THREE.DoubleSide} />
        </mesh>

        {/* ROOFTOP SOLAR PANEL ARRAYS (Haulix Image_0 Reference) */}
        {[-16, 16].map((sx, sIdx) => (
          <group key={`solar-array-${sIdx}`} position={[sx, 17.1, 14]} rotation={[-0.18, 0, 0]}>
            {/* Aluminium Frame */}
            <mesh material={materials.darkSteel}>
              <boxGeometry args={[16.2, 0.22, 10.2]} />
            </mesh>
            {/* Photovoltaic Cells Surface */}
            <mesh position={[0, 0.14, 0]} rotation={[-Math.PI / 2, 0, 0]} material={materials.solarBlue}>
              <planeGeometry args={[15.8, 9.8]} />
            </mesh>
            {/* Solar Grid Gridlines */}
            {[-6, -2, 2, 6].map((gx, gIdx) => (
              <mesh key={`sgrid-x-${gIdx}`} position={[gx, 0.16, 0]} material={materials.concreteCurb}>
                <boxGeometry args={[0.08, 0.02, 9.8]} />
              </mesh>
            ))}
            {[-3, 0, 3].map((gz, gIdx) => (
              <mesh key={`sgrid-z-${gIdx}`} position={[0, 0.16, gz]} material={materials.concreteCurb}>
                <boxGeometry args={[15.8, 0.02, 0.08]} />
              </mesh>
            ))}
          </group>
        ))}

        {/* ROOFTOP METALLIC AC CHILLER UNITS & VENTS */}
        {[-34, -2, 24, 32].map((rx, idx) => (
          <group key={`roof-hvac-${idx}`} position={[rx, 17.0, 24]}>
            {/* Chiller Body */}
            <mesh position={[0, 1.0, 0]} material={materials.darkSteel} castShadow>
              <boxGeometry args={[4.4, 2.0, 3.4]} />
            </mesh>
            {/* Dual Circular Condenser Fans */}
            <mesh position={[-1.1, 2.1, 0]} material={materials.warehouseRoof}>
              <cylinderGeometry args={[0.7, 0.7, 0.35, 12]} />
            </mesh>
            <mesh position={[1.1, 2.1, 0]} material={materials.warehouseRoof}>
              <cylinderGeometry args={[0.7, 0.7, 0.35, 12]} />
            </mesh>
          </group>
        ))}

        {/* ROOFTOP TRANSLUCENT SKYLIGHTS */}
        {[-26, -8, 8, 24].map((skyX, idx) => (
          <mesh key={`skylight-${idx}`} position={[skyX, 16.9, 7.5]} material={materials.officeGlass}>
            <boxGeometry args={[6.5, 0.35, 5.2]} />
          </mesh>
        ))}

        {/* WALL CLIMBING IVY & GREEN VINES (Natural Texture on Facade) */}
        {[
          { x: -37.5, y: 2.2, s: 1.8 },
          { x: -14.2, y: 1.8, s: 1.5 },
          { x: 9.8, y: 2.5, s: 2.0 },
          { x: 33.5, y: 2.0, s: 1.7 },
        ].map((ivy, idx) => (
          <mesh
            key={`ivy-${idx}`}
            position={[ivy.x, ivy.y, 1.02]}
            scale={[ivy.s, ivy.s * 1.4, 0.2]}
            material={materials.ivyGreen}
          >
            <dodecahedronGeometry args={[1.0, 1]} />
          </mesh>
        ))}

        {/* ==============================================================
            B. CORPORATE OFFICE & DISPATCH ANNEX (Left Side of Building)
           ============================================================== */}
        <group position={[38, 0, 4]}>
          {/* Annex Building Body */}
          <mesh position={[0, 6.5, 0]} material={materials.warehouseWhite} castShadow>
            <boxGeometry args={[16, 13, 14]} />
          </mesh>
          <mesh position={[0, 13.15, 0]} material={materials.darkSteel}>
            <boxGeometry args={[16.2, 0.35, 14.2]} />
          </mesh>

          {/* 2-Tier Architectural Ribbon Glass Windows */}
          <mesh position={[0, 4.0, -7.05]} material={materials.officeGlass}>
            <planeGeometry args={[13, 2.8]} />
          </mesh>
          <mesh position={[0, 9.0, -7.05]} material={materials.officeGlass}>
            <planeGeometry args={[13, 2.8]} />
          </mesh>

          {/* Vertical Window Mullions */}
          {[-4.5, -1.5, 1.5, 4.5].map((mx, idx) => (
            <group key={`mullion-${idx}`}>
              <mesh position={[mx, 4.0, -7.03]} material={materials.darkSteel}>
                <boxGeometry args={[0.15, 2.9, 0.1]} />
              </mesh>
              <mesh position={[mx, 9.0, -7.03]} material={materials.darkSteel}>
                <boxGeometry args={[0.15, 2.9, 0.1]} />
              </mesh>
            </group>
          ))}

          {/* Ground Staff Entrance Canopy */}
          <mesh position={[0, 3.2, -8.2]} material={materials.darkSteel}>
            <boxGeometry args={[5.5, 0.25, 2.4]} />
          </mesh>
          {/* Glass Entrance Double Doors */}
          <mesh position={[0, 1.4, -7.05]} material={materials.officeGlass}>
            <planeGeometry args={[2.8, 2.6]} />
          </mesh>

          {/* Concrete Sidewalk Porch Slab in Front of Office Entrance */}
          <mesh position={[0, 0.08, -8.6]} material={materials.concreteCurb} receiveShadow>
            <boxGeometry args={[14.0, 0.16, 4.0]} />
          </mesh>

          {/* Ornamental Potted Plants Resting Neatly on Sidewalk Flanking Door */}
          {[-4.5, -2.2, 2.2, 4.5].map((px, pIdx) => (
            <group key={`off-pot-${pIdx}`} position={[px, 0.16, -8.6]}>
              <mesh position={[0, 0.30, 0]} material={materials.terracottaPot}>
                <cylinderGeometry args={[0.32, 0.22, 0.60, 12]} />
              </mesh>
              <mesh position={[0, 0.78, 0]} material={materials.treeFoliageSun}>
                <sphereGeometry args={[0.48, 12, 10]} />
              </mesh>
              <mesh position={[0.15, 1.08, 0.1]} material={pIdx % 2 === 0 ? materials.flowerPurple : materials.flowerRed}>
                <sphereGeometry args={[0.16, 8, 8]} />
              </mesh>
              <mesh position={[-0.15, 1.05, -0.08]} material={materials.flowerYellow}>
                <sphereGeometry args={[0.14, 8, 8]} />
              </mesh>
            </group>
          ))}
        </group>

        {/* ==============================================================
            C. 6 LOADING BAYS (HAZARD STRIPING, NUMBERS, DOCK DOORS, CANOPY)
           ============================================================== */}
        {[-32, -20, -8, 4, 16, 28].map((bayX, idx) => (
          <group key={`dock-bay-${idx}`} position={[bayX, 0, 1.0]}>
            
            {/* Recessed Bay Door with Slatted Steel Texture */}
            <mesh position={[0, 2.6, 0]} material={materials.dockDoor}>
              <boxGeometry args={[4.8, 5.2, 0.2]} />
            </mesh>

            {/* Safety Yellow Dock Seal Frame with Heavy Rubber Corner Bumpers */}
            <mesh position={[0, 2.6, 0.12]} material={materials.dockYellowFrame}>
              <boxGeometry args={[5.2, 5.6, 0.12]} />
            </mesh>
            <mesh position={[-2.3, 0.6, 0.22]} material={materials.darkRubber}>
              <boxGeometry args={[0.4, 1.2, 0.3]} />
            </mesh>
            <mesh position={[2.3, 0.6, 0.22]} material={materials.darkRubber}>
              <boxGeometry args={[0.4, 1.2, 0.3]} />
            </mesh>

            {/* DOCK SILL WITH SAFETY YELLOW-AND-BLACK HAZARD STRIPING */}
            <mesh position={[0, 0.15, -0.6]} material={materials.hazardMat}>
              <boxGeometry args={[4.8, 0.12, 1.6]} />
            </mesh>

            {/* Illuminated Dock Number Placard (01 to 06) */}
            <mesh position={[0, 5.9, -0.06]} rotation={[0, Math.PI, 0]}>
              <planeGeometry args={[2.5, 1.25]} />
              <meshBasicMaterial map={bayTextures[idx]} side={THREE.DoubleSide} />
            </mesh>

            {/* "LOADING DOCK" Signboard Placards above Central Bays 03 and 04 */}
            {(idx === 2 || idx === 3) && (
              <mesh position={[0, 7.3, -0.06]} rotation={[0, Math.PI, 0]}>
                <planeGeometry args={[4.2, 1.0]} />
                <meshBasicMaterial map={loadingDockSignTexture} side={THREE.DoubleSide} />
              </mesh>
            )}

            {/* Industrial Gooseneck Overhead Downlight Fixture */}
            <group position={[0, 6.7, -0.05]} rotation={[0, Math.PI, 0]}>
              <mesh position={[0, 0, -0.2]} material={materials.darkSteel}>
                <boxGeometry args={[0.1, 0.1, 0.5]} />
              </mesh>
              <mesh position={[0, -0.15, 0.2]} material={materials.darkSteel}>
                <cylinderGeometry args={[0.25, 0.45, 0.3, 10]} />
              </mesh>
              <mesh position={[0, -0.3, 0.2]} material={materials.lampWarm}>
                <sphereGeometry args={[0.12, 8, 8]} />
              </mesh>
            </group>

            {/* Pair of Safety Yellow & Black Traffic Bollards Guarding Bay Corners */}
            {[-2.9, 2.9].map((bx, bIdx) => (
              <group key={`bollard-${bIdx}`} position={[bx, 0, -0.4]}>
                <mesh position={[0, 0.6, 0]} material={materials.bollardYellow}>
                  <cylinderGeometry args={[0.14, 0.14, 1.2, 10]} />
                </mesh>
                <mesh position={[0, 0.9, 0]} material={materials.darkSteel}>
                  <cylinderGeometry args={[0.145, 0.145, 0.2, 10]} />
                </mesh>
              </group>
            ))}

            {/* Heavy-Duty Yellow Wheel Guide Pipes on Concrete Apron */}
            {[-1.6, 1.6].map((gx, gIdx) => (
              <group key={`guide-${gIdx}`} position={[gx, 0.08, -8]}>
                <mesh rotation={[Math.PI / 2, 0, 0]} material={materials.wheelGuideYellow}>
                  <cylinderGeometry args={[0.10, 0.10, 14, 10]} />
                </mesh>
                <mesh position={[gx > 0 ? 0.35 : -0.35, 0, -7.2]} rotation={[Math.PI / 2, 0, gx > 0 ? 0.4 : -0.4]} material={materials.wheelGuideYellow}>
                  <cylinderGeometry args={[0.10, 0.10, 2.0, 10]} />
                </mesh>
              </group>
            ))}

            {/* ORNAMENTAL POTTED PLANTS NEATLY ON CONCRETE SILL (DOORS 01 THROUGH 05) */}
            {idx < 5 && [-3.4, 3.4].map((potX, pIdx) => (
              <group key={`dock-pot-${pIdx}`} position={[potX, 0, -0.8]}>
                {/* Terracotta Plant Pot */}
                <mesh position={[0, 0.32, 0]} material={materials.terracottaPot}>
                  <cylinderGeometry args={[0.34, 0.24, 0.65, 12]} />
                </mesh>
                {/* Lush Fern / Leafy Bush Head */}
                <mesh position={[0, 0.85, 0]} material={materials.treeFoliageSun} castShadow>
                  <sphereGeometry args={[0.50, 12, 10]} />
                </mesh>
                {/* Vibrant Ornamental Flower Accents */}
                <mesh position={[0.18, 1.20, 0.1]} material={pIdx === 0 ? materials.flowerRed : materials.flowerPurple}>
                  <sphereGeometry args={[0.18, 8, 8]} />
                </mesh>
                <mesh position={[-0.18, 1.15, -0.08]} material={materials.flowerWhite}>
                  <sphereGeometry args={[0.16, 8, 8]} />
                </mesh>
                <mesh position={[0.0, 1.30, 0.0]} material={materials.flowerYellow}>
                  <sphereGeometry args={[0.15, 8, 8]} />
                </mesh>
              </group>
            ))}

            {/* Ground Stenciled Bay Identifier on Apron (Faced Toward Camera) */}
            <mesh position={[0, 0.09, -21]} rotation={[-Math.PI / 2, 0, Math.PI]}>
              <planeGeometry args={[3.2, 1.6]} />
              <meshBasicMaterial map={pavementStencils[idx]} transparent opacity={0.9} side={THREE.DoubleSide} />
            </mesh>

            {/* PARKED COMMERCIAL SEMI-TRUCKS AT BAYS 01, 02, 05, 06 (Bays 03 & 04 Open for Traffic/Forklift) */}
            {(idx === 0 || idx === 1 || idx === 4 || idx === 5) && (
              <group position={[0, 0, 0]}>
                {/* White 53-ft Box Trailer Docked in Bay */}
                <mesh position={[0, 2.3, -6.0]} material={materials.truckWhiteTrailer} castShadow receiveShadow>
                  <boxGeometry args={[2.55, 3.2, 13.0]} />
                </mesh>
                {/* Trailer Blue Accent */}
                <mesh position={[0, 1.3, -6.0]} material={materials.warehouseTrimBlue}>
                  <boxGeometry args={[2.58, 0.2, 12.9]} />
                </mesh>
                {/* Landing Gear Support Legs */}
                <group position={[0, 0, -1.8]}>
                  <mesh position={[-1.1, 0.6, 0]} material={materials.darkSteel}>
                    <cylinderGeometry args={[0.08, 0.08, 1.2, 8]} />
                  </mesh>
                  <mesh position={[1.1, 0.6, 0]} material={materials.darkSteel}>
                    <cylinderGeometry args={[0.08, 0.08, 1.2, 8]} />
                  </mesh>
                </group>

                {/* Electric Blue Tractor Cab Facing Outward into -Z */}
                <group position={[0, 0, -13.5]}>
                  <mesh position={[0, 1.8, 0]} material={materials.truckBlueCab} castShadow>
                    <boxGeometry args={[2.5, 2.8, 3.4]} />
                  </mesh>
                  <mesh position={[0, 1.3, -1.8]} material={materials.truckBlueCab} castShadow>
                    <boxGeometry args={[2.4, 1.5, 1.6]} />
                  </mesh>
                  <mesh position={[0, 1.2, -2.65]} material={materials.chromeMetal}>
                    <boxGeometry args={[2.0, 1.1, 0.1]} />
                  </mesh>
                  <mesh position={[0, 0.45, -2.62]} material={materials.chromeMetal}>
                    <boxGeometry args={[2.5, 0.45, 0.2]} />
                  </mesh>
                  <mesh position={[0, 2.5, -1.6]} rotation={[0.22, 0, 0]} material={materials.darkSteel}>
                    <boxGeometry args={[2.3, 0.95, 0.05]} />
                  </mesh>
                  <mesh position={[-1.35, 2.1, -1.1]} material={materials.chromeMetal}>
                    <boxGeometry args={[0.1, 0.8, 0.35]} />
                  </mesh>
                  <mesh position={[1.35, 2.1, -1.1]} material={materials.chromeMetal}>
                    <boxGeometry args={[0.1, 0.8, 0.35]} />
                  </mesh>
                </group>

                {/* Dual Tandem Wheels */}
                {[-1.15, 1.15].map((wx, wIdx) => (
                  <group key={`wh-${wIdx}`}>
                    <mesh position={[wx, 0.5, -2.0]} rotation={[0, 0, Math.PI / 2]} material={materials.darkRubber}>
                      <cylinderGeometry args={[0.5, 0.5, 0.4, 12]} />
                    </mesh>
                    <mesh position={[wx, 0.5, -3.2]} rotation={[0, 0, Math.PI / 2]} material={materials.darkRubber}>
                      <cylinderGeometry args={[0.5, 0.5, 0.4, 12]} />
                    </mesh>
                  </group>
                ))}
              </group>
            )}
          </group>
        ))}

        {/* ==============================================================
            D. OPERATIONAL CLUTTER: FORKLIFTS, CARGO PALLETS & CRATES
           ============================================================== */}
        {/* MINIATURE INDUSTRIAL FORKLIFTS (Orange with Mast & Cage) */}
        {[
          { x: 3.5, z: -5.5, rot: 0.35 },   // In front of open Bay 04
          { x: 22.0, z: -10.0, rot: -0.6 },  // Staged near Bay 06
        ].map((fk, idx) => (
          <group key={`forklift-${idx}`} position={[fk.x, 0, fk.z]} rotation={[0, fk.rot, 0]} scale={[0.85, 0.85, 0.85]}>
            {/* Orange Chassis Body */}
            <mesh position={[0, 0.6, 0]} material={materials.forkliftOrange} castShadow>
              <boxGeometry args={[1.5, 0.8, 2.2]} />
            </mesh>
            {/* Dark Counterweight */}
            <mesh position={[0, 0.7, 1.0]} material={materials.darkSteel}>
              <boxGeometry args={[1.4, 0.7, 0.6]} />
            </mesh>
            {/* Overhead ROPS Safety Cage */}
            <group position={[0, 1.6, 0]}>
              <mesh position={[-0.65, 0, -0.8]} material={materials.darkSteel}>
                <cylinderGeometry args={[0.04, 0.04, 1.4, 6]} />
              </mesh>
              <mesh position={[0.65, 0, -0.8]} material={materials.darkSteel}>
                <cylinderGeometry args={[0.04, 0.04, 1.4, 6]} />
              </mesh>
              <mesh position={[-0.65, 0, 0.8]} material={materials.darkSteel}>
                <cylinderGeometry args={[0.04, 0.04, 1.4, 6]} />
              </mesh>
              <mesh position={[0.65, 0, 0.8]} material={materials.darkSteel}>
                <cylinderGeometry args={[0.04, 0.04, 1.4, 6]} />
              </mesh>
              {/* Roof Guard */}
              <mesh position={[0, 0.7, 0]} material={materials.darkSteel}>
                <boxGeometry args={[1.4, 0.08, 1.8]} />
              </mesh>
            </group>
            {/* Vertical Lifting Mast & Forks */}
            <mesh position={[0, 1.2, -1.2]} material={materials.darkSteel}>
              <boxGeometry args={[0.8, 2.2, 0.15]} />
            </mesh>
            <mesh position={[-0.25, 0.15, -1.8]} material={materials.chromeMetal}>
              <boxGeometry args={[0.15, 0.06, 1.1]} />
            </mesh>
            <mesh position={[0.25, 0.15, -1.8]} material={materials.chromeMetal}>
              <boxGeometry args={[0.15, 0.06, 1.1]} />
            </mesh>
            {/* Rubber Wheels */}
            {[-0.8, 0.8].map((wx, wIdx) => (
              <mesh key={`fkw-${wIdx}`} position={[wx, 0.35, -0.7]} rotation={[0, 0, Math.PI / 2]} material={materials.darkRubber}>
                <cylinderGeometry args={[0.35, 0.35, 0.25, 10]} />
              </mesh>
            ))}
            {[-0.7, 0.7].map((wx, wIdx) => (
              <mesh key={`fkr-${wIdx}`} position={[wx, 0.3, 0.8]} rotation={[0, 0, Math.PI / 2]} material={materials.darkRubber}>
                <cylinderGeometry args={[0.3, 0.3, 0.22, 10]} />
              </mesh>
            ))}
          </group>
        ))}

        {/* STACKS OF WOODEN CARGO PALLETS & BOX CRATES */}
        {[
          { x: 1.0, z: -5.0, rY: 0.2 },
          { x: 6.0, z: -6.5, rY: -0.1 },
          { x: 26.0, z: -5.5, rY: 0.15 },
          { x: 28.0, z: -16.0, rY: -0.3 }, // Staged next to Median Flowerbed
          { x: -38.0, z: 2.0, rY: 0 },
          { x: -38.0, z: -2.0, rY: 0.1 },
        ].map((pPos, pIdx) => (
          <group key={`pallet-group-${pIdx}`} position={[pPos.x, 0, pPos.z]} rotation={[0, pPos.rY, 0]}>
            {/* Wooden Pallet Base */}
            <mesh position={[0, 0.1, 0]} material={materials.palletWood} castShadow>
              <boxGeometry args={[1.8, 0.18, 1.4]} />
            </mesh>
            <mesh position={[0, 0.28, 0]} material={materials.palletWood} castShadow>
              <boxGeometry args={[1.8, 0.18, 1.4]} />
            </mesh>
            {/* Cardboard Boxes or Shrink-Wrapped Freight */}
            {pIdx % 2 === 0 ? (
              <group position={[0, 0.85, 0]}>
                <mesh position={[-0.4, 0, -0.3]} material={materials.cargoBoxBrown} castShadow>
                  <boxGeometry args={[0.8, 0.9, 0.6]} />
                </mesh>
                <mesh position={[0.4, 0, -0.3]} material={materials.cargoBoxBrown} castShadow>
                  <boxGeometry args={[0.75, 0.85, 0.6]} />
                </mesh>
                <mesh position={[0, 0, 0.35]} material={materials.cargoBoxBrown} castShadow>
                  <boxGeometry args={[1.5, 0.8, 0.65]} />
                </mesh>
              </group>
            ) : (
              <mesh position={[0, 0.9, 0]} material={materials.cargoWrapWhite} castShadow>
                <boxGeometry args={[1.65, 1.2, 1.25]} />
              </mesh>
            )}
          </group>
        ))}

        {/* ==============================================================
            E. DARK ASPHALT STAGING APRON & DETAILED GROUND MARKINGS
           ============================================================== */}
        {/* Dark Charcoal Asphalt Yard Staging Surface (Matching Image_0) */}
        <mesh position={[0, 0.06, -22]} rotation={[-Math.PI / 2, 0, 0]} material={materials.asphalt} receiveShadow>
          <planeGeometry args={[106, 46]} />
        </mesh>

        {/* Diagonal White Parking Stalls on Left Apron (Staff / Visitor Lot) */}
        {[-9, -12.5, -16, -19.5, -23, -26.5].map((stallZ, idx) => (
          <mesh key={`p-stall-${idx}`} position={[41, 0.08, stallZ]} rotation={[-Math.PI / 2, 0, 0.65]}>
            <planeGeometry args={[0.24, 7.2]} />
            <primitive object={materials.whiteMarkings} />
          </mesh>
        ))}

        {/* Painted Yellow Staging Dock Stalls */}
        {[-38, -26, -14, -2, 10, 22, 34].map((lineX, idx) => (
          <mesh key={`apron-line-${idx}`} position={[lineX, 0.08, -14]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[0.24, 24]} />
            <primitive object={materials.yellowMarkings} />
          </mesh>
        ))}

        {/* Subtle Tire Skid Mark Turning Arcs (Dynamic Lived-In Yard Feel) */}
        {[
          { x: 3, z: -14, rot: 0.35, r: 3.4 },
          { x: 7, z: -20, rot: -0.45, r: 4.2 },
          { x: 11, z: -27, rot: -0.25, r: 4.8 },
          { x: -3, z: -16, rot: 0.25, r: 3.2 },
        ].map((skid, idx) => (
          <mesh key={`skid-${idx}`} position={[skid.x, 0.075, skid.z]} rotation={[-Math.PI / 2, 0, skid.rot]}>
            <ringGeometry args={[skid.r, skid.r + 0.35, 24, 1, 0, Math.PI * 0.7]} />
            <primitive object={materials.skidMarkMat} />
          </mesh>
        ))}

        {/* White Striped Pedestrian Crosswalk connecting Docks to Office */}
        {[0, 1, 2, 3, 4, 5, 6].map((stepIdx) => (
          <mesh key={`walk-${stepIdx}`} position={[32, 0.08, -8 - stepIdx * 2.2]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[3.2, 1.1]} />
            <primitive object={materials.whiteMarkings} />
          </mesh>
        ))}

        {/* ==============================================================
            PERIMETER BOUNDARY WALL ENCLOSING LEFT OFFICE & PARKING LOT
            (Creating 100% Crisp Physical Separation from Outside Hill)
           ============================================================== */}
        <group name="left-perimeter-boundary-wall">
          {/* Main Left Wall (Running North-South along X = 49) */}
          <group position={[49, 0, -3]}>
            {/* Concrete Wall Body */}
            <mesh position={[0, 0.68, 0]} material={materials.concreteCurb} castShadow receiveShadow>
              <boxGeometry args={[0.5, 1.36, 50]} />
            </mesh>
            {/* Flat Architectural Coping Cap */}
            <mesh position={[0, 1.40, 0]} material={materials.warehouseWhite}>
              <boxGeometry args={[0.7, 0.12, 50.2]} />
            </mesh>
            {/* Structural Wall Pilasters / Piers every 12m */}
            {[-20, -8, 4, 16].map((pz, idx) => (
              <mesh key={`pier-${idx}`} position={[0, 0.75, pz]} material={materials.concreteCurb}>
                <boxGeometry args={[0.7, 1.5, 0.8]} />
              </mesh>
            ))}
          </group>

          {/* Rear Boundary Wall (Connecting behind Office to Warehouse at Z = 22) */}
          <group position={[46.5, 0, 22]}>
            <mesh position={[0, 0.68, 0]} material={materials.concreteCurb} castShadow>
              <boxGeometry args={[5.0, 1.36, 0.5]} />
            </mesh>
            <mesh position={[0, 1.40, 0]} material={materials.warehouseWhite}>
              <boxGeometry args={[5.2, 0.12, 0.7]} />
            </mesh>
          </group>

          {/* Front Corner Return Wall (Turning at Z = -28 toward Driveway) */}
          <group position={[45.5, 0, -28]}>
            <mesh position={[0, 0.68, 0]} material={materials.concreteCurb} castShadow receiveShadow>
              <boxGeometry args={[7.0, 1.36, 0.5]} />
            </mesh>
            <mesh position={[0, 1.40, 0]} material={materials.warehouseWhite}>
              <boxGeometry args={[7.2, 0.12, 0.7]} />
            </mesh>
          </group>

          {/* Heavy Corner Pier Post at [49, 0, -28] */}
          <mesh position={[49, 0.8, -28]} material={materials.concreteCurb}>
            <boxGeometry args={[0.9, 1.6, 0.9]} />
          </mesh>
          <mesh position={[49, 1.65, -28]} material={materials.warehouseWhite}>
            <boxGeometry args={[1.05, 0.14, 1.05]} />
          </mesh>

          {/* TALL INDUSTRIAL CORNER LIGHT MAST (With Triangular Struts & Angled Floodlight) */}
          <group position={[49, 0, -28]}>
            {/* Concrete Pedestal Base */}
            <mesh position={[0, 0.35, 0]} material={materials.concreteCurb}>
              <boxGeometry args={[1.2, 0.7, 1.2]} />
            </mesh>
            {/* Dark Steel Mast Pole */}
            <mesh position={[0, 7.0, 0]} material={materials.darkSteel}>
              <cylinderGeometry args={[0.18, 0.30, 13.5, 8]} />
            </mesh>
            {/* Triangular Stay Struts at Base */}
            {[0, Math.PI / 2, Math.PI, (Math.PI * 3) / 2].map((ang, sIdx) => (
              <group key={`strut-${sIdx}`} rotation={[0, ang, 0]}>
                <mesh position={[0.45, 1.5, 0]} rotation={[0, 0, -0.45]} material={materials.darkSteel}>
                  <cylinderGeometry args={[0.04, 0.04, 3.2, 6]} />
                </mesh>
              </group>
            ))}
            {/* Slanted Upper Outreach Arm pointing toward the yard */}
            <mesh position={[-1.2, 13.6, 1.0]} rotation={[-0.2, 0, 0.45]} material={materials.darkSteel}>
              <cylinderGeometry args={[0.1, 0.1, 3.2, 8]} />
            </mesh>
            {/* Dual Floodlight Fixture */}
            <mesh position={[-2.4, 14.6, 1.8]} rotation={[0.4, -0.3, 0]} material={materials.lampWarm}>
              <boxGeometry args={[0.85, 0.35, 0.55]} />
            </mesh>
          </group>

          {/* Low Manicured Hedges along Outside Base of Wall */}
          {[-24, -16, -8, 0, 8, 16].map((hz, hIdx) => (
            <mesh key={`out-hedge-${hIdx}`} position={[50.1, 0.4, hz]} material={hIdx % 2 === 0 ? materials.hedgeDark : materials.hedgeEmerald}>
              <boxGeometry args={[0.7, 0.8, 7.8]} />
            </mesh>
          ))}
          {[46, 43].map((hx, hIdx) => (
            <mesh key={`out-front-hedge-${hIdx}`} position={[hx, 0.4, -29.1]} material={materials.hedgeEmerald}>
              <boxGeometry args={[3.2, 0.8, 0.7]} />
            </mesh>
          ))}

          {/* Rounded Green Miniature Trees on Grassy Lawn Outside Boundary Wall */}
          {[
            { x: 57, z: 10, s: 1.45, mat: materials.treeFoliageSun },
            { x: 59, z: -10, s: 1.55, mat: materials.treeFoliageMid },
            { x: 55, z: -24, s: 1.40, mat: materials.treeFoliageSun },
          ].map((ot, idx) => (
            <group key={`out-tree-${idx}`} position={[ot.x, 0, ot.z]} scale={[ot.s, ot.s, ot.s]}>
              <mesh position={[0, 1.4, 0]} material={materials.treeTrunkBark}>
                <cylinderGeometry args={[0.2, 0.32, 2.8, 8]} />
              </mesh>
              <mesh position={[0, 3.7, 0]} material={ot.mat} castShadow>
                <sphereGeometry args={[1.85, 14, 12]} />
              </mesh>
              {/* Colorful Undergrowth Flower Accents at Tree Base */}
              <mesh position={[0.5, 0.3, 0.4]} material={materials.flowerPurple}>
                <sphereGeometry args={[0.24, 8, 8]} />
              </mesh>
              <mesh position={[-0.4, 0.3, -0.4]} material={materials.flowerYellow}>
                <sphereGeometry args={[0.22, 8, 8]} />
              </mesh>
            </group>
          ))}
        </group>

        {/* ==============================================================
            F. LUSH LANDSCAPED GARDEN BEDS WITH VIBRANT COLORFUL FLOWERS
               (Matching Image_0 Reference: Red, Purple, White, Yellow Blooms)
           ============================================================== */}
        
        {/* 1. MEDIAN CURBSIDE GARDEN BED (Between Parking Lot and Road Exit Lane) */}
        <group position={[28, 0, -26]} rotation={[0, -0.52, 0]} name="median-road-flowerbed">
          {/* Raised White Concrete Curb Island with Smooth Semicircular Rounded Ends */}
          <group>
            {/* Center curb block */}
            <mesh position={[0, 0.20, 0]} material={materials.concreteCurb} castShadow receiveShadow>
              <boxGeometry args={[8.0, 0.40, 4.4]} />
            </mesh>
            {/* Left rounded end cap */}
            <mesh position={[-4.0, 0.20, 0]} material={materials.concreteCurb} castShadow receiveShadow>
              <cylinderGeometry args={[2.2, 2.2, 0.40, 16]} />
            </mesh>
            {/* Right rounded end cap */}
            <mesh position={[4.0, 0.20, 0]} material={materials.concreteCurb} castShadow receiveShadow>
              <cylinderGeometry args={[2.2, 2.2, 0.40, 16]} />
            </mesh>
          </group>

          {/* Rich Dark Mulch Bed Surface (Inside Rounded Island) */}
          <group position={[0, 0.28, 0]}>
            <mesh rotation={[-Math.PI / 2, 0, 0]} material={materials.gardenMulch}>
              <planeGeometry args={[8.0, 3.8]} />
            </mesh>
            <mesh position={[-4.0, 0, 0]} rotation={[-Math.PI / 2, 0, 0]} material={materials.gardenMulch}>
              <circleGeometry args={[1.9, 16]} />
            </mesh>
            <mesh position={[4.0, 0, 0]} rotation={[-Math.PI / 2, 0, 0]} material={materials.gardenMulch}>
              <circleGeometry args={[1.9, 16]} />
            </mesh>
          </group>

          {/* Dense Foliage Shrubs with Large Colorful Flower Blooms inside Bed */}
          {[
            { x: -4.8, z: 0.0, r: 1.05, mat: materials.treeFoliageMid, fMat: materials.flowerRed },
            { x: -3.2, z: 0.7, r: 0.95, mat: materials.treeFoliageSun, fMat: materials.flowerPurple },
            { x: -1.6, z: -0.5, r: 1.15, mat: materials.treeFoliageMid, fMat: materials.flowerWhite },
            { x: 0.0, z: 0.6, r: 1.00, mat: materials.treeFoliageSun, fMat: materials.flowerYellow },
            { x: 1.6, z: -0.4, r: 1.20, mat: materials.treeFoliageMid, fMat: materials.flowerRed },
            { x: 3.2, z: 0.5, r: 0.95, mat: materials.treeFoliageSun, fMat: materials.flowerPurple },
            { x: 4.8, z: 0.0, r: 1.05, mat: materials.treeFoliageMid, fMat: materials.flowerWhite },
          ].map((shrub, idx) => (
            <group key={`med-shrub-${idx}`} position={[shrub.x, 0.40, shrub.z]}>
              {/* Green Bush Dome */}
              <mesh material={shrub.mat} castShadow>
                <sphereGeometry args={[shrub.r, 14, 10]} />
              </mesh>
              {/* Vibrant Large Flower Blossoms Clustered on Bush */}
              {[
                [-0.35, shrub.r * 0.75, 0.35, shrub.fMat],
                [0.35, shrub.r * 0.8, -0.25, shrub.fMat],
                [0.0, shrub.r * 0.95, 0.2, materials.flowerWhite],
                [-0.45, shrub.r * 0.65, -0.35, shrub.fMat],
                [0.45, shrub.r * 0.7, 0.3, materials.flowerYellow],
                [0.25, shrub.r * 0.88, 0.3, shrub.fMat],
                [-0.25, shrub.r * 0.85, -0.35, materials.flowerWhite],
              ].map(([fx, fy, fz, fMat], fIdx) => (
                <mesh key={`fl-${fIdx}`} position={[fx as number, fy as number, fz as number]} material={fMat as THREE.Material} castShadow>
                  <sphereGeometry args={[0.30, 10, 8]} />
                </mesh>
              ))}
            </group>
          ))}
        </group>

        {/* NEAT PALLET STACK & CARGO BOXES (At bottom-left corner of Median Flowerbed) */}
        <group position={[34, 0, -28]} rotation={[0, 0.25, 0]}>
          <mesh position={[0, 0.1, 0]} material={materials.palletWood} castShadow>
            <boxGeometry args={[1.8, 0.18, 1.4]} />
          </mesh>
          <mesh position={[0, 0.28, 0]} material={materials.palletWood} castShadow>
            <boxGeometry args={[1.8, 0.18, 1.4]} />
          </mesh>
          <mesh position={[-0.4, 0.85, -0.3]} material={materials.cargoBoxBrown} castShadow>
            <boxGeometry args={[0.8, 0.9, 0.6]} />
          </mesh>
          <mesh position={[0.4, 0.85, -0.3]} material={materials.cargoBoxBrown} castShadow>
            <boxGeometry args={[0.75, 0.85, 0.6]} />
          </mesh>
          <mesh position={[0, 0.85, 0.35]} material={materials.cargoBoxBrown} castShadow>
            <boxGeometry args={[1.5, 0.8, 0.65]} />
          </mesh>
        </group>

        {/* 2. FOREGROUND CURVED CURBSIDE GARDEN BED (Along Main Road Exit) */}
        <group position={[17, 0, -42]} rotation={[0, -0.36, 0]} name="foreground-curbside-flowerbed">
          {/* Raised White Concrete Curb Enclosure with Semicircular Rounded Ends */}
          <group>
            <mesh position={[0, 0.20, 0]} material={materials.concreteCurb} castShadow receiveShadow>
              <boxGeometry args={[9.5, 0.40, 4.2]} />
            </mesh>
            <mesh position={[-4.75, 0.20, 0]} material={materials.concreteCurb} castShadow receiveShadow>
              <cylinderGeometry args={[2.1, 2.1, 0.40, 16]} />
            </mesh>
            <mesh position={[4.75, 0.20, 0]} material={materials.concreteCurb} castShadow receiveShadow>
              <cylinderGeometry args={[2.1, 2.1, 0.40, 16]} />
            </mesh>
          </group>

          {/* Rich Dark Mulch Bed Surface */}
          <group position={[0, 0.28, 0]}>
            <mesh rotation={[-Math.PI / 2, 0, 0]} material={materials.gardenMulch}>
              <planeGeometry args={[9.5, 3.6]} />
            </mesh>
            <mesh position={[-4.75, 0, 0]} rotation={[-Math.PI / 2, 0, 0]} material={materials.gardenMulch}>
              <circleGeometry args={[1.8, 16]} />
            </mesh>
            <mesh position={[4.75, 0, 0]} rotation={[-Math.PI / 2, 0, 0]} material={materials.gardenMulch}>
              <circleGeometry args={[1.8, 16]} />
            </mesh>
          </group>

          {/* Lush Green Shrubs & Large Vibrant Flowers */}
          {[
            { x: -5.2, z: 0.1, r: 1.0, fMat: materials.flowerPurple },
            { x: -3.4, z: -0.3, r: 1.1, fMat: materials.flowerRed },
            { x: -1.6, z: 0.4, r: 0.95, fMat: materials.flowerYellow },
            { x: 0.2, z: -0.3, r: 1.15, fMat: materials.flowerWhite },
            { x: 2.0, z: 0.4, r: 1.0, fMat: materials.flowerRed },
            { x: 3.8, z: -0.2, r: 0.95, fMat: materials.flowerPurple },
            { x: 5.2, z: 0.1, r: 1.05, fMat: materials.flowerYellow },
          ].map((shrub, idx) => (
            <group key={`fg-shrub-${idx}`} position={[shrub.x, 0.40, shrub.z]}>
              <mesh material={materials.treeFoliageSun} castShadow>
                <sphereGeometry args={[shrub.r, 14, 10]} />
              </mesh>
              {/* Vibrant Flower Clusters */}
              {[
                [-0.3, shrub.r * 0.8, 0.25, shrub.fMat],
                [0.25, shrub.r * 0.85, -0.2, materials.flowerWhite],
                [0.0, shrub.r * 0.96, 0.1, shrub.fMat],
                [-0.4, shrub.r * 0.7, -0.3, materials.flowerYellow],
                [0.35, shrub.r * 0.75, 0.3, shrub.fMat],
              ].map(([fx, fy, fz, fMat], fIdx) => (
                <mesh key={`mfl-${fIdx}`} position={[fx as number, fy as number, fz as number]} material={fMat as THREE.Material} castShadow>
                  <sphereGeometry args={[0.32, 10, 8]} />
                </mesh>
              ))}
            </group>
          ))}
        </group>

        {/* 3. ROUNDED GREEN MINIATURE TREE BESIDE FOREGROUND FLOWERBED */}
        <group position={[20, 0, -50]} scale={[1.45, 1.45, 1.45]} name="foreground-garden-tree">
          <mesh position={[0, 1.4, 0]} material={materials.treeTrunkBark}>
            <cylinderGeometry args={[0.22, 0.35, 2.8, 8]} />
          </mesh>
          <mesh position={[0, 3.8, 0]} material={materials.treeFoliageSun} castShadow>
            <sphereGeometry args={[1.9, 14, 12]} />
          </mesh>
          {/* Flower patch around tree base */}
          {[materials.flowerRed, materials.flowerWhite, materials.flowerPurple, materials.flowerYellow].map((fMat, idx) => (
            <mesh key={`tb-fl-${idx}`} position={[(idx - 1.5) * 0.55, 0.25, 0.7]} material={fMat} castShadow>
              <sphereGeometry args={[0.28, 8, 8]} />
            </mesh>
          ))}
        </group>

        {/* 4. DENSE TREE GROVE ON RIGHT FOREGROUND (East Embankment framing scene) */}
        <group name="east-embankment-grove">
          {/* Grassy Rise / Berm */}
          <mesh position={[-44, 0.25, -28]} scale={[16, 1.4, 22]}>
            <sphereGeometry args={[1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
            <primitive object={materials.baseTerrain} />
          </mesh>

          {[
            { x: -38, z: -18, s: 1.55, mat: materials.treeFoliageSun },
            { x: -43, z: -22, s: 1.70, mat: materials.treeFoliageMid },
            { x: -46, z: -17, s: 1.60, mat: materials.treeFoliageSun },
            { x: -40, z: -30, s: 1.50, mat: materials.treeFoliageShade },
            { x: -46, z: -32, s: 1.65, mat: materials.treeFoliageMid },
          ].map((dt, idx) => (
            <group key={`east-tree-${idx}`} position={[dt.x, 0, dt.z]} scale={[dt.s, dt.s, dt.s]}>
              <mesh position={[0, 1.4, 0]} material={materials.treeTrunkBark}>
                <cylinderGeometry args={[0.2, 0.32, 2.8, 8]} />
              </mesh>
              <mesh position={[0, 3.7, 0]} material={dt.mat} castShadow>
                <sphereGeometry args={[1.85, 14, 12]} />
              </mesh>
              {/* Flower and bush undergrowth around base */}
              <mesh position={[0.6, 0.4, 0.4]} material={materials.treeFoliageSun}>
                <sphereGeometry args={[0.6, 10, 8]} />
              </mesh>
              <mesh position={[0.7, 0.9, 0.5]} material={idx % 2 === 0 ? materials.flowerPurple : materials.flowerRed} castShadow>
                <sphereGeometry args={[0.30, 8, 8]} />
              </mesh>
              <mesh position={[0.9, 0.85, 0.2]} material={materials.flowerWhite} castShadow>
                <sphereGeometry args={[0.26, 8, 8]} />
              </mesh>
            </group>
          ))}
        </group>

      </group>

      {/* ================================================================
          4. CONTINUOUS ASPHALT HIGHWAY CORRIDORS (PRESERVED FOR SCENES 2-7)
         ================================================================ */}
      <group name="road-network">
        {/* Main Commercial Highway */}
        <mesh geometry={mainRoad.roadGeom} material={materials.asphalt} receiveShadow />
        {mainRoad.curbGeom && <mesh geometry={mainRoad.curbGeom} material={materials.concreteCurb} />}
        {mainRoad.dashGeom && <mesh geometry={mainRoad.dashGeom} material={materials.whiteMarkings} />}

        {/* Secondary Bypass Diversion */}
        <mesh geometry={bypassRoad.roadGeom} material={materials.asphalt} receiveShadow />
        {bypassRoad.curbGeom && <mesh geometry={bypassRoad.curbGeom} material={materials.concreteCurb} />}
        {bypassRoad.dashGeom && <mesh geometry={bypassRoad.dashGeom} material={materials.whiteMarkings} />}

        {/* Western Intermodal Road */}
        <mesh geometry={westRoad.roadGeom} material={materials.asphalt} receiveShadow />
        {westRoad.curbGeom && <mesh geometry={westRoad.curbGeom} material={materials.concreteCurb} />}
        {westRoad.dashGeom && <mesh geometry={westRoad.dashGeom} material={materials.whiteMarkings} />}
      </group>

      {/* ================================================================
          5. INTERMODAL SHIPPING TERMINAL & CRANE (PRESERVED FOR SCENE 3-7)
         ================================================================ */}
      <group position={[38, 0, -68]} name="intermodal-port-terminal">
        {/* Concrete Terminal Apron */}
        <mesh position={[0, 0.06, 0]} rotation={[-Math.PI / 2, 0, 0]} material={materials.warehouseApron}>
          <planeGeometry args={[36, 48]} />
        </mesh>

        {/* White & Blue Ship-To-Shore Gantry Crane */}
        <group position={[8, 0, 0]}>
          {/* 4 Vertical Steel Legs */}
          {[-4, 4].map((lx, lIdx) =>
            [-6, 6].map((lz, zIdx) => (
              <mesh key={`crane-leg-${lIdx}-${zIdx}`} position={[lx, 8, lz]} material={materials.craneWhite} castShadow>
                <boxGeometry args={[0.8, 16, 0.8]} />
              </mesh>
            ))
          )}
          {/* Upper Bridge & Trolley Beam */}
          <mesh position={[0, 16.5, 0]} material={materials.craneBlue} castShadow>
            <boxGeometry args={[26, 2.0, 14]} />
          </mesh>
          {/* Spreader Hoist */}
          <mesh position={[-2, 10, 0]} material={materials.chromeMetal}>
            <boxGeometry args={[2.5, 0.6, 6.0]} />
          </mesh>
        </group>

        {/* Colorful Stacks of Shipping Containers */}
        {/* Blue Stack */}
        <mesh position={[-4, 1.4, 8]} material={materials.containerBlue} castShadow>
          <boxGeometry args={[2.5, 2.8, 6.0]} />
        </mesh>
        <mesh position={[-4, 4.2, 8]} material={materials.containerBlue} castShadow>
          <boxGeometry args={[2.5, 2.8, 6.0]} />
        </mesh>
        {/* Red Stack */}
        <mesh position={[-4, 1.4, -8]} material={materials.containerRed} castShadow>
          <boxGeometry args={[2.5, 2.8, 6.0]} />
        </mesh>
        <mesh position={[-4, 4.2, -8]} material={materials.containerWhite} castShadow>
          <boxGeometry args={[2.5, 2.8, 6.0]} />
        </mesh>
        {/* Green Stack */}
        <mesh position={[-7, 1.4, 0]} material={materials.containerGreen} castShadow>
          <boxGeometry args={[2.5, 2.8, 6.0]} />
        </mesh>
      </group>

      {/* ================================================================
          6. MILE 14 INCIDENT HAZARD ZONE (PRESERVED FOR SCENE 3-7)
         ================================================================ */}
      <group position={[18, 0, -62]} name="mile-14-incident">
        {/* Stationary Highway Maintenance Truck */}
        <group position={[2.2, 0, 0]}>
          <mesh position={[0, 1.5, 0]} material={materials.serviceOrange} castShadow>
            <boxGeometry args={[2.4, 2.4, 5.5]} />
          </mesh>
          <mesh position={[0, 2.8, 0]} material={materials.dockYellowFrame}>
            <boxGeometry args={[0.6, 0.3, 0.6]} />
          </mesh>
          {/* Flashing Amber Hazard Strobe Light */}
          <pointLight position={[0, 3.2, 0]} color="#F59E0B" intensity={5.0} distance={15} />
        </group>

        {/* Traffic Safety Cones Across the Right Lane */}
        {[0, 1, 2, 3, 4].map((idx) => (
          <group key={`cone-${idx}`} position={[-1.8 + idx * 0.9, 0, 6.0 - idx * 1.5]}>
            <mesh position={[0, 0.45, 0]} material={materials.serviceOrange}>
              <coneGeometry args={[0.22, 0.9, 10]} />
            </mesh>
            <mesh position={[0, 0.45, 0]} material={materials.whiteMarkings}>
              <cylinderGeometry args={[0.16, 0.18, 0.25, 10]} />
            </mesh>
          </group>
        ))}
      </group>

      {/* ================================================================
          7. FLUFFY MINIATURE DECIDUOUS TREES & ROADSIDE ROCKS (SCENES 2-7)
         ================================================================ */}
      <group name="foliage-system">
        {trees.map((t, idx) => {
          const mat =
            t.mat === 'treeGreen1'
              ? materials.treeGreen1
              : t.mat === 'treeGreen2'
              ? materials.treeGreen2
              : materials.treeGreen3;

          return (
            <group key={`tree-${idx}`} position={[t.x, 0, t.z]} scale={[t.scale, t.scale, t.scale]}>
              {/* Wooden Trunk */}
              <mesh position={[0, 1.4, 0]} material={materials.treeTrunk}>
                <cylinderGeometry args={[0.18, 0.3, 2.8, 8]} />
              </mesh>
              {/* Fluffy Multi-Lobed Canopy */}
              <mesh position={[0, 3.6, 0]} material={mat} castShadow>
                <dodecahedronGeometry args={[1.8, 1]} />
              </mesh>
              <mesh position={[0.6, 4.2, 0.4]} material={mat} castShadow>
                <dodecahedronGeometry args={[1.3, 1]} />
              </mesh>
              <mesh position={[-0.5, 4.0, -0.4]} material={mat} castShadow>
                <dodecahedronGeometry args={[1.4, 1]} />
              </mesh>
            </group>
          );
        })}

        {/* Natural Granite Boulders along the Hill Slopes (Scenes 3-7) */}
        {[
          { x: 32, z: 18, s: 1.2 },
          { x: 44, z: -45, s: 1.5 },
          { x: 46, z: -48, s: 1.1 },
        ].map((r, idx) => (
          <mesh key={`rock-${idx}`} position={[r.x, 0.6, r.z]} scale={[r.s, r.s * 0.7, r.s]} material={materials.graniteRock} castShadow>
            <dodecahedronGeometry args={[1.2, 0]} />
          </mesh>
        ))}
      </group>
    </group>
  );
};
