import React from 'react';
import { motion } from 'framer-motion';
import { Navigation, Map, Wrench, ShieldAlert, ArrowUpRight, CheckCircle2, Sliders, Radio, Compass } from 'lucide-react';

export const CapabilitiesSection: React.FC = () => {
  return (
    <section 
      id="capabilities-section"
      className="relative bg-fleet-grey text-fleet-black pt-28 pb-32 px-6 sm:px-8 border-t border-black/5"
    >
      <div className="max-w-6xl mx-auto">
        
        {/* Section Header */}
        <div className="text-center max-w-2xl mx-auto mb-20">
          <motion.div
            initial={{ opacity: 0, y: 15 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.6 }}
            className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-black/5 border border-black/8 text-neutral-600 text-xs font-mono uppercase tracking-widest mb-6"
          >
            <span>Platform Capabilities</span>
          </motion.div>

          <motion.h2
            initial={{ opacity: 0, y: 25 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.8 }}
            className="font-editorial text-4xl sm:text-6xl md:text-7xl leading-[1.05] tracking-editorial text-fleet-black mb-6"
          >
            Less uncertainty.<br />
            <span className="italic font-normal text-neutral-600">More control.</span>
          </motion.h2>

          <motion.p
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.8, delay: 0.15 }}
            className="text-base sm:text-lg text-neutral-600 font-normal leading-relaxed"
          >
            Everything your fleet needs to operate with greater visibility, intelligence and confidence.
          </motion.p>
        </div>

        {/* Four Large Asymmetric Feature Cards */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-7">
          
          {/* CARD 1: Live Fleet Visibility (7 columns) */}
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.8 }}
            className="md:col-span-7 bg-white rounded-3xl p-7 sm:p-9 border border-black/6 light-card-shadow flex flex-col justify-between group hover:border-fleet-blue/30 transition-all duration-300"
          >
            <div>
              <div className="flex items-center justify-between mb-6">
                <div className="w-10 h-10 rounded-xl bg-fleet-blue/8 flex items-center justify-center text-fleet-blue">
                  <Navigation className="w-5 h-5" />
                </div>
                <span className="text-xs font-mono text-neutral-400 uppercase">Capability // 01</span>
              </div>

              <h3 className="font-editorial text-2xl sm:text-4xl text-neutral-900 mb-3 tracking-tight">
                Live Fleet Visibility
              </h3>
              <p className="text-sm sm:text-base text-neutral-600 leading-relaxed mb-6 font-normal">
                Monitor vehicles and understand their real-time movement. Sub-second telemetry streams display speed, heading, state of charge, and route progress without delay.
              </p>
            </div>

            {/* Bespoke Interactive Product Illustration */}
            <div className="mt-4 rounded-2xl bg-[#0F1014] p-5 text-white border border-black/5 overflow-hidden">
              <div className="flex items-center justify-between text-xs font-mono text-neutral-400 pb-3 border-b border-white/8 mb-3">
                <span className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  REAL-TIME CLUSTER: PACIFIC NORTHWEST
                </span>
                <span className="text-fleet-blue">14ms latency</span>
              </div>

              <div className="space-y-3 font-mono text-xs">
                <div className="p-2.5 rounded-lg bg-white/5 flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-fleet-blue" />
                    <span className="text-white font-medium">Unit FF-802 (E-Max)</span>
                  </div>
                  <div className="flex items-center gap-4 text-neutral-400">
                    <span>62 mph</span>
                    <span className="text-emerald-400">Soc: 88%</span>
                    <span className="text-white">ETA: 18:42</span>
                  </div>
                </div>

                <div className="p-2.5 rounded-lg bg-white/5 flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-fleet-blue" />
                    <span className="text-white font-medium">Unit FF-219 (Aero Semi)</span>
                  </div>
                  <div className="flex items-center gap-4 text-neutral-400">
                    <span>68 mph</span>
                    <span className="text-emerald-400">Soc: 92%</span>
                    <span className="text-white">ETA: 17:50</span>
                  </div>
                </div>
              </div>
            </div>
          </motion.div>

          {/* CARD 2: Geospatial Intelligence (5 columns) */}
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.8, delay: 0.1 }}
            className="md:col-span-5 bg-white rounded-3xl p-7 sm:p-9 border border-black/6 light-card-shadow flex flex-col justify-between group hover:border-fleet-blue/30 transition-all duration-300"
          >
            <div>
              <div className="flex items-center justify-between mb-6">
                <div className="w-10 h-10 rounded-xl bg-fleet-blue/8 flex items-center justify-center text-fleet-blue">
                  <Compass className="w-5 h-5" />
                </div>
                <span className="text-xs font-mono text-neutral-400 uppercase">Capability // 02</span>
              </div>

              <h3 className="font-editorial text-2xl sm:text-4xl text-neutral-900 mb-3 tracking-tight">
                Geospatial Intelligence
              </h3>
              <p className="text-sm sm:text-base text-neutral-600 leading-relaxed mb-6 font-normal">
                Detect route deviations, restricted-zone entries and unexpected movement before delays affect delivery promises.
              </p>
            </div>

            {/* Bespoke Interactive Product Illustration: Geofence HUD */}
            <div className="mt-4 rounded-2xl bg-neutral-900 p-5 text-white border border-black/5">
              <div className="text-[11px] font-mono text-neutral-400 uppercase mb-2">Dynamic Geofence Polygon</div>
              <div className="relative h-28 rounded-xl bg-black/60 border border-white/5 flex items-center justify-center overflow-hidden">
                <svg className="w-full h-full" viewBox="0 0 240 100">
                  <polygon points="30,20 180,15 210,85 50,80" fill="rgba(23,73,237,0.15)" stroke="#1749ED" strokeWidth="1.5" />
                  <circle cx="110" cy="50" r="4" fill="#255BF7" />
                  <circle cx="110" cy="50" r="10" stroke="#255BF7" strokeWidth="1" opacity="0.5" className="animate-ping" />
                  <text x="122" y="54" fill="#FFFFFF" fontSize="9" fontFamily="monospace">INSIDE ZONE</text>
                </svg>
              </div>
              <div className="flex justify-between items-center text-xs font-mono text-neutral-400 mt-2">
                <span>Compliance Rate</span>
                <span className="text-emerald-400 font-semibold">99.8%</span>
              </div>
            </div>
          </motion.div>

          {/* CARD 3: Predictive Maintenance (5 columns) */}
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.8, delay: 0.15 }}
            className="md:col-span-5 bg-white rounded-3xl p-7 sm:p-9 border border-black/6 light-card-shadow flex flex-col justify-between group hover:border-fleet-blue/30 transition-all duration-300"
          >
            <div>
              <div className="flex items-center justify-between mb-6">
                <div className="w-10 h-10 rounded-xl bg-fleet-blue/8 flex items-center justify-center text-fleet-blue">
                  <Wrench className="w-5 h-5" />
                </div>
                <span className="text-xs font-mono text-neutral-400 uppercase">Capability // 03</span>
              </div>

              <h3 className="font-editorial text-2xl sm:text-4xl text-neutral-900 mb-3 tracking-tight">
                Predictive Maintenance
              </h3>
              <p className="text-sm sm:text-base text-neutral-600 leading-relaxed mb-6 font-normal">
                Identify unusual telemetry patterns, inverter thermals, and mechanical vibration anomalies before costly road failure.
              </p>
            </div>

            {/* Bespoke Interactive Product Illustration: Component Health Gauges */}
            <div className="mt-4 rounded-2xl bg-neutral-900 p-5 text-white border border-black/5">
              <div className="text-[11px] font-mono text-neutral-400 uppercase mb-2">Component Degradation Curve</div>
              <div className="grid grid-cols-2 gap-2 text-xs font-mono">
                <div className="p-2.5 rounded-lg bg-black/50 border border-white/5">
                  <span className="text-neutral-400 text-[10px] block">BRAKE PAD WEAR</span>
                  <span className="text-amber-400 font-semibold text-sm">380 km left</span>
                </div>
                <div className="p-2.5 rounded-lg bg-black/50 border border-white/5">
                  <span className="text-neutral-400 text-[10px] block">BATTERY SOH</span>
                  <span className="text-emerald-400 font-semibold text-sm">98.4% Nominal</span>
                </div>
              </div>
            </div>
          </motion.div>

          {/* CARD 4: Incident Intelligence (7 columns) */}
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.8, delay: 0.2 }}
            className="md:col-span-7 bg-white rounded-3xl p-7 sm:p-9 border border-black/6 light-card-shadow flex flex-col justify-between group hover:border-fleet-blue/30 transition-all duration-300"
          >
            <div>
              <div className="flex items-center justify-between mb-6">
                <div className="w-10 h-10 rounded-xl bg-fleet-blue/8 flex items-center justify-center text-fleet-blue">
                  <ShieldAlert className="w-5 h-5" />
                </div>
                <span className="text-xs font-mono text-neutral-400 uppercase">Capability // 04</span>
              </div>

              <h3 className="font-editorial text-2xl sm:text-4xl text-neutral-900 mb-3 tracking-tight">
                Incident Intelligence
              </h3>
              <p className="text-sm sm:text-base text-neutral-600 leading-relaxed mb-6 font-normal">
                Prioritise operational alerts and turn individual events into actionable incidents with automated triage recommendations.
              </p>
            </div>

            {/* Bespoke Interactive Product Illustration: Incident Queue */}
            <div className="mt-4 rounded-2xl bg-[#0F1014] p-5 text-white border border-black/5">
              <div className="flex items-center justify-between text-xs font-mono text-neutral-400 pb-3 border-b border-white/8 mb-3">
                <span>TRIAGE QUEUE (0 CRITICAL UNRESOLVED)</span>
                <span className="text-emerald-400">Auto-Resolved: 94%</span>
              </div>

              <div className="flex items-center justify-between p-3 rounded-lg bg-white/5 text-xs font-mono">
                <div className="flex items-center gap-3">
                  <span className="w-2 h-2 rounded-full bg-amber-400" />
                  <div>
                    <div className="text-white font-medium">INC-4088 // Inverter Harmonic Variance</div>
                    <div className="text-neutral-400 text-[11px]">Recommended: Cap peak acceleration 80%</div>
                  </div>
                </div>
                <span className="text-fleet-blue text-xs font-semibold px-2 py-1 rounded bg-fleet-blue/15">
                  Action Executed
                </span>
              </div>
            </div>
          </motion.div>

        </div>

      </div>
    </section>
  );
};
