import React from 'react';
import { Canvas } from '@react-three/fiber';
import * as THREE from 'three';
import { IsometricCinematicCamera } from './IsometricCinematicCamera';
import { RealisticLogisticsEnvironment } from './RealisticLogisticsEnvironment';
import { HaulixTruckModel } from './HaulixTruckModel';
import { v1Curve, v2Curve, v3Curve } from './haulixConstants';

interface HaulixSceneCanvasProps {
  progress: number;
  activeSceneIndex: number;
}

export const HaulixSceneCanvas: React.FC<HaulixSceneCanvasProps> = ({
  progress,
  activeSceneIndex,
}) => {
  // Vehicle 1 (FF-104) Progress:
  // Scene 1: departs terminal apron (0.0 to 0.22)
  // Scene 2: cruises smoothly through S-curve (0.22 to 0.55)
  // Scene 3: approaches Mile 14, decelerates, and halts safely 15m prior (holds at 0.80)
  const v1Progress = progress < 0.38 ? (progress / 0.38) * 0.80 : 0.80;

  // Vehicle 2 (FF-219) Progress:
  // Cruises behind FF-104 along highway, diverges onto bypass at Junction 14 (Scene 4-5),
  // merges back in Scene 6-7
  const v2Progress = Math.min(1.0, progress * 0.98);

  // Vehicle 3 (FF-302) Progress:
  // Regional intermodal truck cruising along western corridor
  const v3Progress = Math.min(1.0, progress * 1.0);

  return (
    <div className="absolute inset-0 w-full h-full pointer-events-none select-none z-0">
      <Canvas
        camera={{ position: [-32, 48, 25], fov: 40, near: 0.1, far: 800 }}
        gl={{
          antialias: true,
          powerPreference: 'high-performance',
          alpha: true,
        }}
        dpr={[1, typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1]}
        onCreated={({ scene, gl }) => {
          scene.fog = new THREE.Fog('#E8F2FA', 200, 600);
          gl.setClearColor('#E8F2FA', 1);
        }}
      >
        {/* ================================================================
            LUSH DAYLIGHT MINIATURE DIORAMA LIGHTING (HAULIX 1:1)
            (Warm golden sunlight, soft sky blue fill, grass bounce, crisp soft shadows)
           ================================================================ */}
        {/* Sky + Grass Bounce Hemisphere Light */}
        <hemisphereLight
          args={['#CBE5FE', '#84CC16', 1.1]}
        />

        {/* Ambient Fill Light */}
        <ambientLight intensity={0.75} color="#FFFFFF" />

        {/* Warm Sunlight Key Light Casting Crisp Soft Shadows */}
        <directionalLight
          position={[65, 85, 45]}
          intensity={2.8}
          color="#FFFDF2"
          castShadow
          shadow-mapSize-width={2048}
          shadow-mapSize-height={2048}
          shadow-camera-near={10}
          shadow-camera-far={260}
          shadow-camera-left={-80}
          shadow-camera-right={80}
          shadow-camera-top={80}
          shadow-camera-bottom={-80}
        />

        {/* Cool Sky Fill Light */}
        <directionalLight
          position={[-45, 55, -35]}
          intensity={0.85}
          color="#BAE6FD"
        />

        {/* Top Rim Highlight */}
        <directionalLight
          position={[25, 65, -60]}
          intensity={0.65}
          color="#FFFFFF"
        />

        {/* 7-Scene Continuous Cinematic Camera Controller */}
        <IsometricCinematicCamera
          progress={progress}
          activeSceneIndex={activeSceneIndex}
        />

        {/* Connected Logistics Diorama World (Terminal Hub 01, S-Curves, Intermodal Crane, Rolling Hills, Trees) */}
        <RealisticLogisticsEnvironment activeSceneIndex={activeSceneIndex} />

        {/* ================================================================
            FLEET VEHICLE 1: FF-104 (LEAD COMMERCIAL CARRIER)
           ================================================================ */}
        <HaulixTruckModel
          id="FF-104"
          curve={v1Curve}
          progress={v1Progress}
          isBraking={activeSceneIndex >= 2}
          cabColor="#2563EB"     // Electric Blue
          trailerColor="#FFFFFF" // Crisp White Trailer
        />

        {/* ================================================================
            FLEET VEHICLE 2: FF-219 (HEAVY FREIGHT // BYPASS CONNECTOR)
           ================================================================ */}
        <HaulixTruckModel
          id="FF-219"
          curve={v2Curve}
          progress={v2Progress}
          isBraking={false}
          cabColor="#1D4ED8"     // Cobalt Blue
          trailerColor="#FFFFFF" // Crisp White Trailer
        />

        {/* ================================================================
            FLEET VEHICLE 3: FF-302 (REGIONAL LOGISTICS CARRIER)
           ================================================================ */}
        <HaulixTruckModel
          id="FF-302"
          curve={v3Curve}
          progress={v3Progress}
          isBraking={false}
          cabColor="#2563EB"     // Electric Blue
          trailerColor="#FFFFFF" // Crisp White Trailer
        />
      </Canvas>
    </div>
  );
};
