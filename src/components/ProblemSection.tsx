import React, { useEffect, useRef, useState } from 'react';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { 
  AlertTriangle, 
  CheckCircle2, 
  Activity, 
  MapPin, 
  Gauge, 
  Cpu, 
  Radio, 
  Zap,
  ArrowRight,
  ShieldAlert,
  Compass,
  CornerDownRight,
  Split,
  Workflow,
  Thermometer,
  Layers,
  Sparkles
} from 'lucide-react';
import { SIMULATED_VEHICLES, SIMULATED_INCIDENTS } from '../data/mockData';
import { SeamlessTransitionWave } from './SeamlessTransitionWave';

gsap.registerPlugin(ScrollTrigger);

interface SceneContent {
  step: string;
  badge: string;
  headline: string;
  headlineSub: string;
  description: string;
  accent: string;
}

const SCENES: SceneContent[] = [
  {
    step: '01',
    badge: 'The Problem',
    headline: "Fleet operations",
    headlineSub: "shouldn't be reactive.",
    description: "Disconnected telemetry signals, delayed polling cadences, and unmonitored CAN-bus latency hide escalating hardware stress until critical on-road failure occurs.",
    accent: '#EF4444',
  },
  {
    step: '02',
    badge: 'Detection',
    headline: "Every signal",
    headlineSub: "tells a story.",
    description: "FleetForge tracks approved spatial corridors in real time. The instant a vehicle drifts from its nominal vector, sub-second spatial triggers identify the divergence.",
    accent: '#1749ED',
  },
  {
    step: '03',
    badge: 'Intelligence',
    headline: "From raw telemetry",
    headlineSub: "to meaningful intelligence.",
    description: "Isolated alerts are only symptoms. FleetForge correlates motor load, inverter thermals, and grade topography to isolate the mechanical root cause in seconds.",
    accent: '#F59E0B',
  },
  {
    step: '04',
    badge: 'Action',
    headline: "Know what happened.",
    headlineSub: "Know what to do next.",
    description: "Intelligence without delay. FleetForge dispatches automated mitigation runbooks—rerouting vehicles to optimal service bays and preserving delivery integrity.",
    accent: '#10B981',
  },
];

