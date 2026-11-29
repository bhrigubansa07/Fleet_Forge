import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  LayoutDashboard, 
  MapPin, 
  AlertOctagon, 
  Cpu, 
  Maximize2, 
  Search, 
  Bell, 
  SlidersHorizontal,
  ChevronRight,
  ShieldCheck,
  TrendingUp,
  Activity,
  Layers
} from 'lucide-react';
import { SIMULATED_VEHICLES, SIMULATED_INCIDENTS } from '../data/mockData';

export const InsideFleetForgeSection: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'command' | 'tracking' | 'incidents' | 'predictive'>('command');
  const [selectedVehicleId, setSelectedVehicleId] = useState<string>('FF-802');

  const selectedVehicle = SIMULATED_VEHICLES.find(v => v.id === selectedVehicleId) || SIMULATED_VEHICLES[0];

  return (
    <section 
      id="showcase-section"
      className="relative bg-white text-fleet-black pt-28 pb-36 px-6 sm:px-8 overflow-hidden"
    >
      {/* Background radial glow */}
      <div className="absolute top-1/3 left-1/2 -translate-x-1/2 w-[800px] h-[400px] bg-fleet-blue/4 rounded-full blur-[140px] pointer-events-none" />

      <div className="max-w-6xl mx-auto relative z-10">
        
        {/* Section Header */}
        <div className="text-center max-w-2xl mx-auto mb-16">
          <motion.div
            initial={{ opacity: 0, y: 15 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.6 }}
            className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-black/5 border border-black/8 text-neutral-600 text-xs font-mono uppercase tracking-widest mb-6"
          >
            <span>Product Showcase</span>
          </motion.div>

          <motion.h2
            initial={{ opacity: 0, y: 25 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.8 }}
            className="font-editorial text-4xl sm:text-6xl md:text-7xl leading-[1.05] tracking-editorial text-fleet-black mb-6"
          >
            One fleet.<br />
            <span className="italic font-normal text-neutral-600">A complete picture.</span>
          </motion.h2>

          <motion.p
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.8, delay: 0.15 }}
            className="text-base sm:text-lg text-neutral-600 font-normal leading-relaxed"
          >
            Every tool required to operate mission-critical fleets with mathematical certainty, unified in a cohesive workspace.
          </motion.p>
        </div>

        {/* Tab Switcher Pills */}
        <div className="flex items-center justify-center mb-10 overflow-x-auto pb-2">
          <div className="inline-flex p-1.5 rounded-full bg-[#F3F3F3] border border-black/5">
            <button
              onClick={() => setActiveTab('command')}
              className={`flex items-center gap-2 px-4 py-2 rounded-full text-xs font-medium transition-all ${
                activeTab === 'command'
                  ? 'bg-white text-fleet-blue shadow-sm font-semibold'
                  : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              <LayoutDashboard className="w-3.5 h-3.5" />
              <span>Command Center</span>
            </button>

            <button
              onClick={() => setActiveTab('tracking')}
              className={`flex items-center gap-2 px-4 py-2 rounded-full text-xs font-medium transition-all ${
                activeTab === 'tracking'
                  ? 'bg-white text-fleet-blue shadow-sm font-semibold'
                  : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              <MapPin className="w-3.5 h-3.5" />
              <span>Live Fleet Tracking</span>
            </button>

            <button
              onClick={() => setActiveTab('incidents')}
              className={`flex items-center gap-2 px-4 py-2 rounded-full text-xs font-medium transition-all ${
                activeTab === 'incidents'
                  ? 'bg-white text-fleet-blue shadow-sm font-semibold'
                  : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              <AlertOctagon className="w-3.5 h-3.5" />
              <span>Incident Center</span>
            </button>

            <button
              onClick={() => setActiveTab('predictive')}
              className={`flex items-center gap-2 px-4 py-2 rounded-full text-xs font-medium transition-all ${
                activeTab === 'predictive'
                  ? 'bg-white text-fleet-blue shadow-sm font-semibold'
                  : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              <Cpu className="w-3.5 h-3.5" />
              <span>Predictive Intelligence</span>
            </button>
          </div>
        </div>

        {/* Browser Mockup Window with Layered Depth & Perspective */}
        <motion.div
          initial={{ opacity: 0, y: 40 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
          className="relative rounded-3xl bg-[#0D0E12] border border-black/15 shadow-[0_30px_90px_-20px_rgba(0,0,0,0.35)] overflow-hidden"
        >
          {/* Browser Window Header Chrome */}
          <div className="h-12 bg-[#16171D] border-b border-white/8 px-4 flex items-center justify-between select-none">
            {/* Window control dots */}
            <div className="flex items-center gap-2">
              <span className="w-3 h-3 rounded-full bg-[#FF5F56]/80 block" />
              <span className="w-3 h-3 rounded-full bg-[#FFBD2E]/80 block" />
              <span className="w-3 h-3 rounded-full bg-[#27C93F]/80 block" />
            </div>

            {/* URL Bar */}
            <div className="flex items-center gap-2 px-4 py-1.5 rounded-lg bg-black/40 border border-white/5 text-[11px] font-mono text-neutral-400 w-80 sm:w-96 justify-center">
              <span className="text-emerald-400">🔒</span>
              <span>https://app.fleetforge.io/{activeTab}</span>
              <span className="text-neutral-500">• simulated-telemetry</span>
            </div>

            {/* Right icons */}
            <div className="flex items-center gap-3 text-neutral-400">
              <span className="w-2 h-2 rounded-full bg-fleet-blue animate-pulse" />
              <span className="text-[10px] font-mono text-neutral-400 hidden sm:inline">20 Hz</span>
            </div>
          </div>

          {/* Browser Window App Body */}
          <div className="p-4 sm:p-7 min-h-[520px] bg-[#0A0B0E] text-white">
            <AnimatePresence mode="wait">
              
              {/* TAB 1: Command Center */}
              {activeTab === 'command' && (
                <motion.div
                  key="command"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.3 }}
                  className="space-y-6"
                >
                  {/* Top metrics bar */}
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="p-4 rounded-xl bg-[#14151B] border border-white/6">
                      <div className="text-[10px] font-mono text-neutral-400 uppercase">Active Deployed Fleet</div>
                      <div className="text-2xl font-semibold text-white mt-1">4,280 <span className="text-xs font-normal text-emerald-400">+12%</span></div>
                      <div className="text-[10px] text-neutral-400 mt-1 font-mono">100% telemetry coverage</div>
                    </div>

                    <div className="p-4 rounded-xl bg-[#14151B] border border-white/6">
                      <div className="text-[10px] font-mono text-neutral-400 uppercase">Fleet Readiness Index</div>
                      <div className="text-2xl font-semibold text-emerald-400 mt-1">99.4%</div>
                      <div className="text-[10px] text-neutral-400 mt-1 font-mono">0 critical road stoppages</div>
                    </div>

                    <div className="p-4 rounded-xl bg-[#14151B] border border-white/6">
                      <div className="text-[10px] font-mono text-neutral-400 uppercase">Avg Signal Ingestion</div>
                      <div className="text-2xl font-semibold text-fleet-blue mt-1">14.2 ms</div>
                      <div className="text-[10px] text-neutral-400 mt-1 font-mono">Edge broker latency</div>
                    </div>

                    <div className="p-4 rounded-xl bg-[#14151B] border border-white/6">
                      <div className="text-[10px] font-mono text-neutral-400 uppercase">Active Triaged Alerts</div>
                      <div className="text-2xl font-semibold text-amber-400 mt-1">2 <span className="text-xs font-normal text-neutral-400">Pending</span></div>
                      <div className="text-[10px] text-neutral-400 mt-1 font-mono">1 auto-rerouted</div>
                    </div>
                  </div>

                  {/* Main Command Center split */}
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                    {/* Live fleet units table (7 cols) */}
                    <div className="lg:col-span-7 rounded-xl bg-[#14151B] border border-white/6 p-4">
                      <div className="flex items-center justify-between pb-3 border-b border-white/6 mb-3">
                        <span className="text-xs font-mono font-medium text-neutral-300 uppercase">Active Units Monitoring</span>
                        <span className="text-[11px] font-mono text-fleet-blue">Auto-Refresh 50ms</span>
                      </div>

                      <div className="space-y-2">
                        {SIMULATED_VEHICLES.map((v) => (
                          <div 
                            key={v.id}
                            onClick={() => setSelectedVehicleId(v.id)}
                            className={`p-3 rounded-lg border cursor-pointer transition-all flex items-center justify-between ${
                              selectedVehicleId === v.id
                                ? 'bg-fleet-blue/15 border-fleet-blue/40 text-white'
                                : 'bg-black/30 border-white/5 text-neutral-300 hover:bg-white/5'
                            }`}
                          >
                            <div className="flex items-center gap-3">
                              <span className={`w-2 h-2 rounded-full ${
                                v.status === 'optimal' ? 'bg-emerald-400' :
                                v.status === 'warning' ? 'bg-amber-400' : 'bg-rose-500 animate-ping'
                              }`} />
                              <div>
                                <div className="text-xs font-semibold font-mono">{v.id} • {v.name}</div>
                                <div className="text-[11px] text-neutral-400">{v.type}</div>
                              </div>
                            </div>

                            <div className="flex items-center gap-4 text-xs font-mono">
                              <span className="text-neutral-400">{v.speed} mph</span>
                              <span className={v.batterySoc > 70 ? 'text-emerald-400' : 'text-amber-400'}>
                                {v.batterySoc}% SOC
                              </span>
                              <span className="text-white font-medium">{v.eta}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Selected Vehicle Telemetry Card (5 cols) */}
                    <div className="lg:col-span-5 rounded-xl bg-gradient-to-b from-[#181A22] to-[#121319] border border-white/8 p-5 flex flex-col justify-between">
                      <div>
                        <div className="flex items-center justify-between pb-3 border-b border-white/6 mb-4">
                          <span className="text-xs font-mono text-neutral-400">TELEMETRY INSPECTOR</span>
                          <span className="text-xs font-mono font-bold text-fleet-blue">{selectedVehicle.id}</span>
                        </div>

                        <div className="text-base font-semibold text-white mb-1">{selectedVehicle.name}</div>
                        <div className="text-xs text-neutral-400 font-mono mb-4">VIN: {selectedVehicle.vin}</div>

                        <div className="grid grid-cols-2 gap-2 text-xs font-mono mb-4">
                          <div className="p-2.5 rounded bg-black/40 border border-white/5">
                            <span className="text-[10px] text-neutral-500 block">RANGE</span>
                            <span className="text-white font-semibold text-sm">{selectedVehicle.rangeKm} km</span>
                          </div>
                          <div className="p-2.5 rounded bg-black/40 border border-white/5">
                            <span className="text-[10px] text-neutral-500 block">TEMP</span>
                            <span className={selectedVehicle.tempCelsius > 40 ? 'text-rose-400 font-semibold text-sm' : 'text-emerald-400 font-semibold text-sm'}>
                              {selectedVehicle.tempCelsius}°C
                            </span>
                          </div>
                          <div className="p-2.5 rounded bg-black/40 border border-white/5">
                            <span className="text-[10px] text-neutral-500 block">TIRE PSI</span>
                            <span className="text-white font-semibold text-sm">{selectedVehicle.tirePressurePsi} PSI</span>
                          </div>
                          <div className="p-2.5 rounded bg-black/40 border border-white/5">
                            <span className="text-[10px] text-neutral-500 block">ANOMALY INDEX</span>
                            <span className={selectedVehicle.anomalyIndex > 0.4 ? 'text-rose-400 font-semibold text-sm' : 'text-emerald-400 font-semibold text-sm'}>
                              {selectedVehicle.anomalyIndex}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="p-3 rounded-lg bg-fleet-blue/10 border border-fleet-blue/20 text-xs text-fleet-blue font-mono flex items-center justify-between">
                        <span>CORRIDOR: {selectedVehicle.location.corridor}</span>
                        <span>PING: {selectedVehicle.lastPingMs}ms</span>
                      </div>
                    </div>
                  </div>
                </motion.div>
              )}

              {/* TAB 2: Live Fleet Tracking */}
              {activeTab === 'tracking' && (
                <motion.div
                  key="tracking"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.3 }}
                  className="space-y-4"
                >
                  <div className="relative h-96 w-full rounded-2xl bg-[#090A0D] border border-white/8 overflow-hidden flex items-center justify-center">
                    <div className="absolute inset-0 bg-grid-subtle-dark opacity-60" />
                    
                    {/* Simulated High-Res Tactical Map */}
                    <svg className="absolute inset-0 w-full h-full" viewBox="0 0 800 400" fill="none">
                      {/* Corridors */}
                      <path d="M 50 350 C 250 300, 450 150, 750 100" stroke="rgba(255,255,255,0.08)" strokeWidth="8" />
                      <path d="M 50 350 C 250 300, 450 150, 750 100" stroke="#1749ED" strokeWidth="2" strokeDasharray="8 6" />

                      <path d="M 120 50 C 250 180, 500 250, 720 360" stroke="rgba(255,255,255,0.08)" strokeWidth="6" />
                      <path d="M 120 50 C 250 180, 500 250, 720 360" stroke="#255BF7" strokeWidth="2" strokeDasharray="6 4" opacity="0.6" />

                      {/* Restricted Geo Zone */}
                      <polygon points="340,80 500,70 540,160 380,180" fill="rgba(239, 68, 68, 0.08)" stroke="#EF4444" strokeWidth="1" strokeDasharray="4 4" />
                      <text x="390" y="125" fill="#EF4444" fontSize="10" fontFamily="monospace">RESTRICTED ZONE Z-2</text>

                      {/* Vehicle Pins */}
                      <circle cx="280" cy="275" r="6" fill="#255BF7" />
                      <circle cx="280" cy="275" r="14" stroke="#255BF7" strokeWidth="1" opacity="0.5" className="animate-ping" />
                      <text x="295" y="280" fill="#FFFFFF" fontSize="11" fontFamily="monospace">FF-802 (62mph)</text>

                      <circle cx="610" cy="120" r="6" fill="#255BF7" />
                      <text x="625" y="125" fill="#FFFFFF" fontSize="11" fontFamily="monospace">FF-219 (68mph)</text>

                      <circle cx="480" cy="155" r="7" fill="#EF4444" />
                      <circle cx="480" cy="155" r="18" stroke="#EF4444" strokeWidth="1" opacity="0.6" className="animate-ping" />
                      <text x="495" y="165" fill="#F87171" fontSize="11" fontWeight="bold" fontFamily="monospace">FF-104 (CRITICAL DEVIATION)</text>
                    </svg>

                    <div className="absolute top-4 left-4 bg-black/80 backdrop-blur border border-white/10 rounded-xl p-3 text-xs font-mono">
                      <div className="text-neutral-400">SPATIAL TRACKING CADENCE</div>
                      <div className="text-white font-semibold mt-0.5">Sub-Meter Precision GPS // 20Hz</div>
                    </div>
                  </div>
                </motion.div>
              )}

              {/* TAB 3: Incident Center */}
              {activeTab === 'incidents' && (
                <motion.div
                  key="incidents"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.3 }}
                  className="space-y-4"
                >
                  <div className="space-y-3">
                    {SIMULATED_INCIDENTS.map((inc) => (
                      <div 
                        key={inc.id}
                        className="p-4 rounded-xl bg-[#14151B] border border-white/8 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-mono uppercase font-semibold ${
                              inc.severity === 'critical' ? 'bg-rose-500/20 text-rose-400 border border-rose-500/30' :
                              inc.severity === 'medium' ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30' :
                              'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                            }`}>
                              {inc.severity}
                            </span>
                            <span className="text-xs font-mono text-neutral-400">{inc.id} • Unit {inc.vehicleId}</span>
                            <span className="text-xs font-mono text-neutral-500">{inc.timestamp}</span>
                          </div>
                          <div className="text-sm font-medium text-white">{inc.title}</div>
                          <div className="text-xs text-neutral-400 font-mono">{inc.deltaMetric}</div>
                        </div>

                        <div className="sm:text-right">
                          <div className="text-[11px] font-mono text-emerald-400 bg-emerald-950/40 border border-emerald-500/20 px-3 py-1.5 rounded-lg inline-block">
                            {inc.recommendation}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </motion.div>
              )}

              {/* TAB 4: Predictive Intelligence */}
              {activeTab === 'predictive' && (
                <motion.div
                  key="predictive"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.3 }}
                  className="space-y-4"
                >
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="p-4 rounded-xl bg-[#14151B] border border-white/8">
                      <div className="text-xs font-mono text-neutral-400 mb-1">INVERTER THERMAL DRIFT</div>
                      <div className="text-2xl font-editorial text-rose-400">+14°C variance</div>
                      <p className="text-xs text-neutral-400 mt-2 font-mono">Estimated 32 hours before thermal derating.</p>
                    </div>

                    <div className="p-4 rounded-xl bg-[#14151B] border border-white/8">
                      <div className="text-xs font-mono text-neutral-400 mb-1">BRAKE PAD WEAR CURVE</div>
                      <div className="text-2xl font-editorial text-amber-400">380 km remaining</div>
                      <p className="text-xs text-neutral-400 mt-2 font-mono">Automated service ticket generated for Depot B.</p>
                    </div>

                    <div className="p-4 rounded-xl bg-[#14151B] border border-white/8">
                      <div className="text-xs font-mono text-neutral-400 mb-1">REGEN ENERGY RECAPTURE</div>
                      <div className="text-2xl font-editorial text-emerald-400">+18.2 kWh/100mi</div>
                      <p className="text-xs text-neutral-400 mt-2 font-mono">Optimal terrain-aware route profile applied.</p>
                    </div>
                  </div>
                </motion.div>
              )}

            </AnimatePresence>
          </div>
        </motion.div>

      </div>
    </section>
  );
};
