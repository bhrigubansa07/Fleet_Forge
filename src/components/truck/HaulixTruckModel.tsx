import React, { useRef, useMemo, useEffect } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { useTruckGLB } from './useTruckGLB';

interface HaulixTruckModelProps {
  id: string; // 'FF-104' | 'FF-219' | 'FF-302'
  curve: THREE.Curve<THREE.Vector3>;
  progress: number; // 0.0 to 1.0 along its curve
  isBraking?: boolean;
  cabColor?: string; // Royal blue '#1E40AF' or '#2563EB'
  trailerColor?: string; // Crisp white '#F8FAFC'
}

export const HaulixTruckModel: React.FC<HaulixTruckModelProps> = ({
  id,
  curve,
  progress,
  isBraking = false,
  cabColor = '#2563EB',
  trailerColor = '#F8FAFC',
}) => {
  const { tractorGltf, trailerGltf } = useTruckGLB();

  const tractorGroupRef = useRef<THREE.Group | null>(null);
  const trailerGroupRef = useRef<THREE.Group | null>(null);

  const steerFLRef = useRef<THREE.Object3D | null>(null);
  const steerFRRef = useRef<THREE.Object3D | null>(null);
  const spinningWheelsRef = useRef<THREE.Object3D[]>([]);

  const spotLLightRef = useRef<THREE.SpotLight | null>(null);
  const spotRLightRef = useRef<THREE.SpotLight | null>(null);
  const spotLTargetRef = useRef<THREE.Object3D | null>(null);
  const spotRTargetRef = useRef<THREE.Object3D | null>(null);

  useEffect(() => {
    if (spotLLightRef.current && spotLTargetRef.current) {
      spotLLightRef.current.target = spotLTargetRef.current;
    }
    if (spotRLightRef.current && spotRTargetRef.current) {
      spotRLightRef.current.target = spotRTargetRef.current;
    }
  }, []);

  const smoothProgressRef = useRef<number>(progress);
  const wheelAngleRef = useRef<number>(0);
  const currentSteerAngleRef = useRef<number>(0);
  const currentTractorYawRef = useRef<number | null>(null);
  const currentTrailerYawRef = useRef<number | null>(null);
  const prevPosRef = useRef<THREE.Vector3 | null>(null);

  // Dynamic 3D Vehicle Callout Badge Texture
  const badgeTexture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.90)';
      if (ctx.roundRect) {
        ctx.beginPath();
        ctx.roundRect(0, 0, 256, 64, 16);
        ctx.fill();
        ctx.strokeStyle = '#2563EB';
        ctx.lineWidth = 3;
        ctx.stroke();
      } else {
        ctx.fillRect(0, 0, 256, 64);
      }

      // Live status dot
      ctx.fillStyle = '#10B981';
      ctx.beginPath();
      ctx.arc(32, 32, 8, 0, Math.PI * 2);
      ctx.fill();

      // Vehicle ID
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 26px monospace';
      ctx.fillText(id, 56, 41);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.needsUpdate = true;
    return texture;
  }, [id]);

  // Premium Commercial PBR Materials
  const materials = useMemo(() => {
    return {
      cab: new THREE.MeshStandardMaterial({
        color: cabColor,
        vertexColors: true,
        metalness: 0.35,
        roughness: 0.22,
      }),
      trailer: new THREE.MeshStandardMaterial({
        color: trailerColor,
        metalness: 0.12,
        roughness: 0.35,
      }),
      chrome: new THREE.MeshStandardMaterial({
        color: '#FFFFFF',
        metalness: 0.95,
        roughness: 0.10,
      }),
      wheel: new THREE.MeshStandardMaterial({
        vertexColors: true,
        metalness: 0.35,
        roughness: 0.55,
      }),
      taillightNormal: new THREE.MeshStandardMaterial({
        color: '#991B1B',
        emissive: '#EF4444',
        emissiveIntensity: 2.0,
      }),
      taillightBraking: new THREE.MeshStandardMaterial({
        color: '#B91C1C',
        emissive: '#FF1E1E',
        emissiveIntensity: 6.0,
      }),
      amberMarker: new THREE.MeshStandardMaterial({
        color: '#D97706',
        emissive: '#F59E0B',
        emissiveIntensity: 3.0,
      }),
      headlightBulb: new THREE.MeshBasicMaterial({
        color: '#FEF08A',
      }),
      fleetBlueStripe: new THREE.MeshStandardMaterial({
        color: '#1749ED',
        metalness: 0.3,
        roughness: 0.3,
      }),
    };
  }, [cabColor, trailerColor]);

  // Clone GLB models safely & assign materials
  const { tractorClone, trailerClone } = useMemo(() => {
    if (!tractorGltf || !trailerGltf) {
      return { tractorClone: null, trailerClone: null };
    }

    const tClone = SkeletonUtils.clone(tractorGltf.scene) as THREE.Group;
    const trClone = SkeletonUtils.clone(trailerGltf.scene) as THREE.Group;

    const wheels: THREE.Object3D[] = [];

    // 1. Tractor Hierarchy Setup
    tClone.traverse((child) => {
      if (child.name === 'steer-fl') steerFLRef.current = child;
      if (child.name === 'steer-fr') steerFRRef.current = child;

      if (
        child.name.startsWith('wheel-fl') ||
        child.name.startsWith('wheel-fr') ||
        child.name.startsWith('wheel-ml') ||
        child.name.startsWith('wheel-mr') ||
        child.name.startsWith('wheel-rl') ||
        child.name.startsWith('wheel-rr')
      ) {
        wheels.push(child);
      }

      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;

        if (mesh.name.includes('wheel')) {
          mesh.material = materials.wheel;
        } else if (mesh.name.includes('body') || mesh.parent?.name.includes('body')) {
          mesh.material = materials.cab;
        } else {
          mesh.material = materials.cab;
        }
      }
    });

    // 2. Trailer Hierarchy Setup
    trClone.traverse((child) => {
      if (
        child.name.startsWith('wheel-1l') ||
        child.name.startsWith('wheel-1r') ||
        child.name.startsWith('wheel-2l') ||
        child.name.startsWith('wheel-2r')
      ) {
        wheels.push(child);
      }

      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;

        if (mesh.name.includes('wheel')) {
          mesh.material = materials.wheel;
        } else {
          mesh.material = materials.trailer;
        }
      }
    });

    spinningWheelsRef.current = wheels;
    return { tractorClone: tClone, trailerClone: trClone };
  }, [tractorGltf, trailerGltf, materials]);

  useFrame(() => {
    if (!tractorGroupRef.current || !trailerGroupRef.current) return;

    // Smoothly damp progress input for fluid scrolling
    smoothProgressRef.current = THREE.MathUtils.lerp(
      smoothProgressRef.current,
      progress,
      0.15
    );
    const p = Math.max(0.0001, Math.min(0.9999, smoothProgressRef.current));

    // 1. Tractor Position & Heading along spline
    const tractorPos = curve.getPointAt(p);

    // Robust tangent evaluation along curve avoiding zero length
    const delta = 0.006;
    const pAhead = Math.min(0.9999, p + delta);
    const pBehind = Math.max(0.0001, p - delta);
    const posAhead = curve.getPointAt(pAhead);
    const posBehind = curve.getPointAt(pBehind);
    const diff = posAhead.clone().sub(posBehind);

    let tangent = new THREE.Vector3(0, 0, 1);
    if (diff.lengthSq() > 0.00001) {
      tangent = diff.normalize();
    }

    tractorGroupRef.current.position.copy(tractorPos);

    const targetYaw = Math.atan2(tangent.x, tangent.z);
    const targetPitch = -Math.asin(Math.max(-0.4, Math.min(0.4, tangent.y)));

    if (currentTractorYawRef.current === null) {
      currentTractorYawRef.current = targetYaw;
    } else {
      let deltaYaw = targetYaw - currentTractorYawRef.current;
      while (deltaYaw > Math.PI) deltaYaw -= Math.PI * 2;
      while (deltaYaw < -Math.PI) deltaYaw += Math.PI * 2;
      currentTractorYawRef.current += deltaYaw * 0.20;
    }

    tractorGroupRef.current.rotation.set(targetPitch, currentTractorYawRef.current, 0, 'YXZ');

    // 2. Front Wheel Dynamic Steering into Curvature
    const futureP = Math.min(0.9999, p + 0.015);
    const futurePos = curve.getPointAt(futureP);
    const futureDiff = futurePos.clone().sub(posAhead);
    let futureTangent = tangent;
    if (futureDiff.lengthSq() > 0.00001) {
      futureTangent = futureDiff.normalize();
    }
    const futureYaw = Math.atan2(futureTangent.x, futureTangent.z);

    let steerDelta = futureYaw - currentTractorYawRef.current;
    while (steerDelta > Math.PI) steerDelta -= Math.PI * 2;
    while (steerDelta < -Math.PI) steerDelta += Math.PI * 2;

    const targetSteer = Math.max(-0.45, Math.min(0.45, steerDelta * 5.0));
    currentSteerAngleRef.current = THREE.MathUtils.lerp(
      currentSteerAngleRef.current,
      targetSteer,
      0.15
    );

    if (steerFLRef.current) steerFLRef.current.rotation.y = currentSteerAngleRef.current;
    if (steerFRRef.current) steerFRRef.current.rotation.y = currentSteerAngleRef.current;

    // 3. Mathematical Fifth-Wheel Kingpin Articulation
    // Fifth wheel is at local (0, 1.15, -1.94) in tractor cab
    const fifthWheelLocal = new THREE.Vector3(0, 1.15, -1.94);
    const fifthWheelWorldPos = tractorPos.clone().add(
      fifthWheelLocal.clone().applyEuler(tractorGroupRef.current.rotation)
    );

    // Trailer yaw follows tractor yaw with realistic lag
    if (currentTrailerYawRef.current === null) {
      currentTrailerYawRef.current = currentTractorYawRef.current;
    } else {
      let dTYaw = currentTractorYawRef.current - currentTrailerYawRef.current;
      while (dTYaw > Math.PI) dTYaw -= Math.PI * 2;
      while (dTYaw < -Math.PI) dTYaw += Math.PI * 2;
      // Clamp maximum jackknife angle
      dTYaw = Math.max(-0.65, Math.min(0.65, dTYaw));
      currentTrailerYawRef.current += dTYaw * 0.16;
    }

    // Trailer kingpin is at local (0, 1.15, 5.50)
    // Compute trailer origin so kingpin locks exactly onto fifth-wheel world position
    const trailerRot = new THREE.Euler(targetPitch, currentTrailerYawRef.current, 0, 'YXZ');
    const kingpinLocal = new THREE.Vector3(0, 1.15, 5.50);
    const trailerOrigin = fifthWheelWorldPos.clone().sub(
      kingpinLocal.clone().applyEuler(trailerRot)
    );

    trailerGroupRef.current.position.copy(trailerOrigin);
    trailerGroupRef.current.rotation.copy(trailerRot);

    // 4. Accumulate Wheel Spin Proportional to Actual Travel Distance
    if (prevPosRef.current) {
      const distTraveled = tractorPos.distanceTo(prevPosRef.current);
      wheelAngleRef.current += distTraveled * 1.8;
      spinningWheelsRef.current.forEach((wheel) => {
        wheel.rotation.x = wheelAngleRef.current;
      });
    }
    prevPosRef.current = tractorPos.clone();
  });

  return (
    <group name={`haulix-truck-${id}`}>
      {/* ================================================================
          1. TRACTOR CABIN (ELECTRIC BLUE COMMERCIAL SLEEPER CAB)
         ================================================================ */}
      <group ref={tractorGroupRef} name="tractor-cab">
        {tractorClone ? (
          <primitive object={tractorClone} />
        ) : (
          /* High-Fidelity Procedural Tractor Cab Fallback */
          <group name="procedural-tractor">
            {/* Main Sleeper Cab Body */}
            <mesh position={[0, 2.1, 0.4]} material={materials.cab} castShadow>
              <boxGeometry args={[2.5, 2.8, 3.4]} />
            </mesh>
            {/* Aerodynamic Roof Deflector */}
            <mesh position={[0, 3.8, 0.2]} material={materials.cab} castShadow>
              <boxGeometry args={[2.4, 0.6, 2.8]} />
            </mesh>
            {/* Front Engine Hood */}
            <mesh position={[0, 1.5, 2.3]} material={materials.cab} castShadow>
              <boxGeometry args={[2.4, 1.6, 1.8]} />
            </mesh>
            {/* Chrome Front Grille */}
            <mesh position={[0, 1.4, 3.25]} material={materials.chrome}>
              <boxGeometry args={[2.1, 1.2, 0.1]} />
            </mesh>
            {/* Front Bumper */}
            <mesh position={[0, 0.5, 3.22]} material={materials.chrome} castShadow>
              <boxGeometry args={[2.5, 0.5, 0.2]} />
            </mesh>
            {/* Tinted Windshield Glass */}
            <mesh position={[0, 2.6, 2.05]} rotation={[-0.25, 0, 0]} material={materials.cab}>
              <boxGeometry args={[2.3, 1.1, 0.05]} />
            </mesh>
          </group>
        )}

        {/* Headlight Beams */}
        <spotLight
          ref={spotLLightRef}
          position={[-0.85, 0.88, 3.15]}
          angle={0.45}
          penumbra={0.6}
          intensity={12.0}
          distance={50}
          color="#FEF08A"
        >
          <object3D ref={spotLTargetRef} position={[0, -0.8, 30]} />
        </spotLight>
        <spotLight
          ref={spotRLightRef}
          position={[0.85, 0.88, 3.15]}
          angle={0.45}
          penumbra={0.6}
          intensity={12.0}
          distance={50}
          color="#FEF08A"
        >
          <object3D ref={spotRTargetRef} position={[0, -0.8, 30]} />
        </spotLight>

        {/* Headlight Bulbs */}
        <mesh position={[-0.85, 0.88, 3.22]} material={materials.headlightBulb}>
          <sphereGeometry args={[0.09, 8, 8]} />
        </mesh>
        <mesh position={[0.85, 0.88, 3.22]} material={materials.headlightBulb}>
          <sphereGeometry args={[0.09, 8, 8]} />
        </mesh>

        {/* 3D Overhead Floating Vehicle ID Callout */}
        <mesh position={[0, 5.0, 0]}>
          <planeGeometry args={[3.2, 0.8]} />
          <meshBasicMaterial map={badgeTexture} transparent side={THREE.DoubleSide} />
        </mesh>
      </group>

      {/* ================================================================
          2. CARGO TRAILER (CRISP WHITE 53-FT BOX TRAILER)
         ================================================================ */}
      <group ref={trailerGroupRef} name="cargo-trailer">
        {trailerClone ? (
          <primitive object={trailerClone} />
        ) : (
          /* High-Fidelity Procedural Trailer Fallback */
          <group name="procedural-trailer">
            {/* Main 53-ft Box Body */}
            <mesh position={[0, 2.5, 0]} material={materials.trailer} castShadow receiveShadow>
              <boxGeometry args={[2.55, 3.2, 14.0]} />
            </mesh>
            {/* FleetForge Livery Accent Stripe */}
            <mesh position={[0, 1.4, 0]} material={materials.fleetBlueStripe}>
              <boxGeometry args={[2.58, 0.25, 13.9]} />
            </mesh>
          </group>
        )}

        {/* Tail Lights at Rear of Trailer (Z = -7.06) */}
        <mesh
          position={[-0.9, 0.85, -7.08]}
          material={isBraking ? materials.taillightBraking : materials.taillightNormal}
        >
          <boxGeometry args={[0.3, 0.15, 0.05]} />
        </mesh>
        <mesh
          position={[0.9, 0.85, -7.08]}
          material={isBraking ? materials.taillightBraking : materials.taillightNormal}
        >
          <boxGeometry args={[0.3, 0.15, 0.05]} />
        </mesh>

        {/* Full-Width Rear Brake Bar when Stopped */}
        {isBraking && (
          <pointLight
            position={[0, 0.9, -7.5]}
            color="#FF1E1E"
            intensity={4.5}
            distance={8}
          />
        )}
      </group>
    </group>
  );
};
