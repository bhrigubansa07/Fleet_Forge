import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Play, Pause, RefreshCw, AlertTriangle, CheckCircle, Zap, ShieldAlert, Radio, Battery, Gauge, Compass } from 'lucide-react';
import { SIMULATED_VEHICLES, SIMULATED_INCIDENTS } from '../data/mockData';
import { Vehicle } from '../types';

interface InteractiveDemoModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const InteractiveDemoModal: React.FC<InteractiveDemoModalProps> = ({ isOpen, onClose }) => {
  const [vehicles, setVehicles] = useState<Vehicle[]>(SIMULATED_VEHICLES);
  const [selectedVehicle, setSelectedVehicle] = useState<Vehicle>(SIMULATED_VEHICLES[0]);
  const [isSimulating, setIsSimulating] = useState<boolean>(true);
  const [ticker, setTicker] = useState<number>(0);

  // Simulated live telemetry tick
  useEffect(() => {
    if (!isOpen || !isSimulating) return;

    const interval = setInterval(() => {
      setTicker((t) => t + 1);
      setVehicles((prev) =>
        prev.map((v) => {
          // Add small jitter to simulate dynamic real-time CAN-bus fluctuations
          const speedJitter = (Math.random() - 0.5) * 1.5;
          const tempJitter = (Math.random() - 0.5) * 0.2;
          const newSpeed = Math.max(20, Math.min(85, Math.round((v.speed + speedJitter) * 10) / 10));
          const newTemp = Math.round((v.tempCelsius + tempJitter) * 10) / 10;
          return {
            ...v,
            speed: newSpeed,
            tempCelsius: newTemp,
            lastPingMs: Math.floor(10 + Math.random() * 8)
          };
        })
      );
    }, 1200);

    return () => clearInterval(interval);
  }, [isOpen, isSimulating]);

  // Keep selectedVehicle in sync
  useEffect(() => {
    const updated = vehicles.find((v) => v.id === selectedVehicle.id);
    if (updated) setSelectedVehicle(updated);
  }, [vehicles, selectedVehicle.id]);

  if (!isOpen) return null;

  const triggerSimulatedAnomaly = () => {
    setVehicles((prev) =>
      prev.map((v) => {
        if (v.id === selectedVehicle.id) {
          return {
            ...v,
            status: 'critical',
            anomalyIndex: 0.94,
            tempCelsius: 48.2,
            speed: 38
          };
        }
        return v;
      })
    );
  };

  const resetSimulation = () => {
    setVehicles(SIMULATED_VEHICLES);
    const first = SIMULATED_VEHICLES[0];
    setSelectedVehicle(first);
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 overflow-y-auto">
        {/* Backdrop */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 bg-black/80 backdrop-blur-md"
        />

        {/* Modal Window */}
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 20 }}
          transition={{ duration: 0.3 }}
          className="relative w-full max-w-5xl rounded-3xl bg-[#0F1015] border border-white/10 text-white shadow-2xl overflow-hidden z-10 my-auto"
        >
          {/* Header Bar */}
          <div className="h-14 bg-[#16171E] border-b border-white/10 px-6 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-full bg-rose-500/80" />
                <span className="w-3 h-3 rounded-full bg-amber-500/80" />
                <span className="w-3 h-3 rounded-full bg-emerald-500/80" />
              </div>
              <span className="text-xs font-mono text-neutral-400 border-l border-white/10 pl-3">
                FleetForge Interactive Simulator v2.4
              </span>
            </div>

            <div className="flex items-center gap-3">
              <button
                onClick={() => setIsSimulating(!isSimulating)}
                className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/5 hover:bg-white/10 text-xs font-mono text-neutral-300 border border-white/10"
              >
                {isSimulating ? <Pause className="w-3 h-3 text-amber-400" /> : <Play className="w-3 h-3 text-emerald-400" />}
                <span>{isSimulating ? 'Pause Stream' : 'Resume'}</span>
              </button>

              <button
                onClick={resetSimulation}
                className="p-1.5 rounded-full bg-white/5 hover:bg-white/10 text-neutral-400 hover:text-white"
                title="Reset simulation data"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>

