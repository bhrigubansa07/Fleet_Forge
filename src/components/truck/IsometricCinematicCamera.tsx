import React, { useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';

interface IsometricCinematicCameraProps {
  progress: number;
  activeSceneIndex: number;
}

// Hermite smoothstep for silky continuous transitions
function smoothstep(min: number, max: number, value: number): number {
  const x = Math.max(0, Math.min(1, (value - min) / (max - min)));
  return x * x * (3 - 2 * x);
}

export const IsometricCinematicCamera: React.FC<IsometricCinematicCameraProps> = ({
  progress,
}) => {
  const { camera } = useThree();
  const currentLookAtRef = useRef<THREE.Vector3>(new THREE.Vector3(10, 4, 72));
  const smoothPRef = useRef<number>(progress);

  useFrame(() => {
    // Smooth progress interpolation for fluid scrubbing
    smoothPRef.current = THREE.MathUtils.lerp(smoothPRef.current, progress, 0.12);
    const p = Math.max(0.0001, Math.min(0.9999, smoothPRef.current));

    // 7 Calibrated Keyframes (Matching Haulix Reference Images 1, 2, 3)
    // Scene 1 (0.00 - 0.14): Terminal Hub 01 Loading Docks & Apron Departure (Haulix Image 1)
    const pos0 = new THREE.Vector3(-26, 46, 22);
    const look0 = new THREE.Vector3(8, 4, 68);

    // Scene 2 (0.18 - 0.30): S-Curve Highway & Rolling Green Hills (Haulix Image 2)
    const pos1 = new THREE.Vector3(-46, 50, 24);
    const look1 = new THREE.Vector3(-10, 2, 8);

    // Scene 3 (0.35 - 0.48): Mile 14 Incident & Container Port Crane (Haulix Image 3)
    const pos2 = new THREE.Vector3(-14, 40, -28);
    const look2 = new THREE.Vector3(24, 3, -60);

    // Scene 4 (0.54 - 0.66): Junction 14 Tactical Overview & Bypass Reveal
    const pos3 = new THREE.Vector3(-6, 56, -20);
    const look3 = new THREE.Vector3(12, 2, -52);

    // Scene 5 (0.72 - 0.84): Autonomous Reroute onto Bypass
    const pos4 = new THREE.Vector3(12, 44, -46);
    const look4 = new THREE.Vector3(32, 2, -74);

    // Scene 6 (0.88 - 0.94): South Corridor Re-Merge
    const pos5 = new THREE.Vector3(-24, 48, -96);
    const look5 = new THREE.Vector3(2, 2, -126);

    // Scene 7 (0.96 - 1.00): Grand Panoramic World Reveal
    const pos6 = new THREE.Vector3(-45, 75, -30);
    const look6 = new THREE.Vector3(8, 2, -35);

    const targetCamPos = new THREE.Vector3();
    const targetLookAt = new THREE.Vector3();

    // Scene-by-Scene Staged Camera Framing with Smooth Transitions
    if (p <= 0.14) {
      targetCamPos.copy(pos0);
      targetLookAt.copy(look0);
    } else if (p < 0.20) {
      // Transition Scene 1 -> Scene 2
      const t = smoothstep(0.14, 0.20, p);
      targetCamPos.lerpVectors(pos0, pos1, t);
      targetLookAt.lerpVectors(look0, look1, t);
    } else if (p <= 0.30) {
      // Dwell on Scene 2 (S-Curves)
      targetCamPos.copy(pos1);
      targetLookAt.copy(look1);
    } else if (p < 0.36) {
      // Transition Scene 2 -> Scene 3
      const t = smoothstep(0.30, 0.36, p);
      targetCamPos.lerpVectors(pos1, pos2, t);
      targetLookAt.lerpVectors(look1, look2, t);
    } else if (p <= 0.48) {
      // Dwell on Scene 3 (Incident Halt & Port Crane)
      targetCamPos.copy(pos2);
      targetLookAt.copy(look2);
    } else if (p < 0.54) {
      // Transition Scene 3 -> Scene 4
      const t = smoothstep(0.48, 0.54, p);
      targetCamPos.lerpVectors(pos2, pos3, t);
      targetLookAt.lerpVectors(look2, look3, t);
    } else if (p <= 0.66) {
      // Dwell on Scene 4 (Junction 14 Overview)
      targetCamPos.copy(pos3);
      targetLookAt.copy(look3);
    } else if (p < 0.72) {
      // Transition Scene 4 -> Scene 5
      const t = smoothstep(0.66, 0.72, p);
      targetCamPos.lerpVectors(pos3, pos4, t);
      targetLookAt.lerpVectors(look3, look4, t);
    } else if (p <= 0.84) {
      // Dwell on Scene 5 (Bypass Transit)
      targetCamPos.copy(pos4);
      targetLookAt.copy(look4);
    } else if (p < 0.88) {
      // Transition Scene 5 -> Scene 6
      const t = smoothstep(0.84, 0.88, p);
      targetCamPos.lerpVectors(pos4, pos5, t);
      targetLookAt.lerpVectors(look4, look5, t);
    } else if (p <= 0.94) {
      // Dwell on Scene 6 (South Merge)
      targetCamPos.copy(pos5);
      targetLookAt.copy(look5);
    } else if (p < 0.97) {
      // Transition Scene 6 -> Scene 7
      const t = smoothstep(0.94, 0.97, p);
      targetCamPos.lerpVectors(pos5, pos6, t);
      targetLookAt.lerpVectors(look5, look6, t);
    } else {
      // Dwell on Scene 7 (Grand Reveal)
      targetCamPos.copy(pos6);
      targetLookAt.copy(look6);
    }

    camera.position.lerp(targetCamPos, 0.10);
    currentLookAtRef.current.lerp(targetLookAt, 0.10);
    camera.lookAt(currentLookAtRef.current);
  });

  return null;
};
