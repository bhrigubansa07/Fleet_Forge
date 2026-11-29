import React from 'react';
import { 
  AlertTriangle, 
  Route, 
  ShieldCheck,
  Video,
  Box,
  Layers,
} from 'lucide-react';
import { 
  HAULIX_SCENES, 
  GET_VEHICLE_TELEMETRY 
} from './haulixConstants';

export type ViewMode = 'sequence' | 'video' | 'three';

interface HaulixStoryOverlayProps {
  progress?: number;
  activeSceneIndex: number;
  onStepClick: (index: number) => void;
  viewMode?: ViewMode;
  onViewModeChange?: (mode: ViewMode) => void;
}

export const HaulixStoryOverlay: React.FC<HaulixStoryOverlayProps> = ({
  activeSceneIndex,
  onStepClick,
  viewMode = 'video',
  onViewModeChange,
}) => {
  const currentScene = HAULIX_SCENES[Math.min(HAULIX_SCENES.length - 1, activeSceneIndex)];
  const telemetry = GET_VEHICLE_TELEMETRY(activeSceneIndex);

  return (
    <div className="absolute inset-0 z-10 w-full h-full flex flex-col justify-between p-5 sm:p-7 pointer-events-none select-none">
      
      {/* ================================================================
          TOP BAR: 7-STEP NAVIGATOR, MODE TOGGLE & DISTANCE TRACKER
         ================================================================ */}
      <div className="w-full flex items-start justify-between pointer-events-auto gap-3">
        
        {/* Step Indicator Pills (01 - 07) */}
        <div className="flex items-center gap-1.5 sm:gap-2 bg-white/90 backdrop-blur-md px-3.5 py-1.5 rounded-full border border-white/70 shadow-lg shadow-black/5">
          {HAULIX_SCENES.map((scene, idx) => (
            <button
              key={scene.step}
              onClick={() => onStepClick(idx)}
              className="group flex items-center gap-1.5 focus:outline-none cursor-pointer"
              aria-label={`Jump to scene ${scene.step}: ${scene.badge}`}
            >
              <div
                className={`h-1.5 transition-all duration-300 rounded-full ${
                  idx === activeSceneIndex
                    ? 'w-6 bg-fleet-blue shadow-sm shadow-fleet-blue/40'
                    : idx < activeSceneIndex
                    ? 'w-3 bg-neutral-400 group-hover:bg-neutral-600'
                    : 'w-1.5 bg-neutral-200 group-hover:bg-neutral-400'
                }`}
              />
              <span
                className={`text-[10px] font-mono transition-colors duration-300 ${
                  idx === activeSceneIndex
                    ? 'text-neutral-900 font-bold'
                    : 'text-neutral-400 group-hover:text-neutral-600'
                }`}
              >
                {scene.step}
              </span>
            </button>
          ))}
        </div>

        {/* Mode Switcher Pill (Video Scroll vs 3D Diorama vs WebP Canvas) */}
        {onViewModeChange && (
          <div className="hidden md:flex items-center gap-1 bg-white/90 backdrop-blur-md p-1 rounded-full border border-white/70 shadow-lg shadow-black/5 text-[11px] font-mono">
            <button
              onClick={() => onViewModeChange('video')}
              className={`flex items-center gap-1.5 px-3 py-1 rounded-full transition-all duration-200 cursor-pointer ${
                viewMode === 'video'
                  ? 'bg-fleet-blue text-white shadow-sm shadow-fleet-blue/40 font-bold'
                  : 'text-neutral-500 hover:text-neutral-900'
              }`}
              title="Hardware-accelerated direct video scrub (/animation_video.mov)"
            >
              <Video className="w-3.5 h-3.5" />
              <span>Direct Video</span>
            </button>
            <button
              onClick={() => onViewModeChange('three')}
              className={`flex items-center gap-1.5 px-3 py-1 rounded-full transition-all duration-200 cursor-pointer ${
                viewMode === 'three'
                  ? 'bg-fleet-blue text-white shadow-sm shadow-fleet-blue/40 font-bold'
                  : 'text-neutral-500 hover:text-neutral-900'
              }`}
              title="Full interactive 3D WebGL diorama with real-time lighting and shadows"
            >
              <Box className="w-3.5 h-3.5" />
              <span>3D Canvas</span>
            </button>
            <button
              onClick={() => onViewModeChange('sequence')}
              className={`flex items-center gap-1.5 px-3 py-1 rounded-full transition-all duration-200 cursor-pointer ${
                viewMode === 'sequence'
                  ? 'bg-fleet-blue text-white shadow-sm shadow-fleet-blue/40 font-bold'
                  : 'text-neutral-500 hover:text-neutral-900'
              }`}
              title="Apple-style WebP frame sequence"
            >
              <Layers className="w-3.5 h-3.5" />
              <span>WebP Canvas</span>
            </button>
          </div>
        )}

        {/* Top-Right Haulix Odometer Card (Pure White Frosted Glass) */}
        <div className="bg-white/90 backdrop-blur-xl border border-white/80 rounded-2xl p-3.5 sm:p-4 shadow-xl shadow-black/5 min-w-[175px] transition-all duration-300">
          <div className="text-[9px] uppercase font-mono font-semibold tracking-wider text-neutral-500 mb-0.5 flex items-center justify-between">
            <span>SHIPMENT {telemetry.activeUnit}</span>
            <span className="text-neutral-300">•</span>
            <span>KM TRAVELLED</span>
          </div>
          
          <div className="text-2xl sm:text-3xl font-mono font-bold tracking-tight text-neutral-950 mb-1.5">
            {currentScene.kmTravelled} <span className="text-xs font-sans font-medium text-neutral-500">km</span>
          </div>

          <div className="flex items-center gap-2 pt-1 border-t border-neutral-100">
            <span
              className="w-2 h-2 rounded-full animate-pulse"
              style={{ backgroundColor: currentScene.statusTagColor }}
            />
            <span className="text-[9px] font-mono font-bold uppercase tracking-wider text-neutral-700">
              {currentScene.statusTag}
            </span>
          </div>
        </div>
      </div>

      {/* ================================================================
          BOTTOM BAR: FLOATING FROSTED STORY CARD & FLEET TELEMETRY
         ================================================================ */}
      <div className="w-full flex items-end justify-between pointer-events-auto">
        
        {/* Bottom-Left Compact Frosted Card */}
        <div className="bg-white/95 backdrop-blur-xl border border-white/80 rounded-[24px] sm:rounded-[28px] p-5 sm:p-6 max-w-[420px] shadow-2xl shadow-black/10 transition-all duration-300">
          
          {/* Blue Pill Badge */}
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-fleet-blue text-white text-[9px] font-mono font-bold uppercase tracking-wider mb-2.5 shadow-sm shadow-fleet-blue/30">
            <span>{currentScene.step}</span>
            <span>{currentScene.badge}</span>
          </div>

          {/* Editorial Headline */}
          <h2 className="font-editorial text-2xl sm:text-3xl font-bold leading-tight tracking-tight text-neutral-950 mb-2">
            {currentScene.headlineMain}{' '}
            <span className="text-fleet-blue">{currentScene.headlineAccent}</span>
          </h2>

          {/* Editorial Subtext */}
          <p className="text-neutral-700 text-xs sm:text-sm font-medium leading-relaxed">
            {currentScene.description}
          </p>

          {/* Scene 3: Hazard Alert Callout */}
          {activeSceneIndex === 2 && (
            <div className="mt-3 pt-2.5 border-t border-neutral-100 flex items-center justify-between text-[11px] font-mono text-red-600 bg-red-50 p-2.5 rounded-xl border border-red-200">
              <span className="flex items-center gap-1.5 font-bold">
                <AlertTriangle className="w-3.5 h-3.5 text-red-600 shrink-0" />
                Obstruction Buffer:
              </span>
              <span className="font-bold">15.2m (Safe Halt)</span>
            </div>
          )}

          {/* Scene 5: Diversion Route Callout */}
          {activeSceneIndex === 4 && (
            <div className="mt-3 pt-2.5 border-t border-neutral-100 flex items-center justify-between text-[11px] font-mono text-fleet-blue bg-blue-50 p-2.5 rounded-xl border border-blue-200">
              <span className="flex items-center gap-1.5 font-bold">
                <Route className="w-3.5 h-3.5 text-fleet-blue shrink-0" />
                Secondary Bypass:
              </span>
              <span className="font-bold text-neutral-900">FF-219 Rerouted (-18 mins)</span>
            </div>
          )}

          {/* Scene 7: 100% Resilience Callout */}
          {activeSceneIndex === 6 && (
            <div className="mt-3 pt-2.5 border-t border-neutral-100 flex items-center justify-between text-[11px] font-mono text-emerald-600 bg-emerald-50 p-2.5 rounded-xl border border-emerald-200">
              <span className="flex items-center gap-1.5 font-bold">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                Mission Reliability:
              </span>
              <span className="font-bold text-neutral-900">100% On Schedule</span>
            </div>
          )}
        </div>

        {/* Bottom-Right Live Telemetry Readout Pill */}
        <div className="hidden sm:flex items-center gap-4 bg-white/90 backdrop-blur-xl border border-white/80 rounded-full px-4 py-2 shadow-xl shadow-black/5 text-[11px] font-mono text-neutral-700">
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-fleet-blue" />
            <span className="font-bold">FF-104:</span>
            <span>{telemetry.v1Speed}</span>
          </div>
          <span className="text-neutral-300">•</span>
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-blue-700" />
            <span className="font-bold">FF-219:</span>
            <span>{telemetry.v2Speed}</span>
          </div>
          <span className="text-neutral-300">•</span>
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-500" />
            <span className="font-bold">FF-302:</span>
            <span>{telemetry.v3Speed}</span>
          </div>
        </div>
      </div>
    </div>
  );
};
