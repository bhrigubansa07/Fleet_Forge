import React from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, Activity, Radio, Shield, Sparkles, Navigation } from 'lucide-react';
import { ParticleWave } from './ParticleWave';

interface FinalCTASectionProps {
  onOpenDemo: () => void;
  onExplore: () => void;
}

export const FinalCTASection: React.FC<FinalCTASectionProps> = ({ onOpenDemo, onExplore }) => {
  return (
    <section 
      id="final-cta-section"
      className="relative bg-fleet-blue text-white pt-28 pb-32 px-6 sm:px-8 overflow-hidden"
    >
      {/* Background ambient particle wave effect */}
      <div className="absolute inset-0 pointer-events-none opacity-40">
        <ParticleWave type="ambient-blue" height="100%" particleCount={400} />
      </div>

      {/* Mobility vector grid / skyline line art */}
      <div className="absolute inset-0 pointer-events-none opacity-20 flex items-end">
        <svg className="w-full h-48 sm:h-64" viewBox="0 0 1200 240" fill="none" preserveAspectRatio="none">
          {/* Subtle architectural & mobility vectors */}
          <line x1="0" y1="200" x2="1200" y2="200" stroke="#FFFFFF" strokeWidth="1" />
          <line x1="0" y1="220" x2="1200" y2="220" stroke="#FFFFFF" strokeWidth="0.5" strokeDasharray="4 4" />
          
          {/* Skyline vertical silhouettes */}
          <path d="M 100 200 L 100 130 L 140 130 L 140 200" stroke="#FFFFFF" strokeWidth="1" />
          <path d="M 180 200 L 180 110 L 230 110 L 230 200" stroke="#FFFFFF" strokeWidth="1" />
          <path d="M 270 200 L 270 150 L 310 150 L 310 200" stroke="#FFFFFF" strokeWidth="1" />
          <path d="M 400 200 L 400 90 L 460 90 L 460 200" stroke="#FFFFFF" strokeWidth="1" />
          <path d="M 520 200 L 520 140 L 570 140 L 570 200" stroke="#FFFFFF" strokeWidth="1" />
          <path d="M 680 200 L 680 80 L 730 80 L 730 200" stroke="#FFFFFF" strokeWidth="1" />
          <path d="M 800 200 L 800 120 L 850 120 L 850 200" stroke="#FFFFFF" strokeWidth="1" />
          <path d="M 940 200 L 940 100 L 1000 100 L 1000 200" stroke="#FFFFFF" strokeWidth="1" />
          <path d="M 1060 200 L 1060 140 L 1110 140 L 1110 200" stroke="#FFFFFF" strokeWidth="1" />

          {/* Arcs connecting nodes across the city */}
          <path d="M 140 130 Q 285 40, 430 90" stroke="#FFFFFF" strokeWidth="1" strokeDasharray="3 3" opacity="0.6" />
          <path d="M 460 90 Q 585 20, 710 80" stroke="#FFFFFF" strokeWidth="1" strokeDasharray="3 3" opacity="0.6" />
          <path d="M 730 80 Q 865 30, 970 100" stroke="#FFFFFF" strokeWidth="1" strokeDasharray="3 3" opacity="0.6" />
        </svg>
      </div>

      {/* Floating telemetry markers */}
      <div className="absolute top-16 left-12 hidden lg:flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/10 backdrop-blur border border-white/20 text-xs font-mono">
        <Radio className="w-3.5 h-3.5 text-white animate-pulse" />
        <span>Telemetry Relay: Active</span>
      </div>

      <div className="absolute top-20 right-16 hidden lg:flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/10 backdrop-blur border border-white/20 text-xs font-mono">
        <Navigation className="w-3.5 h-3.5 text-white" />
        <span>Fleet Latency: 14ms</span>
      </div>

      <div className="max-w-4xl mx-auto text-center relative z-10">
        
        {/* Subtle pill */}
        <motion.div
          initial={{ opacity: 0, y: 15 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.6 }}
          className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-white/15 border border-white/25 text-white text-xs font-medium tracking-wide uppercase mb-8"
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>Intelligence in Motion</span>
        </motion.div>

        {/* Headline */}
        <motion.h2
          initial={{ opacity: 0, y: 25 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.8 }}
          className="font-editorial text-5xl sm:text-7xl md:text-8xl leading-[1.02] tracking-editorial text-white mb-8"
        >
          The future of fleet<br />
          <span className="italic font-normal">operations starts here.</span>
        </motion.h2>

        {/* Supporting text */}
        <motion.p
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.8, delay: 0.15 }}
          className="text-base sm:text-xl text-white/90 max-w-xl mx-auto font-normal leading-relaxed mb-12 tracking-tight"
        >
          Turn vehicle data into operational intelligence.
        </motion.p>

        {/* Dual CTAs */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.8, delay: 0.25 }}
          className="flex flex-col sm:flex-row items-center justify-center gap-4"
        >
          <button
            onClick={onOpenDemo}
            className="group w-full sm:w-auto px-9 py-4 rounded-full bg-white text-fleet-blue text-sm font-semibold tracking-wide hover:bg-neutral-100 transition-all duration-300 shadow-xl shadow-black/20 flex items-center justify-center gap-2"
          >
            <span>Enter FleetForge</span>
            <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
          </button>

          <button
            onClick={onExplore}
            className="w-full sm:w-auto px-8 py-4 rounded-full bg-black/20 hover:bg-black/30 border border-white/30 text-white text-sm font-medium tracking-wide transition-all duration-300 backdrop-blur"
          >
            Explore the platform
          </button>
        </motion.div>

        {/* Disclaimer Notice */}
        <motion.div
          initial={{ opacity: 0 }}
          whileInView={{ opacity: 1 }}
          viewport={{ once: true }}
          transition={{ duration: 0.8, delay: 0.4 }}
          className="mt-16 text-[11px] font-mono text-white/60 tracking-wider"
        >
          SIMULATED TELEMETRY PROTOTYPE • CONCEPT DEMO ONLY • NO REAL FLEET DATA INVOLVED
        </motion.div>

      </div>
    </section>
  );
};
