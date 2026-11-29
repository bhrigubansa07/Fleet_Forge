import React, { useState, useEffect } from 'react';
import { ArrowRight, Menu, X, Activity } from 'lucide-react';

interface NavbarProps {
  onOpenDemo: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({ onOpenDemo }) => {
  const [scrolled, setScrolled] = useState(false);
  const [themeMode, setThemeMode] = useState<'light' | 'dark' | 'blue'>('light');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      const scrollY = window.scrollY;
      setScrolled(scrollY > 20);

      // Section theme detector based on element positions
      const darkSection = document.getElementById('problem-section');
      const engineSection = document.getElementById('engine-section');
      const lightSection = document.getElementById('capabilities-section');
      const showcaseSection = document.getElementById('showcase-section');
      const solutionsSection = document.getElementById('solutions-section');
      const ctaSection = document.getElementById('final-cta-section');

      const navHeight = 80;

      if (ctaSection && ctaSection.getBoundingClientRect().top <= navHeight) {
        setThemeMode('blue');
      } else if (
        (solutionsSection && solutionsSection.getBoundingClientRect().top <= navHeight) ||
        (showcaseSection && showcaseSection.getBoundingClientRect().top <= navHeight) ||
        (lightSection && lightSection.getBoundingClientRect().top <= navHeight)
      ) {
        setThemeMode('light');
      } else if (
        (darkSection && darkSection.getBoundingClientRect().top <= -140) ||
        (engineSection && engineSection.getBoundingClientRect().top <= navHeight)
      ) {
        setThemeMode('dark');
      } else {
        setThemeMode('light');
      }
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    handleScroll();
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const isDark = themeMode === 'dark';
  const isBlue = themeMode === 'blue';

  return (
    <>
      <header
        className={`fixed top-0 left-0 right-0 z-50 transition-all duration-500 ${
          scrolled
            ? isBlue
              ? 'bg-[#1749ED]/90 backdrop-blur-md border-b border-white/15 py-3.5 shadow-lg shadow-black/10'
              : isDark
              ? 'bg-[#111111]/85 backdrop-blur-md border-b border-white/10 py-3.5 shadow-xl shadow-black/40'
              : 'bg-white/85 backdrop-blur-md border-b border-black/5 py-3.5 shadow-sm'
            : 'bg-transparent py-5 border-b border-transparent'
        }`}
      >
        <div className="max-w-7xl mx-auto px-6 sm:px-8 flex items-center justify-between">
          {/* Left: FleetForge Wordmark */}
          <a
            href="#"
            className="group flex items-center gap-2.5 transition-opacity hover:opacity-90"
            aria-label="FleetForge Home"
          >
            <div
              className={`w-7 h-7 rounded flex items-center justify-center transition-colors duration-300 ${
                isBlue
                  ? 'bg-white text-fleet-blue'
                  : 'bg-fleet-blue text-white'
              }`}
            >
              <Activity className="w-4 h-4 animate-pulse" />
            </div>
            <div className="flex items-baseline gap-1.5">
              <span
                className={`font-semibold tracking-tight text-base transition-colors duration-300 ${
                  isDark || isBlue ? 'text-white' : 'text-fleet-black'
                }`}
              >
                FleetForge
              </span>
              <span
                className={`inline-block w-1.5 h-1.5 rounded-full transition-colors duration-300 ${
                  isBlue ? 'bg-white' : 'bg-fleet-blue'
                }`}
              />
            </div>
          </a>

          {/* Right: Desktop Navigation links */}
          <nav className="hidden md:flex items-center space-x-9">
            <a
              href="#capabilities-section"
              className={`text-xs font-medium tracking-wide uppercase transition-colors duration-300 ${
                isDark || isBlue
                  ? 'text-white/70 hover:text-white'
                  : 'text-neutral-600 hover:text-fleet-black'
              }`}
            >
              Platform
            </a>
            <a
              href="#solutions-section"
              className={`text-xs font-medium tracking-wide uppercase transition-colors duration-300 ${
                isDark || isBlue
                  ? 'text-white/70 hover:text-white'
                  : 'text-neutral-600 hover:text-fleet-black'
              }`}
            >
              Solutions
            </a>
            <a
              href="#engine-section"
              className={`text-xs font-medium tracking-wide uppercase transition-colors duration-300 ${
                isDark || isBlue
                  ? 'text-white/70 hover:text-white'
                  : 'text-neutral-600 hover:text-fleet-black'
              }`}
            >
              Intelligence
            </a>
            <a
              href="#showcase-section"
              className={`text-xs font-medium tracking-wide uppercase transition-colors duration-300 ${
                isDark || isBlue
                  ? 'text-white/70 hover:text-white'
                  : 'text-neutral-600 hover:text-fleet-black'
              }`}
            >
              Overview
            </a>

            <div
              className={`h-4 w-[1px] transition-colors duration-300 ${
                isDark || isBlue ? 'bg-white/15' : 'bg-black/10'
              }`}
            />

            <button
              onClick={onOpenDemo}
              className={`text-xs font-medium tracking-wide transition-colors duration-300 ${
                isDark || isBlue
                  ? 'text-white/70 hover:text-white'
                  : 'text-neutral-600 hover:text-fleet-black'
              }`}
            >
              Sign in
            </button>

            {/* Enter FleetForge button */}
            <button
              onClick={onOpenDemo}
              className={`group flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-medium tracking-wide transition-all duration-300 shadow-sm ${
                isBlue
                  ? 'bg-white text-fleet-blue hover:bg-neutral-100'
                  : 'bg-fleet-blue text-white hover:bg-fleet-blue-bright hover:shadow-md hover:shadow-fleet-blue/20'
              }`}
            >
              <span>Enter FleetForge</span>
              <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
            </button>
          </nav>

          {/* Mobile menu button */}
          <div className="flex md:hidden items-center gap-3">
            <button
              onClick={onOpenDemo}
              className="text-xs px-3 py-1.5 bg-fleet-blue text-white rounded-full font-medium"
            >
              Demo
            </button>
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className={`p-1.5 rounded transition-colors ${
                isDark || isBlue ? 'text-white' : 'text-fleet-black'
              }`}
              aria-label="Toggle menu"
            >
              {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </button>
          </div>
        </div>
      </header>

      {/* Mobile dropdown menu */}
      {mobileMenuOpen && (
        <div
          className={`fixed inset-x-0 top-[60px] z-40 p-6 md:hidden border-b transition-all ${
            isDark
              ? 'bg-[#111111]/98 border-white/10 text-white'
              : 'bg-white/98 border-black/10 text-fleet-black'
          } shadow-2xl backdrop-blur-xl`}
        >
          <div className="flex flex-col space-y-4">
            <a
              href="#capabilities-section"
              onClick={() => setMobileMenuOpen(false)}
              className="text-sm font-medium py-2 border-b border-white/5"
            >
              Platform
            </a>
            <a
              href="#solutions-section"
              onClick={() => setMobileMenuOpen(false)}
              className="text-sm font-medium py-2 border-b border-white/5"
            >
              Solutions
            </a>
            <a
              href="#engine-section"
              onClick={() => setMobileMenuOpen(false)}
              className="text-sm font-medium py-2 border-b border-white/5"
            >
              Intelligence Engine
            </a>
            <a
              href="#showcase-section"
              onClick={() => setMobileMenuOpen(false)}
              className="text-sm font-medium py-2 border-b border-white/5"
            >
              Inside FleetForge
            </a>
            <div className="pt-2 flex flex-col gap-3">
              <button
                onClick={() => {
                  setMobileMenuOpen(false);
                  onOpenDemo();
                }}
                className="w-full py-2.5 text-center text-xs font-semibold rounded-full bg-fleet-blue text-white"
              >
                Enter FleetForge →
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
