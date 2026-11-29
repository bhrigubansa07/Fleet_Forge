import React from 'react';
import { Activity } from 'lucide-react';

interface FooterProps {
  onOpenDemo: () => void;
}

export const Footer: React.FC<FooterProps> = ({ onOpenDemo }) => {
  return (
    <footer className="bg-white text-fleet-black py-16 px-6 sm:px-8 border-t border-black/8">
      <div className="max-w-6xl mx-auto flex flex-col md:flex-row items-start md:items-center justify-between gap-8">
        
        {/* Left: Wordmark & Tagline */}
        <div>
          <div className="flex items-center gap-2 mb-2">
            <div className="w-6 h-6 rounded bg-fleet-blue text-white flex items-center justify-center">
              <Activity className="w-3.5 h-3.5" />
            </div>
            <span className="font-semibold text-lg tracking-tight text-fleet-black">FleetForge</span>
          </div>
          <p className="text-xs text-neutral-500 font-normal">
            Intelligence in Motion.
          </p>
        </div>

        {/* Center / Right: Clean Links */}
        <div className="flex flex-wrap items-center gap-8 text-xs font-medium text-neutral-600">
          <a href="#capabilities-section" className="hover:text-fleet-black transition-colors">
            Platform
          </a>
          <a href="#solutions-section" className="hover:text-fleet-black transition-colors">
            Solutions
          </a>
          <a href="#engine-section" className="hover:text-fleet-black transition-colors">
            Intelligence
          </a>
          <a href="#showcase-section" className="hover:text-fleet-black transition-colors">
            About
          </a>
          <button 
            onClick={onOpenDemo}
            className="text-fleet-blue hover:text-fleet-blue-bright font-semibold transition-colors"
          >
            Enter FleetForge →
          </button>
        </div>

        {/* Legal & Simulated Data notice */}
        <div className="text-xs text-neutral-400 font-mono text-left md:text-right">
          <div>© {new Date().getFullYear()} FleetForge Inc. All rights reserved.</div>
          <div className="text-[11px] text-neutral-400 mt-1">
            Product concept demonstration • Sample telemetry data
          </div>
        </div>

      </div>
    </footer>
  );
};
