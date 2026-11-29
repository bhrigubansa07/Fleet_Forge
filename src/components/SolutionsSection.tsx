import React from 'react';
import { motion } from 'framer-motion';
import { Truck, Bus, Car, ArrowUpRight, Zap, Shield, Clock } from 'lucide-react';

export const SolutionsSection: React.FC = () => {
  const solutions = [
    {
      id: '01',
      title: 'Logistics & Last-Mile Fleets',
      category: 'High-Density Urban Operations',
      icon: Truck,
      description: 'Continuous route fidelity, dynamic urban geofencing, and battery state-of-charge predictions to prevent missed delivery windows across tight metropolitan corridors.',
      features: [
        'Dynamic curb-space dwell time optimization',
        'Multi-stop thermal & battery endurance forecasting',
        'Automatic detour dispatch for road closures'
      ],
      metric: '0.992',
      metricLabel: 'On-Time Corridor Compliance'
    },
    {
      id: '02',
      title: 'Commercial Transportation',
      category: 'Intercity Heavy Freight & Coaches',
      icon: Bus,
      description: 'Long-haul stability, CAN-bus powertrain stress analytics, and driver shift safety monitoring across interstate transport corridors with variable grade topographies.',
      features: [
        'Topographic powertrain power curve management',
        'Predictive brake wear and tire pressure heat warnings',
        'Autonomous regulatory hours-of-service alignment'
      ],
      metric: '18ms',
      metricLabel: 'Corridor Telemetry Resolution'
    },
    {
      id: '03',
      title: 'Connected EV & Autonomous Operations',
      category: 'Next-Gen Mobility Platforms',
      icon: Car,
      description: 'Deep firmware telemetry, high-voltage battery cell delta tracking, and sensor calibration assurance for autonomous and electrified enterprise fleets.',
      features: [
        'Sub-millivolt cell voltage variance detection',
        'Hardware sensor degradation early-warning flags',
        'Edge telemetry compression with cryptographic verification'
      ],
      metric: '100%',
      metricLabel: 'Auditability of Critical Events'
    }
  ];

  return (
    <section 
      id="solutions-section"
      className="relative bg-white text-fleet-black pt-28 pb-32 px-6 sm:px-8 border-t border-black/5"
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
            <span>Target Deployments</span>
          </motion.div>

          <motion.h2
            initial={{ opacity: 0, y: 25 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.8 }}
            className="font-editorial text-4xl sm:text-6xl md:text-7xl leading-[1.05] tracking-editorial text-fleet-black mb-6"
          >
            Built for the realities<br />
            <span className="italic font-normal text-neutral-600">of mobility.</span>
          </motion.h2>

          <motion.p
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.8, delay: 0.15 }}
            className="text-base sm:text-lg text-neutral-600 font-normal leading-relaxed"
          >
            Architected specifically for high-stakes operational fleets where downtime is intolerable and precision is paramount.
          </motion.p>
        </div>

        {/* 3 Spacious Editorial Use Case Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          {solutions.map((item, idx) => {
            const Icon = item.icon;
            return (
              <motion.div
                key={item.id}
                initial={{ opacity: 0, y: 30 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.8, delay: idx * 0.12 }}
                className="rounded-3xl bg-[#F9F9FA] border border-black/6 p-7 sm:p-8 flex flex-col justify-between hover:shadow-xl hover:border-fleet-blue/30 transition-all duration-300 group"
              >
                <div>
                  <div className="flex items-center justify-between mb-8">
                    <div className="w-12 h-12 rounded-2xl bg-white border border-black/6 flex items-center justify-center text-fleet-blue group-hover:bg-fleet-blue group-hover:text-white transition-all duration-300 shadow-sm">
                      <Icon className="w-5 h-5" />
                    </div>
                    <span className="text-xs font-mono text-neutral-400 uppercase tracking-widest">
                      {item.id}
                    </span>
                  </div>

                  <div className="text-[11px] font-mono text-fleet-blue uppercase tracking-wider mb-2 font-medium">
                    {item.category}
                  </div>

                  <h3 className="font-editorial text-2xl sm:text-3xl text-neutral-900 mb-4 tracking-tight leading-snug">
                    {item.title}
                  </h3>

                  <p className="text-xs sm:text-sm text-neutral-600 leading-relaxed mb-8 font-normal">
                    {item.description}
                  </p>

                  <div className="space-y-2.5 mb-8">
                    {item.features.map((feat, fIdx) => (
                      <div key={fIdx} className="flex items-start gap-2 text-xs text-neutral-700">
                        <span className="text-fleet-blue font-bold">―</span>
                        <span>{feat}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="pt-6 border-t border-black/6 flex items-end justify-between font-mono">
                  <div>
                    <div className="text-[10px] text-neutral-500 uppercase">{item.metricLabel}</div>
                    <div className="text-xl font-bold text-neutral-900 mt-0.5">{item.metric}</div>
                  </div>
                  <span className="text-xs text-fleet-blue group-hover:translate-x-1 transition-transform inline-flex items-center gap-1">
                    Concept Model <ArrowUpRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </motion.div>
            );
          })}
        </div>

      </div>
    </section>
  );
};