              <button
                onClick={onClose}
                className="p-1.5 rounded-full bg-white/5 hover:bg-white/10 text-neutral-400 hover:text-white"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Modal Content */}
          <div className="p-6 sm:p-8 space-y-6">
            
            {/* Top Info Banner */}
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-4 rounded-2xl bg-fleet-blue/10 border border-fleet-blue/25">
              <div className="flex items-center gap-3">
                <Radio className="w-4 h-4 text-fleet-blue animate-pulse" />
                <div className="text-xs font-mono">
                  <span className="text-white font-semibold">LIVE EDGE INGESTION PROTOCOL ACTIVE</span>
                  <span className="text-neutral-400 ml-2">• 5 units connected • Latency {selectedVehicle.lastPingMs}ms</span>
                </div>
              </div>

              <button
                onClick={triggerSimulatedAnomaly}
                className="px-3.5 py-1.5 rounded-full bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-300 text-xs font-mono flex items-center gap-2 transition-colors"
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>Inject Anomaly into {selectedVehicle.id}</span>
              </button>
            </div>

            {/* Split View: Vehicle List & Telemetry Detail */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              
              {/* Vehicle List (5 cols) */}
              <div className="lg:col-span-5 space-y-2">
                <div className="text-xs font-mono text-neutral-400 uppercase tracking-wider mb-2">
                  Select Vehicle Unit
                </div>

                {vehicles.map((v) => (
                  <div
                    key={v.id}
                    onClick={() => setSelectedVehicle(v)}
                    className={`p-3.5 rounded-xl border cursor-pointer transition-all ${
                      selectedVehicle.id === v.id
                        ? 'bg-fleet-blue/20 border-fleet-blue text-white shadow-md'
                        : 'bg-[#14151B] border-white/5 text-neutral-300 hover:bg-white/5'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1.5">
                      <div className="flex items-center gap-2">
                        <span className={`w-2.5 h-2.5 rounded-full ${
                          v.status === 'optimal' ? 'bg-emerald-400' :
                          v.status === 'warning' ? 'bg-amber-400' : 'bg-rose-500 animate-ping'
                        }`} />
                        <span className="font-mono font-semibold text-sm">{v.id}</span>
                      </div>
                      <span className={`text-[10px] font-mono uppercase px-2 py-0.5 rounded ${
                        v.status === 'optimal' ? 'bg-emerald-950 text-emerald-400 border border-emerald-500/20' :
                        v.status === 'warning' ? 'bg-amber-950 text-amber-400 border border-amber-500/20' :
                        'bg-rose-950 text-rose-400 border border-rose-500/20 font-bold'
                      }`}>
                        {v.status}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-xs font-mono text-neutral-400">
                      <span>{v.name}</span>
                      <span className="text-white font-medium">{v.speed} mph</span>
                    </div>
                  </div>
                ))}
              </div>

              {/* Telemetry Detail Console (7 cols) */}
              <div className="lg:col-span-7 rounded-2xl bg-[#14151B] border border-white/8 p-6 space-y-5">
                <div className="flex items-center justify-between pb-3 border-b border-white/8">
                  <div>
                    <div className="text-xs font-mono text-neutral-400 uppercase">TELEMETRY STREAM</div>
                    <div className="text-lg font-semibold text-white mt-0.5">{selectedVehicle.name} ({selectedVehicle.id})</div>
                  </div>
                  <div className="text-right font-mono text-xs">
                    <span className="text-neutral-500 block">VIN</span>
                    <span className="text-neutral-300">{selectedVehicle.vin}</span>
                  </div>
                </div>

                {/* 4 Metric Badges */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="p-3 rounded-xl bg-black/40 border border-white/5">
                    <div className="flex items-center gap-1.5 text-neutral-400 text-xs font-mono mb-1">
                      <Gauge className="w-3.5 h-3.5 text-fleet-blue" />
                      <span>SPEED</span>
                    </div>
                    <div className="text-xl font-bold font-mono text-white">{selectedVehicle.speed} <span className="text-xs font-normal text-neutral-500">mph</span></div>
                  </div>

                  <div className="p-3 rounded-xl bg-black/40 border border-white/5">
                    <div className="flex items-center gap-1.5 text-neutral-400 text-xs font-mono mb-1">
                      <Battery className="w-3.5 h-3.5 text-emerald-400" />
                      <span>BATTERY</span>
                    </div>
                    <div className="text-xl font-bold font-mono text-emerald-400">{selectedVehicle.batterySoc}%</div>
                  </div>

                  <div className="p-3 rounded-xl bg-black/40 border border-white/5">
                    <div className="flex items-center gap-1.5 text-neutral-400 text-xs font-mono mb-1">
                      <Zap className="w-3.5 h-3.5 text-amber-400" />
                      <span>INVERTER</span>
                    </div>
                    <div className={`text-xl font-bold font-mono ${selectedVehicle.tempCelsius > 42 ? 'text-rose-400' : 'text-white'}`}>
                      {selectedVehicle.tempCelsius}°C
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-black/40 border border-white/5">
                    <div className="flex items-center gap-1.5 text-neutral-400 text-xs font-mono mb-1">
                      <Compass className="w-3.5 h-3.5 text-fleet-blue" />
                      <span>ANOMALY</span>
                    </div>
                    <div className={`text-xl font-bold font-mono ${selectedVehicle.anomalyIndex > 0.4 ? 'text-rose-400' : 'text-emerald-400'}`}>
                      {selectedVehicle.anomalyIndex}
                    </div>
                  </div>
                </div>

                {/* Corridor & Mitigation Status */}
                <div className="p-4 rounded-xl bg-black/50 border border-white/5 space-y-2 text-xs font-mono">
                  <div className="flex items-center justify-between text-neutral-300">
                    <span className="text-neutral-500">CORRIDOR / ROUTE:</span>
                    <span className="text-white">{selectedVehicle.location.corridor}</span>
                  </div>
                  <div className="flex items-center justify-between text-neutral-300">
                    <span className="text-neutral-500">ROUTE COMPLETION:</span>
                    <span className="text-fleet-blue font-semibold">{selectedVehicle.routeProgress}%</span>
                  </div>
                  <div className="flex items-center justify-between text-neutral-300">
                    <span className="text-neutral-500">ESTIMATED TIME OF ARRIVAL:</span>
                    <span className="text-white">{selectedVehicle.eta}</span>
                  </div>
                </div>

                {selectedVehicle.status === 'critical' && (
                  <div className="p-3.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-300 font-mono">
                    <strong>CRITICAL ALERT ACTIVE:</strong> Unit experiencing anomalous thermal gradient and route divergence. Automated reroute runbook dispatched to driver terminal.
                  </div>
                )}
              </div>

            </div>

          </div>

          {/* Modal Footer Note */}
          <div className="bg-[#121319] border-t border-white/5 px-6 py-3 text-center text-[11px] font-mono text-neutral-500">
            FLEETFORGE PRODUCT CONCEPT DEMONSTRATION • SIMULATED DATA ONLY
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
