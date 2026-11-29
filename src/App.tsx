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
  // Default to Marketing Landing Page first; #dashboard or Enter FleetForge opens Dashboard
  const [currentView, setCurrentView] = useState<'dashboard' | 'landing'>(() =>
    typeof window !== 'undefined' && window.location.hash === '#dashboard' ? 'dashboard' : 'landing'
  );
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

  const enterDashboard = () => {
    setCurrentView('dashboard');
    window.location.hash = 'dashboard';
  };

  return (
    <div className="relative min-h-screen bg-white text-fleet-black font-sans selection:bg-[#6C3BFF] selection:text-white">
      {currentView === 'dashboard' ? (
        /* ================================================================
           DASHBOARD VIEW (Crystal Clear 1:1 Reference Match)
           ================================================================ */
        <DashboardPage
          onBackToLanding={() => {
            setCurrentView('landing');
            window.location.hash = 'landing';
          }}
        />
      ) : (
        /* ================================================================
           MARKETING LANDING VIEW
           ================================================================ */
        <>
          {/* Dynamic Header Navigation */}
          <Navbar onOpenDemo={enterDashboard} />

          <main>
            {/* 1. HERO SECTION (Pure White) */}
            <HeroSection 
              onExplore={scrollToCapabilities}
              onOpenDemo={enterDashboard}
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
