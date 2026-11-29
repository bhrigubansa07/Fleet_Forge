import React, { useState } from 'react';
import {
  Sparkles,
  Send,
  Navigation,
  AlertTriangle,
  MessageSquare,
  Truck,
  BarChart2,
  Lock,
  Check,
  Search,
  Bell,
  HelpCircle,
  FileText,
  ShieldCheck,
} from 'lucide-react';
import { Sidebar, NavPage } from './Sidebar';

interface AiAgentsPageProps {
  onNavigate: (page: NavPage) => void;
  onBackToLanding?: () => void;
}

export const AiAgentsPage: React.FC<AiAgentsPageProps> = ({ onNavigate, onBackToLanding }) => {
  const [paused, setPaused] = useState(false);

  return (
    <main className="flex-1 min-w-0 flex flex-col px-4 sm:px-6 lg:px-8 py-4 sm:py-5 overflow-y-auto bg-white">
      <div className="w-full max-w-[1580px] mx-auto flex flex-col gap-4">
          
          {/* Header */}
          <header className="flex flex-col md:flex-row items-start md:items-center justify-between gap-3 pb-1">
            <div>
              <div className="text-[10px] font-mono tracking-wider uppercase text-neutral-400 font-semibold">
                AI / AGENTS
              </div>
              <h1 className="text-2xl sm:text-[28px] font-light tracking-tight text-[#111113] mt-0.5 leading-tight font-sans">
                AI agents
              </h1>
            </div>

            {/* Header Right Controls */}
            <div className="flex items-center flex-wrap gap-2.5">
              {/* Search */}
              <div className="relative flex items-center bg-[#F3F4F6] rounded-full pl-3 pr-2.5 py-1.5 text-xs text-[#111113] w-52 sm:w-56">
                <Search className="w-3.5 h-3.5 text-neutral-400 mr-2 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Search shipments, drivers..."
                  className="bg-transparent border-none outline-none text-xs text-[#111113] placeholder-neutral-400 w-full font-sans"
                />
                <span className="text-[9.5px] font-mono text-neutral-400 pointer-events-none select-none pl-1">
                  ⌘K
                </span>
              </div>

              {/* Activity Log Button */}
              <button className="flex items-center gap-1.5 bg-white border border-neutral-200/90 hover:bg-neutral-50 text-neutral-700 text-xs font-medium px-3.5 py-1.5 rounded-full shadow-xs transition-colors cursor-pointer">
                <FileText className="w-3.5 h-3.5 text-neutral-500" />
                <span>Activity log</span>
              </button>

              {/* Permissions Button */}
              <button 
                onClick={() => onNavigate('settings')}
                className="flex items-center gap-1.5 bg-white border border-neutral-200/90 hover:bg-neutral-50 text-neutral-700 text-xs font-medium px-3.5 py-1.5 rounded-full shadow-xs transition-colors cursor-pointer"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-neutral-500" />
                <span>Permissions</span>
              </button>

              {/* Pause All Agents Button */}
              <button 
                onClick={() => setPaused(!paused)}
                className={`flex items-center gap-1.5 text-white text-xs font-semibold px-4 py-1.5 rounded-full shadow-xs transition-all cursor-pointer ${
                  paused ? 'bg-[#F0484A]' : 'bg-[#111113] hover:bg-neutral-800'
                }`}
              >
                <Lock className="w-3 h-3" />
                <span>{paused ? 'Resume all agents' : 'Pause all agents'}</span>
              </button>

              {/* Notifications */}
              <button className="relative w-8 h-8 rounded-full border border-neutral-200/80 bg-white flex items-center justify-center text-neutral-700 hover:bg-neutral-50 transition-colors cursor-pointer shadow-xs">
                <Bell className="w-4 h-4" />
                <span className="absolute -top-1 -right-0.5 bg-[#F0484A] text-white text-[8px] font-bold rounded-full w-3.5 h-3.5 flex items-center justify-center shadow-xs">
                  12
                </span>
              </button>

              {/* Help */}
              <button className="w-8 h-8 rounded-full border border-neutral-200/80 bg-white flex items-center justify-center text-neutral-700 hover:bg-neutral-50 transition-colors cursor-pointer shadow-xs">
                <HelpCircle className="w-4 h-4" />
              </button>
            </div>
          </header>

          {/* ================================================================
              TOP HERO BANNER: 6 AGENTS ACTIVE • LIVE (Dark Card)
             ================================================================ */}
          <div className="bg-[#111113] text-white rounded-[22px] p-5 sm:p-6 shadow-md border border-neutral-800 flex flex-col xl:flex-row items-start xl:items-center justify-between gap-6">
            
            {/* Left Summary & Stats */}
            <div className="flex-1">
              <div className="inline-flex items-center gap-2 bg-[#1E1F24] border border-neutral-700/60 rounded-full px-2.5 py-0.5 text-[10px] font-mono text-[#A78BFA] font-medium mb-2.5">
                <div className="w-3.5 h-3.5 rounded-full bg-[#6C3BFF]/30 flex items-center justify-center">
                  <Sparkles className="w-2 h-2 text-[#A78BFA]" />
                </div>
                <span>6 AGENTS ACTIVE • LIVE</span>
              </div>

              <h2 className="text-base sm:text-lg lg:text-xl font-normal text-white max-w-xl leading-snug">
                1,912 actions today. 94% needed no human, and 3 decisions are waiting for you.
              </h2>

              {/* Stats Metrics Row */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 sm:gap-8 mt-5 pt-4 border-t border-neutral-800">
                <div>
                  <div className="text-[9.5px] font-mono uppercase tracking-wider text-neutral-400">
                    TIME SAVED
                  </div>
                  <div className="text-2xl font-light tracking-tight text-white mt-0.5">
                    38h
                  </div>
                </div>

                <div>
                  <div className="text-[9.5px] font-mono uppercase tracking-wider text-neutral-400">
                    ACCURACY
                  </div>
                  <div className="text-2xl font-light tracking-tight text-white mt-0.5">
                    97.4%
                  </div>
                </div>

                <div>
                  <div className="text-[9.5px] font-mono uppercase tracking-wider text-neutral-400">
                    OVERRIDE RATE
                  </div>
                  <div className="text-2xl font-light tracking-tight text-white mt-0.5">
                    2.1%
                  </div>
                </div>

                <div>
                  <div className="text-[9.5px] font-mono uppercase tracking-wider text-neutral-400">
                    AWAITING YOU
                  </div>
                  <div className="text-2xl font-bold tracking-tight text-[#C4F03A] mt-0.5">
                    3
                  </div>
                </div>
              </div>
            </div>

            {/* Right Capabilities Boxes (Runs on its own + Asks you first) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full xl:w-auto shrink-0">
              {/* Runs on its own */}
              <div className="bg-[#1A1B20] border border-neutral-800/90 rounded-2xl p-3.5 sm:w-56">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-neutral-200 mb-2">
                  <span className="w-4 h-4 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center text-[10px]">
                    ✓
                  </span>
                  <span>Runs on its own</span>
                </div>
                <ul className="space-y-1.5 text-[11px] text-neutral-400">
                  <li className="flex items-center gap-1.5">
                    <span className="text-emerald-400 text-xs">✓</span>
                    <span>Detect delays</span>
                  </li>
                  <li className="flex items-center gap-1.5">
                    <span className="text-emerald-400 text-xs">✓</span>
                    <span>Summarize shipments</span>
                  </li>
                  <li className="flex items-center gap-1.5">
                    <span className="text-emerald-400 text-xs">✓</span>
                    <span>Draft messages</span>
                  </li>
                  <li className="flex items-center gap-1.5">
                    <span className="text-emerald-400 text-xs">✓</span>
                    <span>Generate reports</span>
                  </li>
                  <li className="flex items-center gap-1.5">
                    <span className="text-emerald-400 text-xs">✓</span>
                    <span>Flag exceptions</span>
                  </li>
                </ul>
              </div>

              {/* Asks you first */}
              <div className="bg-[#1A1B20] border border-neutral-800/90 rounded-2xl p-3.5 sm:w-56">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-neutral-200 mb-2">
                  <span className="w-4 h-4 rounded-full bg-amber-500/20 text-amber-400 flex items-center justify-center text-[10px]">
                    🔒
                  </span>
                  <span>Asks you first</span>
                </div>
                <ul className="space-y-1.5 text-[11px] text-neutral-400">
                  <li className="flex items-center gap-1.5">
                    <span className="text-neutral-500 text-xs">🔒</span>
                    <span>Rerouting</span>
                  </li>
                  <li className="flex items-center gap-1.5">
                    <span className="text-neutral-500 text-xs">🔒</span>
                    <span>Driver reassignment</span>
                  </li>
                  <li className="flex items-center gap-1.5">
                    <span className="text-neutral-500 text-xs">🔒</span>
                    <span>Customer compensation</span>
                  </li>
                  <li className="flex items-center gap-1.5">
                    <span className="text-neutral-500 text-xs">🔒</span>
                    <span>Schedule changes</span>
                  </li>
                  <li className="flex items-center gap-1.5">
                    <span className="text-neutral-500 text-xs">🔒</span>
                    <span>Shipment cancellation</span>
                  </li>
                </ul>
              </div>
            </div>

          </div>

          {/* ================================================================
              6 INDIVIDUAL AGENT CARDS GRID
             ================================================================ */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 mt-1">
            
            {/* 1. DISPATCH AGENT */}
            <div className="bg-white border border-neutral-200/90 rounded-2xl p-4 sm:p-5 shadow-xs flex flex-col justify-between hover:shadow-md transition-shadow">
              <div>
                <div className="flex items-start justify-between">
                  <div className="w-9 h-9 rounded-xl bg-[#111113] text-white flex items-center justify-center shadow-xs">
                    <Send className="w-4 h-4" />
                  </div>
                  <span className="inline-flex items-center gap-1 bg-amber-50 text-amber-700 border border-amber-200 text-[10.5px] font-medium px-2 py-0.5 rounded-full">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                    <span>Needs you • 1</span>
                  </span>
                </div>

                <h3 className="text-sm sm:text-base font-bold text-[#111113] mt-3">
                  Dispatch Agent
                </h3>
                <p className="text-[11.5px] text-neutral-500 mt-0.5 leading-relaxed">
                  Assigns loads and balances driver capacity across the Bay Area.
                </p>

                {/* Metrics */}
                <div className="grid grid-cols-2 gap-3 mt-4 pt-3 border-t border-neutral-100">
                  <div>
                    <div className="text-xl font-light text-[#111113]">1,284</div>
                    <div className="text-[10px] text-neutral-400">Shipments watched</div>
                  </div>
                  <div>
                    <div className="text-xl font-light text-[#111113]">412</div>
                    <div className="text-[10px] text-neutral-400">Actions today</div>
                  </div>
                </div>

                {/* Action Tag */}
                <div className="mt-3.5 bg-neutral-50 border border-neutral-200/70 rounded-xl p-2 flex items-center justify-between text-xs">
                  <span className="text-[11px] text-neutral-700 truncate pr-2">
                    <span className="font-mono text-neutral-400">11:41</span> Proposed SF-49305 for Luis Hernandez
                  </span>
                  <span className="bg-amber-100 text-amber-800 text-[9.5px] font-semibold px-2 py-0.5 rounded-full shrink-0">
                    Waiting
                  </span>
                </div>
              </div>

              {/* Autonomy Meter */}
              <div className="mt-4 pt-3 border-t border-neutral-100 flex items-center justify-between text-[10.5px]">
                <div className="flex items-center gap-2">
                  <span className="text-neutral-400 font-mono text-[9px] uppercase">Autonomy</span>
                  <div className="flex items-center gap-1">
                    <div className="w-7 h-1.5 rounded-full bg-[#6C3BFF]" />
                    <div className="w-7 h-1.5 rounded-full bg-[#6C3BFF]" />
                    <div className="w-7 h-1.5 rounded-full bg-[#6C3BFF]" />
                    <div className="w-7 h-1.5 rounded-full bg-[#6C3BFF]" />
                  </div>
                </div>
                <span className="font-semibold text-neutral-700">Execute with approval</span>
              </div>
            </div>

            {/* 2. ROUTE AGENT */}
            <div className="bg-white border border-neutral-200/90 rounded-2xl p-4 sm:p-5 shadow-xs flex flex-col justify-between hover:shadow-md transition-shadow">
              <div>
                <div className="flex items-start justify-between">
                  <div className="w-9 h-9 rounded-xl bg-[#111113] text-white flex items-center justify-center shadow-xs">
                    <Navigation className="w-4 h-4" />
                  </div>
                  <span className="inline-flex items-center gap-1 bg-amber-50 text-amber-700 border border-amber-200 text-[10.5px] font-medium px-2 py-0.5 rounded-full">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                    <span>Needs you • 1</span>
                  </span>
                </div>

                <h3 className="text-sm sm:text-base font-bold text-[#111113] mt-3">
                  Route Agent
                </h3>
                <p className="text-[11.5px] text-neutral-500 mt-0.5 leading-relaxed">
                  Watches live traffic and proposes faster, safer routes.
                </p>

                {/* Metrics */}
                <div className="grid grid-cols-2 gap-3 mt-4 pt-3 border-t border-neutral-100">
                  <div>
                    <div className="text-xl font-light text-[#111113]">80</div>
                    <div className="text-[10px] text-neutral-400">Vehicles on road</div>
                  </div>
                  <div>
                    <div className="text-xl font-light text-[#111113]">96</div>
                    <div className="text-[10px] text-neutral-400">Reroutes proposed</div>
                  </div>
                </div>

                {/* Action Tag */}
                <div className="mt-3.5 bg-neutral-50 border border-neutral-200/70 rounded-xl p-2 flex items-center justify-between text-xs">
                  <span className="text-[11px] text-neutral-700 truncate pr-2">
                    <span className="font-mono text-neutral-400">11:32</span> Proposed I-680 reroute for SF-48291
                  </span>
                  <span className="bg-amber-100 text-amber-800 text-[9.5px] font-semibold px-2 py-0.5 rounded-full shrink-0">
                    Waiting
                  </span>
                </div>
              </div>

              {/* Autonomy Meter */}
              <div className="mt-4 pt-3 border-t border-neutral-100 flex items-center justify-between text-[10.5px]">
                <div className="flex items-center gap-2">
                  <span className="text-neutral-400 font-mono text-[9px] uppercase">Autonomy</span>
                  <div className="flex items-center gap-1">
                    <div className="w-7 h-1.5 rounded-full bg-[#6C3BFF]" />
                    <div className="w-7 h-1.5 rounded-full bg-[#6C3BFF]" />
                    <div className="w-7 h-1.5 rounded-full bg-neutral-200" />
                    <div className="w-7 h-1.5 rounded-full bg-neutral-200" />
                  </div>
                </div>
                <span className="font-semibold text-neutral-700">Recommend</span>
              </div>
            </div>

            {/* 3. EXCEPTION AGENT */}
            <div className="bg-white border border-neutral-200/90 rounded-2xl p-4 sm:p-5 shadow-xs flex flex-col justify-between hover:shadow-md transition-shadow">
              <div>
                <div className="flex items-start justify-between">
                  <div className="w-9 h-9 rounded-xl bg-[#111113] text-white flex items-center justify-center shadow-xs">
                    <AlertTriangle className="w-4 h-4" />
                  </div>
                  <span className="inline-flex items-center gap-1 bg-amber-50 text-amber-700 border border-amber-200 text-[10.5px] font-medium px-2 py-0.5 rounded-full">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                    <span>Needs you • 1</span>
                  </span>
                </div>

                <h3 className="text-sm sm:text-base font-bold text-[#111113] mt-3">
                  Exception Agent
                </h3>
                <p className="text-[11.5px] text-neutral-500 mt-0.5 leading-relaxed">
                  Detects, classifies and resolves delivery exceptions.
                </p>

                {/* Metrics */}
                <div className="grid grid-cols-2 gap-3 mt-4 pt-3 border-t border-neutral-100">
                  <div>
                    <div className="text-xl font-light text-[#111113]">24</div>
                    <div className="text-[10px] text-neutral-400">Open exceptions</div>
                  </div>
                  <div>
                    <div className="text-xl font-light text-[#111113]">31</div>
                    <div className="text-[10px] text-neutral-400">Auto-resolved</div>
                  </div>
                </div>

                {/* Action Tag */}
                <div className="mt-3.5 bg-neutral-50 border border-neutral-200/70 rounded-xl p-2 flex items-center justify-between text-xs">
                  <span className="text-[11px] text-neutral-700 truncate pr-2">
                    <span className="font-mono text-neutral-400">11:51</span> Prepared rebooking for SF-48612
                  </span>
                  <span className="bg-amber-100 text-amber-800 text-[9.5px] font-semibold px-2 py-0.5 rounded-full shrink-0">
                    Waiting
                  </span>
                </div>
              </div>

              {/* Autonomy Meter */}
              <div className="mt-4 pt-3 border-t border-neutral-100 flex items-center justify-between text-[10.5px]">
                <div className="flex items-center gap-2">
                  <span className="text-neutral-400 font-mono text-[9px] uppercase">Autonomy</span>
                  <div className="flex items-center gap-1">
                    <div className="w-7 h-1.5 rounded-full bg-[#6C3BFF]" />
                    <div className="w-7 h-1.5 rounded-full bg-[#6C3BFF]" />
                    <div className="w-7 h-1.5 rounded-full bg-[#6C3BFF]" />
                    <div className="w-7 h-1.5 rounded-full bg-neutral-200" />
                  </div>
                </div>
                <span className="font-semibold text-neutral-700">Execute with approval</span>
              </div>
            </div>

            {/* 4. CUSTOMER AGENT */}
            <div className="bg-white border border-neutral-200/90 rounded-2xl p-4 sm:p-5 shadow-xs flex flex-col justify-between hover:shadow-md transition-shadow">
              <div>
                <div className="flex items-start justify-between">
                  <div className="w-9 h-9 rounded-xl bg-[#111113] text-white flex items-center justify-center shadow-xs">
                    <MessageSquare className="w-4 h-4" />
                  </div>
                  <span className="inline-flex items-center gap-1 bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10.5px] font-medium px-2 py-0.5 rounded-full">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    <span>Active</span>
                  </span>
                </div>

                <h3 className="text-sm sm:text-base font-bold text-[#111113] mt-3">
                  Customer Agent
                </h3>
                <p className="text-[11.5px] text-neutral-500 mt-0.5 leading-relaxed">
                  Drafts ETA updates and answers customer questions.
                </p>

                {/* Metrics */}
                <div className="grid grid-cols-2 gap-3 mt-4 pt-3 border-t border-neutral-100">
                  <div>
                    <div className="text-xl font-light text-[#111113]">128</div>
                    <div className="text-[10px] text-neutral-400">Conversations</div>
                  </div>
                  <div>
                    <div className="text-xl font-light text-[#111113]">42</div>
                    <div className="text-[10px] text-neutral-400">Messages sent</div>
                  </div>
                </div>

                {/* Action Tag */}
                <div className="mt-3.5 bg-neutral-50 border border-neutral-200/70 rounded-xl p-2 flex items-center justify-between text-xs">
                  <span className="text-[11px] text-neutral-700 truncate pr-2">
                    <span className="font-mono text-neutral-400">11:20</span> Sent ETA update to Vertex Commerce
                  </span>
                  <span className="bg-[#EDE9FE] text-[#6C3BFF] text-[9.5px] font-semibold px-2 py-0.5 rounded-full shrink-0">
                    Auto
                  </span>
                </div>
              </div>

              {/* Autonomy Meter */}
              <div className="mt-4 pt-3 border-t border-neutral-100 flex items-center justify-between text-[10.5px]">
                <div className="flex items-center gap-2">
                  <span className="text-neutral-400 font-mono text-[9px] uppercase">Autonomy</span>
                  <div className="flex items-center gap-1">
                    <div className="w-7 h-1.5 rounded-full bg-[#6C3BFF]" />
                    <div className="w-7 h-1.5 rounded-full bg-[#6C3BFF]" />
                    <div className="w-7 h-1.5 rounded-full bg-neutral-200" />
                    <div className="w-7 h-1.5 rounded-full bg-neutral-200" />
                  </div>
                </div>
                <span className="font-semibold text-neutral-700">Draft</span>
              </div>
            </div>

            {/* 5. FLEET AGENT */}
            <div className="bg-white border border-neutral-200/90 rounded-2xl p-4 sm:p-5 shadow-xs flex flex-col justify-between hover:shadow-md transition-shadow">
              <div>
                <div className="flex items-start justify-between">
                  <div className="w-9 h-9 rounded-xl bg-[#111113] text-white flex items-center justify-center shadow-xs">
                    <Truck className="w-4 h-4" />
                  </div>
                  <span className="inline-flex items-center gap-1 bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10.5px] font-medium px-2 py-0.5 rounded-full">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    <span>Active</span>
                  </span>
                </div>

                <h3 className="text-sm sm:text-base font-bold text-[#111113] mt-3">
                  Fleet Agent
                </h3>
                <p className="text-[11.5px] text-neutral-500 mt-0.5 leading-relaxed">
                  Tracks vehicle health, fuel and maintenance risk.
                </p>

                {/* Metrics */}
                <div className="grid grid-cols-2 gap-3 mt-4 pt-3 border-t border-neutral-100">
                  <div>
                    <div className="text-xl font-light text-[#111113]">86</div>
                    <div className="text-[10px] text-neutral-400">Vehicles</div>
                  </div>
                  <div>
                    <div className="text-xl font-light text-[#111113]">7</div>
                    <div className="text-[10px] text-neutral-400">Health alerts</div>
                  </div>
                </div>

                {/* Action Tag */}
                <div className="mt-3.5 bg-neutral-50 border border-neutral-200/70 rounded-xl p-2 flex items-center justify-between text-xs">
                  <span className="text-[11px] text-neutral-700 truncate pr-2">
                    <span className="font-mono text-neutral-400">10:58</span> Flagged reefer drift on V-077
                  </span>
                  <span className="bg-[#EDE9FE] text-[#6C3BFF] text-[9.5px] font-semibold px-2 py-0.5 rounded-full shrink-0">
                    Auto
                  </span>
                </div>
              </div>

              {/* Autonomy Meter */}
              <div className="mt-4 pt-3 border-t border-neutral-100 flex items-center justify-between text-[10.5px]">
                <div className="flex items-center gap-2">
                  <span className="text-neutral-400 font-mono text-[9px] uppercase">Autonomy</span>
                  <div className="flex items-center gap-1">
                    <div className="w-7 h-1.5 rounded-full bg-[#6C3BFF]" />
                    <div className="w-7 h-1.5 rounded-full bg-[#6C3BFF]" />
                    <div className="w-7 h-1.5 rounded-full bg-neutral-200" />
                    <div className="w-7 h-1.5 rounded-full bg-neutral-200" />
                  </div>
                </div>
                <span className="font-semibold text-neutral-700">Recommend</span>
              </div>
            </div>

            {/* 6. OPERATIONS ANALYST */}
            <div className="bg-white border border-neutral-200/90 rounded-2xl p-4 sm:p-5 shadow-xs flex flex-col justify-between hover:shadow-md transition-shadow">
              <div>
                <div className="flex items-start justify-between">
                  <div className="w-9 h-9 rounded-xl bg-[#111113] text-white flex items-center justify-center shadow-xs">
                    <BarChart2 className="w-4 h-4" />
                  </div>
                  <span className="inline-flex items-center gap-1 bg-neutral-100 text-neutral-600 border border-neutral-200 text-[10.5px] font-medium px-2 py-0.5 rounded-full">
                    <span className="w-1.5 h-1.5 rounded-full bg-neutral-400" />
                    <span>Idle</span>
                  </span>
                </div>

                <h3 className="text-sm sm:text-base font-bold text-[#111113] mt-3">
                  Operations Analyst
                </h3>
                <p className="text-[11.5px] text-neutral-500 mt-0.5 leading-relaxed">
                  Explains performance and answers questions in plain English.
                </p>

                {/* Metrics */}
                <div className="grid grid-cols-2 gap-3 mt-4 pt-3 border-t border-neutral-100">
                  <div>
                    <div className="text-xl font-light text-[#111113]">12</div>
                    <div className="text-[10px] text-neutral-400">Reports today</div>
                  </div>
                  <div>
                    <div className="text-xl font-light text-[#111113]">4</div>
                    <div className="text-[10px] text-neutral-400">New insights</div>
                  </div>
                </div>

                {/* Action Tag */}
                <div className="mt-3.5 bg-neutral-50 border border-neutral-200/70 rounded-xl p-2 flex items-center justify-between text-xs">
                  <span className="text-[11px] text-neutral-700 truncate pr-2">
                    <span className="font-mono text-neutral-400">09:00</span> Published the daily on-time report
                  </span>
                  <span className="bg-[#EDE9FE] text-[#6C3BFF] text-[9.5px] font-semibold px-2 py-0.5 rounded-full shrink-0">
                    Auto
                  </span>
                </div>
              </div>

              {/* Autonomy Meter */}
              <div className="mt-4 pt-3 border-t border-neutral-100 flex items-center justify-between text-[10.5px]">
                <div className="flex items-center gap-2">
                  <span className="text-neutral-400 font-mono text-[9px] uppercase">Autonomy</span>
                  <div className="flex items-center gap-1">
                    <div className="w-7 h-1.5 rounded-full bg-[#6C3BFF]" />
                    <div className="w-7 h-1.5 rounded-full bg-neutral-200" />
                    <div className="w-7 h-1.5 rounded-full bg-neutral-200" />
                    <div className="w-7 h-1.5 rounded-full bg-neutral-200" />
                  </div>
                </div>
                <span className="font-semibold text-neutral-700">Observe</span>
              </div>
            </div>

          </div>

        </div>
      </main>
  );
};
