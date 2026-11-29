import React, { useState, useEffect } from 'react';
import Lenis from 'lenis';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { Navbar } from './components/Navbar';
import { HeroSection } from './components/HeroSection';
import { ParticleWave } from './components/ParticleWave';
import { TruckJourneySection } from './components/TruckJourneySection';
import { IntelligenceEngineSection } from './components/IntelligenceEngineSection';
import { CapabilitiesSection } from './components/CapabilitiesSection';
import { InsideFleetForgeSection } from './components/InsideFleetForgeSection';
import { SolutionsSection } from './components/SolutionsSection';
import { FinalCTASection } from './components/FinalCTASection';
import { Footer } from './components/Footer';
import { InteractiveDemoModal } from './components/InteractiveDemoModal';
import { DashboardPage } from './components/DashboardPage';

export const App: React.FC = () => {
  // Default directly to Operations Dashboard as requested
  const [currentView, setCurrentView] = useState<'dashboard' | 'landing'>('dashboard');
  const [isDemoModalOpen, setIsDemoModalOpen] = useState<boolean>(false);

  // Sync hash routing if user enters #landing or #dashboard
  useEffect(() => {
    const handleHash = () => {
      if (window.location.hash === '#landing') {
        setCurrentView('landing');
      } else if (window.location.hash === '#dashboard') {
        setCurrentView('dashboard');
      }
    };
    handleHash();
    window.addEventListener('hashchange', handleHash);
    return () => window.removeEventListener('hashchange', handleHash);
  }, []);

  // Smooth Lenis scrolling for landing view
  useEffect(() => {
    if (currentView !== 'landing') return;

    const lenis = new Lenis({
      duration: 1.2,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      orientation: 'vertical',
      smoothWheel: true,
    });

    lenis.on('scroll', ScrollTrigger.update);

    const updateTicker = (time: number) => {
      lenis.raf(time * 1000);
    };

    gsap.ticker.add(updateTicker);
    gsap.ticker.lagSmoothing(0);

    return () => {
      gsap.ticker.remove(updateTicker);
      lenis.destroy();
    };
  }, [currentView]);

  const scrollToCapabilities = () => {
    const el = document.getElementById('capabilities-section');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <div className="relative min-h-screen bg-white text-fleet-black font-sans selection:bg-fleet-blue selection:text-white">
      
      {/* Only show view switcher if hash is #landing or in landing mode */}
      {currentView === 'landing' && (
        <aside aria-label="View Switcher" className="fixed top-3 sm:top-4 right-3 sm:right-6 z-50 flex items-center gap-1 bg-white/95 backdrop-blur-md border border-neutral-300/80 rounded-full p-1 shadow-lg shadow-black/10 text-[11px] font-mono select-none">
          <button
            onClick={() => {
              setCurrentView('dashboard');
              window.location.hash = 'dashboard';
            }}
            className="px-3 py-1 rounded-full text-neutral-500 hover:text-neutral-900 cursor-pointer"
          >
            Live Dashboard
          </button>
          <button
            onClick={() => {
              setCurrentView('landing');
              window.location.hash = 'landing';
            }}
            className="px-3 py-1 rounded-full bg-[#111113] text-white font-bold shadow-sm cursor-pointer"
          >
            Landing Page
          </button>
        </aside>
      )}

      {currentView === 'dashboard' ? (
        /* ================================================================
           DASHBOARD VIEW (Crystal Clear 1:1 Reference Match)
           ================================================================ */
        <DashboardPage onBackToLanding={() => setCurrentView('landing')} />
      ) : (
        /* ================================================================
           MARKETING LANDING VIEW
           ================================================================ */
        <>
          {/* Dynamic Header Navigation */}
          <Navbar onOpenDemo={() => setCurrentView('dashboard')} />

          <main>
            {/* 1. HERO SECTION (Pure White) */}
            <HeroSection 
              onExplore={scrollToCapabilities}
              onOpenDemo={() => setCurrentView('dashboard')}
            />

            {/* 2. CINEMATIC 3D TRUCK JOURNEY */}
            <TruckJourneySection />

            {/* 4. THE INTELLIGENCE ENGINE (Deep Black #111111) */}
            <IntelligenceEngineSection />

            {/* 5. BLUE PARTICLE TRANSITION */}
            <section aria-label="Particle Transition into Soft Grey" className="relative w-full">
              <ParticleWave 
                type="black-to-grey"
                height="340px"
                particleCount={850}
              />
            </section>

            {/* 6. PLATFORM CAPABILITIES */}
            <CapabilitiesSection />

            {/* 7. INSIDE FLEETFORGE */}
            <InsideFleetForgeSection />

            {/* 8. SOLUTIONS */}
            <SolutionsSection />

            {/* 9. FINAL CTA */}
            <FinalCTASection 
              onOpenDemo={() => setCurrentView('dashboard')}
              onExplore={scrollToCapabilities}
            />
          </main>

          {/* 10. MINIMAL EDITORIAL FOOTER */}
          <Footer onOpenDemo={() => setCurrentView('dashboard')} />

          {/* Interactive Demo Command Center Modal */}
          <InteractiveDemoModal 
            isOpen={isDemoModalOpen}
            onClose={() => setIsDemoModalOpen(false)}
          />
        </>
      )}
    </div>
  );
};

export default App;
