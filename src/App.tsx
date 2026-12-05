import React, { useState, useEffect, Suspense, lazy } from 'react';
import Lenis from 'lenis';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { Navbar } from './components/Navbar';
import { HeroSection } from './components/HeroSection';

const ParticleWave = lazy(() => import('./components/ParticleWave').then((m) => ({ default: m.ParticleWave })));
const TruckJourneySection = lazy(() => import('./components/TruckJourneySection').then((m) => ({ default: m.TruckJourneySection })));
const IntelligenceEngineSection = lazy(() => import('./components/IntelligenceEngineSection').then((m) => ({ default: m.IntelligenceEngineSection })));
const CapabilitiesSection = lazy(() => import('./components/CapabilitiesSection').then((m) => ({ default: m.CapabilitiesSection })));
const InsideFleetForgeSection = lazy(() => import('./components/InsideFleetForgeSection').then((m) => ({ default: m.InsideFleetForgeSection })));
const SolutionsSection = lazy(() => import('./components/SolutionsSection').then((m) => ({ default: m.SolutionsSection })));
const FinalCTASection = lazy(() => import('./components/FinalCTASection').then((m) => ({ default: m.FinalCTASection })));
const Footer = lazy(() => import('./components/Footer').then((m) => ({ default: m.Footer })));
const InteractiveDemoModal = lazy(() => import('./components/InteractiveDemoModal').then((m) => ({ default: m.InteractiveDemoModal })));
const DashboardPage = lazy(() => import('./components/DashboardPage').then((m) => ({ default: m.DashboardPage })));

export const App: React.FC = () => {
  // Default to Marketing Landing Page first; #dashboard or Enter FleetForge opens Dashboard
  const [currentView, setCurrentView] = useState<'dashboard' | 'landing'>(() =>
    typeof window !== 'undefined' && window.location.hash === '#dashboard' ? 'dashboard' : 'landing'
  );
  const [isDemoModalOpen, setIsDemoModalOpen] = useState<boolean>(false);
  const [mountBelowFold, setMountBelowFold] = useState<boolean>(false);

  // Defer below-the-fold sections until after Hero first paint (or immediate scroll)
  useEffect(() => {
    if (currentView !== 'landing' || mountBelowFold) return;
    const enable = () => setMountBelowFold(true);
    const timer = setTimeout(enable, 150);
    window.addEventListener('scroll', enable, { once: true, passive: true });
    window.addEventListener('wheel', enable, { once: true, passive: true });
    window.addEventListener('touchstart', enable, { once: true, passive: true });
    return () => {
      clearTimeout(timer);
      window.removeEventListener('scroll', enable);
      window.removeEventListener('wheel', enable);
      window.removeEventListener('touchstart', enable);
    };
  }, [currentView, mountBelowFold]);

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
        <Suspense
          fallback={
            <div className="min-h-screen bg-white flex items-center justify-center text-xs font-mono text-neutral-400">
              Loading FleetForge Operations...
            </div>
          }
        >
          <DashboardPage
            onBackToLanding={() => {
              setCurrentView('landing');
              window.location.hash = 'landing';
            }}
          />
        </Suspense>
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

            {mountBelowFold && (
              <Suspense fallback={null}>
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
                  onOpenDemo={enterDashboard}
                  onExplore={scrollToCapabilities}
                />
              </Suspense>
            )}
          </main>

          {mountBelowFold && (
            <Suspense fallback={null}>
              {/* 10. MINIMAL EDITORIAL FOOTER */}
              <Footer onOpenDemo={enterDashboard} />

              {/* Interactive Demo Command Center Modal */}
              <InteractiveDemoModal 
                isOpen={isDemoModalOpen}
                onClose={() => setIsDemoModalOpen(false)}
              />
            </Suspense>
          )}
        </>
      )}
    </div>
  );
};

export default App;
