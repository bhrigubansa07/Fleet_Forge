import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Activity, ShieldCheck, Zap, ArrowUpRight, Cpu, LineChart, Layers, Eye, Compass } from 'lucide-react';
import { SIMULATED_TELEMETRY_SERIES, SIMULATED_VEHICLES } from '../data/mockData';

export const IntelligenceEngineSection: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'telemetry' | 'anomaly' | 'predictive'>('telemetry');
  const [telemetryTime, setTelemetryTime] = useState<number>(3);

  return (
    <section 
      id="engine-section"
      className="relative bg-fleet-black text-white pt-24 pb-32 px-6 sm:px-8 border-t border-white/5 overflow-hidden"
    >
      {/* Decorative ambient glow */}
      <div className="absolute top-1/2 left-0 w-[500px] h-[500px] bg-fleet-blue/10 rounded-full blur-[160px] pointer-events-none" />
      <div className="absolute bottom-10 right-0 w-[500px] h-[500px] bg-fleet-blue/8 rounded-full blur-[150px] pointer-events-none" />

      <div className="max-w-6xl mx-auto relative z-10">
        
        {/* Main Section Header */}
        <div className="max-w-3xl mb-24">
          <motion.div
            initial={{ opacity: 0, y: 15 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.6 }}
            className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-fleet-blue/15 border border-fleet-blue/30 text-fleet-blue text-xs font-mono uppercase tracking-widest mb-6"
          >
            <Activity className="w-3.5 h-3.5" />
            <span>The FleetForge Core Engine</span>
          </motion.div>

          <motion.h2
            initial={{ opacity: 0, y: 25 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.8 }}
            className="font-editorial text-4xl sm:text-6xl md:text-7xl leading-[1.05] tracking-editorial text-white mb-6"
          >
            We turn vehicle signals<br />
            <span className="italic font-normal text-neutral-300">into decisions.</span>
          </motion.h2>

          <motion.p
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.8, delay: 0.15 }}
            className="text-base sm:text-lg text-neutral-400 font-normal leading-relaxed max-w-xl"
          >
            Raw sensor streams from thousands of vehicles transformed in milliseconds into clear, contextual operating decisions.
          </motion.p>
        </div>

        {/* 3 STORYTELLING BLOCKS (Asymmetric Layouts) */}

        {/* BLOCK A: "See everything." Live vehicle telemetry and real-time fleet tracking */}
        <div className="mb-28">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            
            {/* Story text (Lg: 5 cols) */}
            <motion.div
              initial={{ opacity: 0, x: -30 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.8 }}
              className="lg:col-span-5"
            >
              <div className="inline-flex items-center gap-2 text-fleet-blue text-xs font-mono uppercase tracking-wider mb-3">
                <span className="w-1.5 h-1.5 rounded-full bg-fleet-blue" />
                <span>Block A // Sub-Second Streaming</span>
              </div>
              <h3 className="font-editorial text-3xl sm:text-5xl text-white mb-4 leading-tight">
                See everything.
              </h3>
              <p className="text-sm sm:text-base text-neutral-400 leading-relaxed mb-6 font-normal">
                Continuous high-frequency ingestion of CAN-bus protocols, battery thermals, motor output, tire telemetry, and geospatial vectors. No stale 5-minute pings. No blind spots.
              </p>
              
              <ul className="space-y-3 text-xs sm:text-sm text-neutral-300">
                <li className="flex items-center gap-2.5">
                  <div className="w-5 h-5 rounded-full bg-fleet-blue/20 flex items-center justify-center text-fleet-blue">
                    ✓
                  </div>
                  <span>Universal CAN / OBD-II / J1939 telematics adapters</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <div className="w-5 h-5 rounded-full bg-fleet-blue/20 flex items-center justify-center text-fleet-blue">
                    ✓
                  </div>
                  <span>Dynamic telemetry compression with 14ms edge processing</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <div className="w-5 h-5 rounded-full bg-fleet-blue/20 flex items-center justify-center text-fleet-blue">
                    ✓
                  </div>
                  <span>Sub-meter geospatial precision across multi-state corridors</span>
                </li>
              </ul>
            </motion.div>

            {/* Story Visual (Lg: 7 cols): High-Fidelity Telemetry Console */}
            <motion.div
              initial={{ opacity: 0, x: 30 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.8 }}
              className="lg:col-span-7 rounded-2xl bg-[#16171B] border border-white/10 p-5 sm:p-6 dark-card-shadow"
            >
              <div className="flex items-center justify-between pb-4 border-b border-white/8 mb-4">
                <div className="flex items-center gap-3">
                  <div className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
                  <span className="text-xs font-mono font-medium text-neutral-300">
                    CAN_BUS_TELEMETRY // STREAM: 20Hz
                  </span>
                </div>
                <div className="flex items-center gap-2 text-[11px] font-mono text-neutral-400">
                  <span>ACTIVE NODE:</span>
                  <span className="text-white font-semibold">FF-802 (HEAVY EV)</span>
                </div>
              </div>

              {/* Telemetry Waveform Graph */}
              <div className="mb-5">
                <div className="flex items-center justify-between text-[11px] font-mono text-neutral-400 mb-2">
                  <span>POWER OUTPUT (kW) vs VEHICLE VELOCITY (mph)</span>
                  <span className="text-fleet-blue font-semibold">LIVE DYNAMICS</span>
                </div>

                <div className="h-36 w-full rounded-xl bg-[#0D0E12] border border-white/5 p-3 flex flex-col justify-end relative overflow-hidden">
                  {/* Grid lines */}
                  <div className="absolute inset-0 bg-grid-subtle-dark opacity-50" />
                  
                  {/* SVG Waveform Curve */}
                  <svg className="w-full h-full relative z-10" viewBox="0 0 500 120" preserveAspectRatio="none">
                    <defs>
                      <linearGradient id="blueWaveGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#1749ED" stopOpacity="0.4" />
                        <stop offset="100%" stopColor="#1749ED" stopOpacity="0.0" />
                      </linearGradient>
                    </defs>
                    {/* Area under curve */}
                    <path
                      d="M 0 120 L 0 60 Q 60 20, 120 70 T 240 40 T 360 85 T 480 30 L 500 45 L 500 120 Z"
                      fill="url(#blueWaveGrad)"
                    />
                    {/* Line path */}
                    <path
                      d="M 0 60 Q 60 20, 120 70 T 240 40 T 360 85 T 480 30 L 500 45"
                      fill="none"
                      stroke="#255BF7"
                      strokeWidth="2.5"
                    />
                    {/* Secondary power line */}
                    <path
                      d="M 0 85 Q 80 95, 160 55 T 320 65 T 440 25 L 500 35"
                      fill="none"
                      stroke="#60A5FA"
                      strokeWidth="1.5"
                      strokeDasharray="3 3"
                    />
                    {/* Current point */}
                    <circle cx="480" cy="30" r="4" fill="#FFFFFF" />
                    <circle cx="480" cy="30" r="10" stroke="#FFFFFF" strokeWidth="1" opacity="0.5" className="animate-ping" />
                  </svg>
                </div>
              </div>

              {/* Live Signal Stream Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="p-3 rounded-lg bg-black/40 border border-white/5">
                  <div className="text-[10px] font-mono text-neutral-400">INSTANT SPEED</div>
                  <div className="text-lg font-semibold text-white mt-0.5">62.8 <span className="text-xs font-normal text-neutral-400">mph</span></div>
                </div>
                <div className="p-3 rounded-lg bg-black/40 border border-white/5">
                  <div className="text-[10px] font-mono text-neutral-400">INVERTER CURRENT</div>
                  <div className="text-lg font-semibold text-fleet-blue mt-0.5">384 <span className="text-xs font-normal text-neutral-400">A</span></div>
                </div>
                <div className="p-3 rounded-lg bg-black/40 border border-white/5">
                  <div className="text-[10px] font-mono text-neutral-400">CELL SPREAD</div>
                  <div className="text-lg font-semibold text-emerald-400 mt-0.5">14 <span className="text-xs font-normal text-neutral-400">mV</span></div>
                </div>
                <div className="p-3 rounded-lg bg-black/40 border border-white/5">
                  <div className="text-[10px] font-mono text-neutral-400">EDGE INGESTION</div>
                  <div className="text-lg font-semibold text-white mt-0.5">12 <span className="text-xs font-normal text-neutral-400">ms</span></div>
                </div>
              </div>

            </motion.div>

          </div>
        </div>

        {/* BLOCK B: "Understand what matters." Vehicle anomaly detection and operational intelligence */}
        <div className="mb-28">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            
            {/* Story Visual (Lg: 7 cols - on left for inverted asymmetry): Anomaly Detection Radar */}
            <motion.div
              initial={{ opacity: 0, x: -30 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.8 }}
              className="lg:col-span-7 order-2 lg:order-1 rounded-2xl bg-gradient-to-br from-[#17181F] to-[#121316] border border-white/10 p-5 sm:p-6 dark-card-shadow"
            >
              <div className="flex items-center justify-between pb-4 border-b border-white/8 mb-4">
                <div className="flex items-center gap-2">
                  <div className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-ping" />
                  <span className="text-xs font-mono font-medium text-neutral-300">
                    ANOMALY_CORRELATION_MATRIX
                  </span>
                </div>
                <span className="text-[11px] font-mono text-rose-400 bg-rose-950/60 border border-rose-500/20 px-2 py-0.5 rounded">
                  DIVERGENCE INDEX: 0.87
                </span>
              </div>

              {/* Anomaly correlation table & sensor divergence bars */}
              <div className="space-y-3.5 mb-5">
                <div>
                  <div className="flex justify-between text-xs mb-1 font-mono">
                    <span className="text-neutral-300">Thermal Excursion (Inverter Bridge)</span>
                    <span className="text-rose-400 font-semibold">+18.4% (Critical)</span>
                  </div>
                  <div className="h-2 w-full bg-white/5 rounded-full overflow-hidden">
                    <div className="h-full bg-rose-500 rounded-full" style={{ width: '87%' }} />
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-xs mb-1 font-mono">
                    <span className="text-neutral-300">Lateral Route Deviation (Corridor Z-4)</span>
                    <span className="text-amber-400 font-semibold">1.4 km (Warning)</span>
                  </div>
                  <div className="h-2 w-full bg-white/5 rounded-full overflow-hidden">
                    <div className="h-full bg-amber-400 rounded-full" style={{ width: '62%' }} />
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-xs mb-1 font-mono">
                    <span className="text-neutral-300">Regen Braking Efficiency Delta</span>
                    <span className="text-fleet-blue font-semibold">-4.1% (Nominal variation)</span>
                  </div>
                  <div className="h-2 w-full bg-white/5 rounded-full overflow-hidden">
                    <div className="h-full bg-fleet-blue rounded-full" style={{ width: '28%' }} />
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-xs mb-1 font-mono">
                    <span className="text-neutral-300">Driver Attention Index</span>
                    <span className="text-emerald-400 font-semibold">96.8% (Alert)</span>
                  </div>
                  <div className="h-2 w-full bg-white/5 rounded-full overflow-hidden">
                    <div className="h-full bg-emerald-500 rounded-full" style={{ width: '96%' }} />
                  </div>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-black/60 border border-rose-500/20 text-xs text-neutral-300 flex items-start gap-3">
                <Cpu className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <div>
                  <strong className="text-white block font-mono text-[11px] mb-0.5">SYNTHESIS CONCLUSION:</strong>
                  Correlated thermal gradient aligns with prolonged 7% grade climb with trailer payload overweight. Risk of premature derating in 14 minutes.
                </div>
              </div>
            </motion.div>

            {/* Story text (Lg: 5 cols) */}
            <motion.div
              initial={{ opacity: 0, x: 30 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.8 }}
              className="lg:col-span-5 order-1 lg:order-2"
            >
              <div className="inline-flex items-center gap-2 text-fleet-blue text-xs font-mono uppercase tracking-wider mb-3">
                <span className="w-1.5 h-1.5 rounded-full bg-fleet-blue" />
                <span>Block B // Pattern Intelligence</span>
              </div>
              <h3 className="font-editorial text-3xl sm:text-5xl text-white mb-4 leading-tight">
                Understand what matters.
              </h3>
              <p className="text-sm sm:text-base text-neutral-400 leading-relaxed mb-6 font-normal">
                Filtering out noise from millions of data points to highlight the few anomalies that actually threaten operations, safety, or asset longevity.
              </p>
              
              <ul className="space-y-3 text-xs sm:text-sm text-neutral-300">
                <li className="flex items-center gap-2.5">
                  <div className="w-5 h-5 rounded-full bg-fleet-blue/20 flex items-center justify-center text-fleet-blue">
                    ✓
                  </div>
                  <span>Cross-sensor correlation prevents alert fatigue</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <div className="w-5 h-5 rounded-full bg-fleet-blue/20 flex items-center justify-center text-fleet-blue">
                    ✓
                  </div>
                  <span>Baseline modeling tailored to vehicle chassis and route topography</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <div className="w-5 h-5 rounded-full bg-fleet-blue/20 flex items-center justify-center text-fleet-blue">
                    ✓
                  </div>
                  <span>Autonomous severity weighting based on operational impact</span>
                </li>
              </ul>
            </motion.div>

          </div>
        </div>

        {/* BLOCK C: "Act before it escalates." Incident prioritisation and predictive maintenance */}
        <div>
          <div className="rounded-2xl bg-gradient-to-r from-[#17181F] via-[#121319] to-[#151722] border border-white/10 p-6 sm:p-8 dark-card-shadow">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              
              <div className="lg:col-span-6">
                <div className="inline-flex items-center gap-2 text-fleet-blue text-xs font-mono uppercase tracking-wider mb-3">
                  <span className="w-1.5 h-1.5 rounded-full bg-fleet-blue" />
                  <span>Block C // Predictive Action</span>
                </div>
                <h3 className="font-editorial text-3xl sm:text-5xl text-white mb-4 leading-tight">
                  Act before it escalates.
                </h3>
                <p className="text-sm sm:text-base text-neutral-400 leading-relaxed mb-6 font-normal">
                  Predictive maintenance models forecast degradation weeks before road breakdown. Automated dispatch runbooks alert operators with actionable remedies.
                </p>

                <div className="grid grid-cols-2 gap-4">
                  <div className="p-3.5 rounded-xl bg-black/40 border border-white/5">
                    <div className="text-2xl font-editorial text-fleet-blue">94%</div>
                    <div className="text-xs text-neutral-400 mt-1">Unplanned downtime eliminated by predictive warnings</div>
                  </div>
                  <div className="p-3.5 rounded-xl bg-black/40 border border-white/5">
                    <div className="text-2xl font-editorial text-white">4.2x</div>
                    <div className="text-xs text-neutral-400 mt-1">Faster incident resolution speed for operations teams</div>
                  </div>
                </div>
              </div>

              {/* Maintenance Schedule Mockup Visual */}
              <div className="lg:col-span-6 rounded-xl bg-[#0F1014] border border-white/10 p-5">
                <div className="flex items-center justify-between pb-3 border-b border-white/8 mb-3 text-xs font-mono">
                  <span className="text-neutral-400">PREDICTIVE ACTION RUNBOOK</span>
                  <span className="text-emerald-400">AUTO-TRIAGE ACTIVE</span>
                </div>

                <div className="space-y-3">
                  <div className="p-3 rounded-lg bg-white/5 border border-white/5 flex items-center justify-between">
                    <div>
                      <div className="text-xs font-medium text-white">Brake Pad Caliper Wear (FF-330)</div>
                      <div className="text-[11px] text-neutral-400">Estimated remaining life: 380 km</div>
                    </div>
                    <span className="text-[11px] font-mono bg-fleet-blue/20 text-fleet-blue border border-fleet-blue/30 px-2.5 py-1 rounded-full">
                      Depot B Queued
                    </span>
                  </div>

                  <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/20 flex items-center justify-between">
                    <div>
                      <div className="text-xs font-medium text-white">High Inverter Temp (FF-104)</div>
                      <div className="text-[11px] text-rose-300">Auto-rerouted to alternate low-grade highway</div>
                    </div>
                    <span className="text-[11px] font-mono bg-rose-500/20 text-rose-300 border border-rose-500/30 px-2.5 py-1 rounded-full">
                      Dispatch Alerted
                    </span>
                  </div>

                  <div className="p-3 rounded-lg bg-white/5 border border-white/5 flex items-center justify-between">
                    <div>
                      <div className="text-xs font-medium text-white">Battery State of Health Degradation (FF-219)</div>
                      <div className="text-[11px] text-neutral-400">0.01% degradation per 1,000 km (Optimal)</div>
                    </div>
                    <span className="text-[11px] font-mono bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 px-2.5 py-1 rounded-full">
                      Healthy
                    </span>
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-white/5 flex items-center justify-between text-[11px] font-mono text-neutral-500">
                  <span>DISPATCH SYSTEM: AUTONOMOUS RUNBOOK v3.4</span>
                  <span className="text-white">SIMULATED DATA</span>
                </div>
              </div>

            </div>
          </div>
        </div>

      </div>
    </section>
  );
};
