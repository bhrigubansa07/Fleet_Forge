import React, { useMemo, useState, useEffect, Suspense, lazy } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, ChevronDown } from 'lucide-react';

import 'antigravity-particle/medusae.css';

const LazyMedusae = lazy(() =>
  import('antigravity-particle').then((m) => ({ default: m.Medusae }))
);

interface HeroSectionProps {
  onExplore: () => void;
  onOpenDemo: () => void;
}

export const HeroSection: React.FC<HeroSectionProps> = ({ onExplore, onOpenDemo }) => {
  const [showParticles, setShowParticles] = useState(false);

  useEffect(() => {
    // Defer WebGL Three.js particle swarm until after initial Hero paint
    const w = window as unknown as { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };
    if (w.requestIdleCallback) {
      const id = w.requestIdleCallback(() => setShowParticles(true), { timeout: 350 });
      return () => w.cancelIdleCallback?.(id);
    }
    const timer = setTimeout(() => setShowParticles(true), 200);
    return () => clearTimeout(timer);
  }, []);

  // Medusae WebGL Jellyfish Swarm configuration matching FleetForge's brand & white theme
  const medusaeConfig = useMemo(() => ({
    background: {
      color: "transparent",
    },
    cursor: {
      radius: 0.08,
      strength: 3.2,
      dragFactor: 0.02,
    },
    halo: {
      radiusBase: 2.3,
      radiusAmplitude: 0.45,
      shapeAmplitude: 0.8,
      rimWidth: 1.6,
      outerOscFrequency: 2.4,
      outerOscAmplitude: 0.65,
      outerOscJitterStrength: 0.02,
      scaleX: 1.25,
      scaleY: 0.95,
    },
    particles: {
      baseSize: 0.001,          // Keeps dormant particles virtually invisible on white background
      activeSize: 0.046,        // Vibrant elongated dash particles when stimulated
      blobScaleX: 1.25,         // Elongated dash length
      blobScaleY: 0.55,         // Elongated dash thickness
      rotationSpeed: 0.14,
      rotationJitter: 0.22,
      cursorFollowStrength: 1.05,
      oscillationFactor: 1.15,
      colorBase: "#FFFFFF",     // White base so dormant particles dissolve into background
      colorOne: "#1749ED",      // FleetForge Electric Blue
      colorTwo: "#EC4899",      // Vibrant Coral / Pink
      colorThree: "#FBBC04",    // Google Yellow / Golden Orange
    },
  }), []);

  return (
    <section className="relative min-h-screen bg-white text-fleet-black flex flex-col justify-between pt-32 pb-16 px-6 sm:px-8 overflow-hidden">
      {/* Google Antigravity WebGL Medusae Particle Swarm (lazy-loaded after first paint) */}
      <div className="absolute inset-0 z-0 pointer-events-none select-none overflow-hidden" aria-hidden="true">
        {showParticles && (
          <Suspense fallback={null}>
            <LazyMedusae config={medusaeConfig} className="w-full h-full" />
          </Suspense>
        )}
      </div>

      {/* Center Content: Headline & Storytelling */}
      <div className="max-w-4xl mx-auto my-auto text-center z-10 flex flex-col items-center">
        {/* Large Editorial Serif Headline */}
        <motion.h1
          initial={{ opacity: 0, y: 25 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
          className="font-editorial text-5xl sm:text-7xl md:text-8xl lg:text-[92px] leading-[1.02] tracking-editorial text-fleet-black text-center mb-7"
        >
          Every vehicle.<br />
          Every moment.<br />
          <span className="italic font-normal">One intelligent fleet.</span>
        </motion.h1>

        {/* Supporting text */}
        <motion.p
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8, delay: 0.15, ease: [0.16, 1, 0.3, 1] }}
          className="text-base sm:text-lg md:text-xl text-neutral-600 max-w-xl mx-auto font-normal leading-relaxed mb-10 tracking-tight"
        >
          Real-time visibility. Predictive intelligence. Smarter fleet operations.
        </motion.p>

        {/* CTAs */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8, delay: 0.25 }}
          className="flex flex-col sm:flex-row items-center gap-4 w-full sm:w-auto"
        >
          <button
            onClick={onExplore}
            className="w-full sm:w-auto px-8 py-3.5 rounded-full bg-fleet-black text-white text-sm font-medium tracking-wide hover:bg-neutral-800 transition-all duration-300 shadow-sm hover:shadow-md"
          >
            Explore the platform
          </button>

          <button
            onClick={onOpenDemo}
            className="group w-full sm:w-auto px-8 py-3.5 rounded-full bg-[#6C3BFF] text-white text-sm font-medium tracking-wide hover:bg-[#5828E8] transition-all duration-300 shadow-sm hover:shadow-lg hover:shadow-[#6C3BFF]/25 flex items-center justify-center gap-2 cursor-pointer"
          >
            <span>Enter FleetForge</span>
            <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
          </button>
        </motion.div>
      </div>

      {/* Visual Indication that Page Continues Below */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.8, delay: 0.5 }}
        className="w-full flex flex-col items-center justify-center pt-8 cursor-pointer select-none z-10"
        onClick={onExplore}
      >
        <span className="text-[11px] uppercase tracking-widest text-neutral-400 font-medium mb-1">
          Scroll to explore
        </span>
        <ChevronDown className="w-4 h-4 text-fleet-blue animate-bounce" />
      </motion.div>
    </section>
  );
};