export const ProblemSection: React.FC = () => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const pinSectionRef = useRef<HTMLDivElement | null>(null);
  const scrollTriggerRef = useRef<ScrollTrigger | null>(null);
  const [activeSceneIndex, setActiveSceneIndex] = useState<number>(0);
  const [scrollProgress, setScrollProgress] = useState<number>(0);

  const selectedIncident = SIMULATED_INCIDENTS[0];
  const activeVehicle = SIMULATED_VEHICLES[1]; // FF-104

  useEffect(() => {
    const ctx = gsap.context(() => {
      if (!pinSectionRef.current || !containerRef.current) return;

      const trigger = ScrollTrigger.create({
        trigger: pinSectionRef.current,
        start: 'top top',
        end: '+=2600',
        pin: true,
        pinSpacing: true,
        scrub: 0.6,
        anticipatePin: 1,
        onUpdate: (self) => {
          const prog = self.progress;
          setScrollProgress(prog);

          // 4 Scenes progression across scroll:
          // 0.00 - 0.25: Scene 1 (The Problem)
          // 0.25 - 0.50: Scene 2 (Detection)
          // 0.50 - 0.75: Scene 3 (Intelligence)
          // 0.75 - 1.00: Scene 4 (Action)
          if (prog < 0.25) {
            setActiveSceneIndex(0);
          } else if (prog < 0.50) {
            setActiveSceneIndex(1);
          } else if (prog < 0.75) {
            setActiveSceneIndex(2);
          } else {
            setActiveSceneIndex(3);
          }
        },
      });

      scrollTriggerRef.current = trigger;
    }, containerRef);

    return () => ctx.revert();
  }, []);

  const handleStepClick = (index: number) => {
    setActiveSceneIndex(index);
    if (scrollTriggerRef.current) {
      const st = scrollTriggerRef.current;
      const targetRatios = [0.05, 0.35, 0.62, 0.88];
      const targetY = st.start + targetRatios[index] * (st.end - st.start);
      window.scrollTo({ top: targetY, behavior: 'smooth' });
    }
  };

  const currentScene = SCENES[activeSceneIndex];

  return (
    <div
      ref={containerRef}
      id="problem-section"
      className="relative bg-[#111111] text-white overflow-hidden"
    >
      {/* 
        1. SEAMLESS VERTICAL GRADIENT TRANSITION:
        Perceptually uniform 17-stop CIE-Lab blend from pure white (#FFFFFF) 
        into deep black (#111111). Confined to 480px so it perfectly bridges 
        the White Hero into the dark storytelling section without banding.
      */}
      <div
        className="relative w-full h-[460px] overflow-hidden pointer-events-none select-none z-0"
        style={{
          background: `linear-gradient(180deg,
            #ffffff 0.0%,
            #feffff 6.3%,
            #fdfdfe 12.5%,
            #fafbfd 18.8%,
            #f5f8fb 25.0%,
            #eff3f8 31.3%,
            #dee6f2 37.5%,
            #b4c1dc 43.8%,
            #6279a8 50.0%,
            #34456a 56.3%,
            #1f2a43 62.5%,
            #161d2c 68.8%,
            #141823 75.0%,
            #13151c 81.3%,
            #121316 87.5%,
            #111113 93.8%,
            #111111 100.0%
          )`,
        }}
        aria-hidden="true"
      >
        {/* Seamless Transition Particles flowing from Hero into Dark Stage */}
        <SeamlessTransitionWave height={460} className="z-0" />
      </div>

      {/* 
        2. PINNED IMMERSIVE SCROLL-STORY SECTION:
        Pinned by GSAP ScrollTrigger for 2600px of smooth cinematic narrative.
      */}
      <section
        ref={pinSectionRef}
        aria-label="Interactive Storytelling: From Telemetry to Autonomous Action"
        className="relative z-10 w-full min-h-screen bg-[#111111] flex flex-col justify-center px-6 sm:px-8 py-12 lg:py-0"
      >
        {/* Decorative ambient electric blue glow behind the stage */}
        <div 
          className="absolute top-1/2 left-2/3 -translate-x-1/2 -translate-y-1/2 w-[700px] h-[400px] bg-fleet-blue/10 rounded-full blur-[140px] pointer-events-none" 
          aria-hidden="true" 
        />

        <div className="max-w-7xl mx-auto w-full grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-14 items-center">
          
          {/* ========================================================
              LEFT COLUMN: Editorial Narrative & Synchronized Copy (5 Cols)
             ======================================================== */}
          <div className="lg:col-span-5 flex flex-col justify-center">
            
            {/* Interactive Step Navigator */}
            <div className="flex items-center gap-3 mb-8">
              {SCENES.map((s, idx) => (
                <button
                  key={s.step}
                  onClick={() => handleStepClick(idx)}
                  className="group flex items-center gap-2 focus:outline-none"
                  aria-label={`Jump to scene ${s.step}: ${s.badge}`}
                >
                  <div
                    className={`h-1.5 transition-all duration-300 rounded-full ${
                      idx === activeSceneIndex
                        ? 'w-10 bg-fleet-blue shadow-sm shadow-fleet-blue'
                        : idx < activeSceneIndex
                        ? 'w-6 bg-white/40 group-hover:bg-white/60'
                        : 'w-4 bg-white/10 group-hover:bg-white/30'
                    }`}
                  />
                  <span
                    className={`text-[11px] font-mono transition-colors duration-300 ${
                      idx === activeSceneIndex ? 'text-white font-semibold' : 'text-neutral-500 group-hover:text-neutral-300'
                    }`}
                  >
                    {s.step}
                  </span>
                </button>
              ))}
            </div>

            {/* Scene Category Badge */}
            <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-white/5 border border-white/10 text-neutral-300 text-xs font-mono uppercase tracking-widest mb-6 w-fit transition-all duration-300">
              <span
                className="w-1.5 h-1.5 rounded-full animate-pulse"
                style={{ backgroundColor: currentScene.accent }}
              />
              <span>Scene {currentScene.step} — {currentScene.badge}</span>
            </div>

            {/* Editorial Serif Headline with smooth transition */}
            <h2 className="font-editorial text-4xl sm:text-5xl lg:text-6xl leading-[1.06] tracking-editorial text-white mb-6 min-h-[120px] sm:min-h-[140px] flex flex-col justify-center transition-all duration-300">
              <span>{currentScene.headline}</span>
              <span className="italic font-normal text-neutral-300">
                {currentScene.headlineSub}
              </span>
            </h2>

            {/* Supporting Editorial Prose */}
            <p className="text-sm sm:text-base text-neutral-400 font-normal leading-relaxed max-w-md min-h-[72px] mb-8 transition-all duration-300">
              {currentScene.description}
            </p>

            {/* Real-Time Operational Keyframe Status Pill */}
            <div className="p-4 rounded-xl bg-white/5 border border-white/8 backdrop-blur-sm max-w-md">
              <div className="text-[10px] font-mono text-neutral-400 uppercase tracking-wider mb-1 flex items-center justify-between">
                <span>Operational State Vector</span>
                <span className="text-[10px] text-neutral-500">Unit: FF-104</span>
              </div>
              <div className="text-xs font-mono flex items-center justify-between text-neutral-200">
                <span>Vehicle Status:</span>
                <span
                  className="font-semibold uppercase tracking-wide"
                  style={{ color: currentScene.accent }}
                >
                  {activeSceneIndex === 0 && 'Telemetry Desync // Jitter 840ms'}
                  {activeSceneIndex === 1 && 'Corridor Breach (+1.4km)'}
                  {activeSceneIndex === 2 && 'Thermal Flux Critical (44.8°C)'}
                  {activeSceneIndex === 3 && 'Automated Reroute // Depot 2'}
                </span>
              </div>
            </div>

          </div>

          {/* ========================================================
              RIGHT COLUMN: The Cinematic Visual Stage (7 Cols)
             ======================================================== */}
          <div className="lg:col-span-7 relative w-full">
            <div className="relative rounded-2xl bg-[#14151B] border border-white/10 p-5 sm:p-6 dark-card-shadow overflow-hidden min-h-[500px] sm:min-h-[540px] flex flex-col justify-between">
              
              {/* Stage Top Bar */}
              <div className="flex items-center justify-between pb-4 border-b border-white/8 mb-4">
                <div className="flex items-center gap-2.5">
                  <div
                    className="w-2.5 h-2.5 rounded-full transition-colors duration-300"
                    style={{ backgroundColor: currentScene.accent }}
                  />
                  <span className="text-xs font-mono font-medium tracking-wider text-neutral-300 uppercase">
                    {activeSceneIndex === 0 && 'CAN-BUS INGESTION // PACKET TRACE'}
                    {activeSceneIndex === 1 && 'SPATIAL CORRIDOR ANALYSIS // SECTOR 04'}
                    {activeSceneIndex === 2 && 'SENSOR CORRELATION ENGINE // DIAGNOSTICS'}
                    {activeSceneIndex === 3 && 'AUTONOMOUS RUNBOOK // REROUTE ACTIVE'}
                  </span>
                </div>
                <div className="flex items-center gap-3 text-[11px] font-mono">
                  <span className="text-neutral-500">INGESTION:</span>
                  <span className="text-emerald-400 font-semibold flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    20 Hz
                  </span>
                </div>
              </div>

              {/* Main Visual Stage Body */}
              <div className="relative flex-1 w-full min-h-[330px] rounded-xl bg-[#0C0D10] border border-white/5 overflow-hidden flex items-center justify-center">
                
                {/* Precision background engineering grid */}
                <div className="absolute inset-0 bg-grid-subtle-dark opacity-40 pointer-events-none" />

                {/* ----------------------------------------------------
                    SCENE 1: The Problem — Disconnected Telemetry & Jitter
                   ---------------------------------------------------- */}
                <div
                  className="absolute inset-0 p-6 flex flex-col justify-between transition-all duration-500"
                  style={{
                    opacity: activeSceneIndex === 0 ? 1 : 0,
                    pointerEvents: activeSceneIndex === 0 ? 'auto' : 'none',
                    transform: activeSceneIndex === 0 ? 'scale(1)' : 'scale(0.97)',
                  }}
                >
                  <div className="flex items-center justify-between text-xs font-mono">
                    <span className="text-rose-400 flex items-center gap-2 font-medium">
                      <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping" />
                      PACKET JITTER DETECTED // CAN-BUS 11-BIT
                    </span>
                    <span className="text-neutral-500">Unsynchronized Ingestion</span>
                  </div>

                  {/* Disconnected signal waveforms SVG */}
                  <div className="h-32 w-full my-auto flex items-center justify-center relative">
                    <svg className="w-full h-full" viewBox="0 0 520 120" fill="none">
                      {/* Grid background reference lines */}
                      <line x1="20" y1="60" x2="500" y2="60" stroke="rgba(255,255,255,0.08)" strokeDasharray="4 4" />
                      <line x1="20" y1="30" x2="500" y2="30" stroke="rgba(255,255,255,0.04)" />
                      <line x1="20" y1="90" x2="500" y2="90" stroke="rgba(255,255,255,0.04)" />

                      {/* Fragmented, noisy telemetry waveform */}
                      <path
                        d="M 20 60 Q 60 25, 100 70 T 180 18 T 240 102 T 300 8 T 370 82 T 440 38 L 500 60"
                        stroke="#EF4444"
                        strokeWidth="2.5"
                        strokeDasharray="8 4"
                      />
                      <path
                        d="M 20 60 Q 70 82, 120 48 T 220 92 T 320 28 T 420 78 L 500 60"
                        stroke="#F59E0B"
                        strokeWidth="1.5"
                        strokeDasharray="4 6"
                        opacity="0.65"
                      />
                      <circle cx="300" cy="8" r="5" fill="#EF4444" />
                      <circle cx="300" cy="8" r="14" stroke="#EF4444" strokeWidth="1.5" opacity="0.6" className="animate-ping" />
                    </svg>

                    {/* Latency spike callout */}
                    <div className="absolute top-2 right-12 bg-rose-950/80 border border-rose-500/40 rounded px-2 py-0.5 text-[10px] font-mono text-rose-300">
                      Delta Peak: +840ms Latency
                    </div>
                  </div>

                  {/* Disconnected Telemetry Silos */}
                  <div className="grid grid-cols-3 gap-3 text-xs font-mono">
                    <div className="p-2.5 rounded-lg bg-white/5 border border-white/5">
                      <div className="text-[10px] text-neutral-500">GPS POLLING</div>
                      <div className="text-amber-400 font-semibold mt-0.5">5m Latency</div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-white/5 border border-white/5">
                      <div className="text-[10px] text-neutral-500">INVERTER BRIDGE</div>
                      <div className="text-rose-400 font-semibold mt-0.5">Packet Dropped</div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-white/5 border border-white/5">
                      <div className="text-[10px] text-neutral-500">FAULT QUEUE</div>
                      <div className="text-neutral-300 font-semibold mt-0.5">Uncorrelated</div>
                    </div>
                  </div>
                </div>

                {/* ----------------------------------------------------
                    SCENES 2, 3, 4: Geospatial Corridor Map & Evolution
                   ---------------------------------------------------- */}
                <div
                  className="absolute inset-0 transition-all duration-500"
                  style={{
                    opacity: activeSceneIndex >= 1 ? 1 : 0,
                    pointerEvents: activeSceneIndex >= 1 ? 'auto' : 'none',
                    transform: activeSceneIndex >= 1 ? 'scale(1)' : 'scale(1.02)',
                  }}
                >
                  <svg className="w-full h-full" viewBox="0 0 600 330" fill="none">
                    {/* Background Road Topology */}
                    <path d="M 40 280 C 180 260, 260 180, 560 140" stroke="rgba(255,255,255,0.06)" strokeWidth="3" />
                    <path d="M 60 40 C 140 120, 320 160, 540 280" stroke="rgba(255,255,255,0.06)" strokeWidth="3" />

                    {/* Approved Route Corridor (Electric Blue) */}
                    <path
                      d="M 80 240 C 200 220, 280 140, 520 100"
                      stroke="#1749ED"
                      strokeWidth="3.5"
                      strokeDasharray="6 4"
                      className="opacity-75"
                    />

                    {/* Corridor Boundary Envelope */}
                    <path
                      d="M 76 228 C 196 208, 276 128, 516 88"
                      stroke="rgba(23,73,237,0.18)"
                      strokeWidth="18"
                      strokeLinecap="round"
                    />

                    {/* Depot 2 Service Location */}
                    <circle cx="510" cy="225" r="7" fill={activeSceneIndex === 3 ? '#10B981' : '#334155'} />
                    {activeSceneIndex === 3 && (
                      <circle cx="510" cy="225" r="16" stroke="#10B981" strokeWidth="1.5" opacity="0.6" className="animate-ping" />
                    )}
                    <text x="524" y="229" fill={activeSceneIndex === 3 ? '#6EE7B7' : '#94A3B8'} fontSize="10" fontFamily="monospace" fontWeight="600">
                      DEPOT 2 {activeSceneIndex === 3 ? '// DOCK 03 READY' : ''}
                    </text>

                    {/* SCENE 2+3: Red Route Deviation Vector (Divergence: +1.4km) */}
                    <path
                      d="M 280 140 C 330 170, 390 190, 440 215"
                      stroke="#EF4444"
                      strokeWidth="3"
                      strokeDasharray="220"
                      strokeDashoffset={activeSceneIndex >= 1 ? 0 : 220}
                      style={{
                        transition: 'stroke-dashoffset 0.8s cubic-bezier(0.16, 1, 0.3, 1)',
                      }}
                    />

                    {/* SCENE 4: Green Alternative Mitigation Route to Depot 2 */}
                    <path
                      d="M 440 215 C 460 222, 485 224, 508 225"
                      stroke="#10B981"
                      strokeWidth="4"
                      strokeDasharray="90"
                      strokeDashoffset={activeSceneIndex === 3 ? 0 : 90}
                      style={{
                        transition: 'stroke-dashoffset 0.9s cubic-bezier(0.16, 1, 0.3, 1)',
                      }}
                    />

                    {/* Normal Vehicles in Approved Corridor */}
                    <circle cx="160" cy="210" r="5" fill="#255BF7" />
                    <text x="175" y="214" fill="#93C5FD" fontSize="10" fontFamily="monospace">FF-802 (62mph)</text>

                    <circle cx="490" cy="105" r="5" fill="#255BF7" />
                    <text x="440" y="90" fill="#93C5FD" fontSize="10" fontFamily="monospace">FF-219 (68mph)</text>

                    {/* SCENE 3: Diagnostic Correlation Ray & Target Bracket */}
                    {activeSceneIndex === 2 && (
                      <g className="animate-in fade-in duration-300">
                        {/* Ray pointing to diagnostic HUD */}
                        <line x1="440" y1="215" x2="350" y2="155" stroke="#F59E0B" strokeWidth="1.5" strokeDasharray="3 3" />
                        <circle cx="350" cy="155" r="3" fill="#F59E0B" />
                        
                        {/* Elevation Grade Marker */}
                        <rect x="230" y="125" width="130" height="42" rx="6" fill="#18181B" stroke="#F59E0B" strokeWidth="1" />
                        <text x="240" y="142" fill="#FBBF24" fontSize="9" fontFamily="monospace" fontWeight="bold">CORRELATED VECTOR</text>
                        <text x="240" y="156" fill="#E4E4E7" fontSize="9" fontFamily="monospace">7.2% Uphill Grade</text>
                      </g>
                    )}

                    {/* Critical Vehicle Node FF-104 */}
                    <circle
                      cx="440"
                      cy="215"
                      r="7"
                      fill={activeSceneIndex === 3 ? '#10B981' : '#EF4444'}
                      className="transition-colors duration-500"
                    />
                    <circle
                      cx="440"
                      cy="215"
                      r="16"
                      stroke={activeSceneIndex === 3 ? '#10B981' : '#EF4444'}
                      strokeWidth="1.5"
                      opacity="0.6"
                      className="animate-ping"
                    />
                    <text
                      x="376"
                      y="244"
                      fill={activeSceneIndex === 3 ? '#6EE7B7' : '#FCA5A5'}
                      fontSize="11"
                      fontWeight="bold"
                      fontFamily="monospace"
                    >
                      {activeSceneIndex === 3 ? '✓ FF-104 REROUTED' : '⚠ FF-104 OFF-CORRIDOR'}
                    </text>
                  </svg>

                  {/* Contextual HUD Badge: Scene 2 (Corridor Breach) */}
                  {activeSceneIndex === 1 && (
                    <div className="absolute top-3 left-3 bg-[#111111]/90 backdrop-blur-md border border-rose-500/30 rounded-lg p-2.5 text-[11px] font-mono text-neutral-300 animate-in fade-in duration-300">
                      <div className="text-rose-400 font-semibold flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 text-rose-500" />
                        <span>Route Deviation: +1.4km Off Line</span>
                      </div>
                      <div className="text-neutral-500 mt-0.5">Vector Divergence: 34° • Detected: 1.2s</div>
                    </div>
                  )}

                  {/* Contextual HUD Badge: Scene 3 (Diagnostic Sensor Link) */}
                  {activeSceneIndex === 2 && (
                    <div className="absolute top-3 left-3 bg-[#111111]/90 backdrop-blur-md border border-amber-500/40 rounded-lg p-2.5 text-[11px] font-mono text-neutral-300 animate-in fade-in duration-300">
                      <div className="text-amber-400 font-semibold flex items-center gap-1.5">
                        <Activity className="w-3.5 h-3.5 text-amber-400" />
                        <span>Root Cause: Thermal Overload on Incline</span>
                      </div>
                      <div className="text-neutral-400 mt-0.5">CAN-Bus telemetry correlated with 7.2% topography</div>
                    </div>
                  )}

                  {/* Contextual HUD Badge: Scene 4 (Alternative Route Active) */}
                  {activeSceneIndex === 3 && (
                    <div className="absolute top-3 left-3 bg-[#111111]/90 backdrop-blur-md border border-emerald-500/40 rounded-lg p-2.5 text-[11px] font-mono text-neutral-300 animate-in fade-in duration-300">
                      <div className="text-emerald-400 font-semibold flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Alternative Route Active // Depot 2</span>
                      </div>
                      <div className="text-neutral-500 mt-0.5">Bypassing steep corridor • ETA 6 mins</div>
                    </div>
                  )}
                </div>

              </div>

              {/* Stage Footer: Dynamic Intelligence & Diagnostic Panels */}
              <div className="mt-4 pt-3 border-t border-white/6 min-h-[96px] flex items-center">
                
                {/* SCENE 1 FOOTER: Telemetry Metrics */}
                {activeSceneIndex === 0 && (
                  <div className="w-full grid grid-cols-3 gap-3 text-xs font-mono animate-in fade-in duration-300">
                    <div>
                      <span className="text-neutral-500 block text-[10px] uppercase">Telemetry Sync</span>
                      <span className="text-rose-400 font-medium text-sm mt-0.5 block">Desynced</span>
                    </div>
                    <div>
                      <span className="text-neutral-500 block text-[10px] uppercase">Mean Ingestion Ping</span>
                      <span className="text-white font-medium text-sm mt-0.5 block">840 ms</span>
                    </div>
                    <div>
                      <span className="text-neutral-500 block text-[10px] uppercase">Incident State</span>
                      <span className="text-amber-400 font-medium text-sm mt-0.5 block">Pending Triage</span>
                    </div>
                  </div>
                )}

                {/* SCENE 2 FOOTER: Critical Incident Panel */}
                {activeSceneIndex === 1 && (
                  <div className="w-full p-3 rounded-xl bg-gradient-to-r from-rose-950/40 to-transparent border border-rose-500/30 flex items-center justify-between text-xs font-mono animate-in fade-in duration-300">
                    <div className="flex items-center gap-3">
                      <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0" />
                      <div>
                        <div className="text-white font-semibold">{selectedIncident.id} • {selectedIncident.title}</div>
                        <div className="text-neutral-400 text-[11px]">{selectedIncident.deltaMetric}</div>
                      </div>
                    </div>
                    <span className="text-[10px] uppercase px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 border border-rose-500/30 font-bold">
                      Critical Alert
                    </span>
                  </div>
                )}

                {/* SCENE 3 FOOTER: Vehicle Health Metrics & Anomaly Index */}
                {activeSceneIndex === 2 && (
                  <div className="w-full grid grid-cols-4 gap-2 text-xs font-mono animate-in fade-in duration-300">
                    <div className="p-2 rounded bg-black/50 border border-rose-500/30">
                      <div className="text-[10px] text-neutral-400">PACK TEMP</div>
                      <div className="text-sm font-bold text-rose-400">{activeVehicle.tempCelsius}°C</div>
                    </div>
                    <div className="p-2 rounded bg-black/50 border border-white/5">
                      <div className="text-[10px] text-neutral-400">TIRE PSI</div>
                      <div className="text-sm font-semibold text-neutral-200">{activeVehicle.tirePressurePsi} PSI</div>
                    </div>
                    <div className="p-2 rounded bg-black/50 border border-white/5">
                      <div className="text-[10px] text-neutral-400">BATTERY SOC</div>
                      <div className="text-sm font-semibold text-fleet-blue">{activeVehicle.batterySoc}%</div>
                    </div>
                    <div className="p-2 rounded bg-black/50 border border-rose-500/30">
                      <div className="text-[10px] text-neutral-400">ANOMALY INDEX</div>
                      <div className="text-sm font-bold text-rose-400">{activeVehicle.anomalyIndex}</div>
                    </div>
                  </div>
                )}

                {/* SCENE 4 FOOTER: Automated Mitigation Runbook */}
                {activeSceneIndex === 3 && (
                  <div className="w-full p-3 rounded-xl bg-gradient-to-r from-emerald-950/40 to-transparent border border-emerald-500/30 flex items-center justify-between text-xs font-mono animate-in fade-in duration-300">
                    <div className="flex items-center gap-3">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                      <div>
                        <div className="text-white font-semibold">AUTOMATED MITIGATION EXECUTED</div>
                        <div className="text-emerald-300 text-[11px]">{selectedIncident.recommendation}</div>
                      </div>
                    </div>
                    <span className="text-[10px] uppercase px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-bold">
                      Runbook Dispatched
                    </span>
                  </div>
                )}

              </div>

            </div>
          </div>

        </div>
      </section>
    </div>
  );
};
