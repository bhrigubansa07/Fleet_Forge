import React from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  Package,
  Send,
  Navigation,
  Truck,
  MessageSquare,
  Sparkles,
  Settings,
  AlertTriangle,
  Route,
  Radio,
} from 'lucide-react';
import { EASE_PREMIUM } from '../utils/motionVariants';

export type NavPage = 
  | 'overview' 
  | 'shipments' 
  | 'dispatch' 
  | 'tracking' 
  | 'exceptions' 
  | 'vehicles' 
  | 'messages'
  | 'agents' 
  | 'settings'
  | 'routes'
  | 'new-shipment';

interface SidebarProps {
  activeNav: NavPage;
  onNavigate: (page: NavPage) => void;
  onBackToLanding?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeNav,
  onNavigate,
  onBackToLanding,
}) => {
  const shouldReduceMotion = useReducedMotion();

  const sidebarVariants = {
    initial: shouldReduceMotion ? { opacity: 1, x: 0 } : { opacity: 0, x: -14 },
    animate: {
      opacity: 1,
      x: 0,
      transition: {
        duration: shouldReduceMotion ? 0 : 0.5,
        ease: EASE_PREMIUM,
      },
    },
  };

  const navContainerVariants = {
    initial: {},
    animate: {
      transition: {
        staggerChildren: shouldReduceMotion ? 0 : 0.025,
        delayChildren: shouldReduceMotion ? 0 : 0.08,
      },
    },
  };

  const navItemVariants = {
    initial: shouldReduceMotion ? { opacity: 1, y: 0 } : { opacity: 0, y: 6 },
    animate: {
      opacity: 1,
      y: 0,
      transition: {
        duration: shouldReduceMotion ? 0 : 0.35,
        ease: EASE_PREMIUM,
      },
    },
  };

  return (
    <motion.aside 
      variants={sidebarVariants}
      initial="initial"
      animate="animate"
      className="w-full lg:w-[68px] lg:min-h-screen bg-white border-b lg:border-b-0 lg:border-r border-neutral-200/80 flex lg:flex-col items-center justify-between py-4 px-4 lg:px-0 shrink-0 select-none z-30"
    >
      {/* Top Brand Logo */}
      <div className="flex lg:flex-col items-center gap-3 sm:gap-3.5">
        <button 
          onClick={onBackToLanding}
          className="relative w-8 h-8 rounded-full bg-[#111113] text-white flex items-center justify-center hover:opacity-90 transition-opacity shadow-xs cursor-pointer"
          title="Return to Landing Page"
        >
          <span className="font-bold text-[15px] tracking-tight ml-0.5">F</span>
          {/* Lime Accent Brand Dot */}
          <span className="w-1 h-1 rounded-full bg-[#C4F03A] absolute bottom-2 right-2" />
        </button>

        {/* Navigation Icons Stack */}
        <motion.nav 
          variants={navContainerVariants}
          initial="initial"
          animate="animate"
          className="flex lg:flex-col items-center gap-1.5 sm:gap-2"
        >
          {/* 1. Dashboard Grid (Active Overview) */}
          <motion.button 
            variants={navItemVariants}
            onClick={() => onNavigate('overview')}
            className={`w-9 h-9 rounded-2xl flex items-center justify-center transition-all cursor-pointer ${
              activeNav === 'overview'
                ? 'bg-[#F4F1FD] border border-[#E9E3FC] shadow-xs'
                : 'hover:bg-neutral-50 text-neutral-400'
            }`}
            title="Operations Overview"
          >
            <div className="grid grid-cols-2 gap-[3px] w-3.5 h-3.5">
              <div className={`w-1.5 h-1.5 rounded-[1.5px] ${activeNav === 'overview' ? 'bg-[#6C3BFF]' : 'bg-neutral-400'}`} />
              <div className={`w-1.5 h-1.5 rounded-[1.5px] ${activeNav === 'overview' ? 'bg-[#6C3BFF]' : 'bg-neutral-400'}`} />
              <div className={`w-1.5 h-1.5 rounded-[1.5px] ${activeNav === 'overview' ? 'bg-[#6C3BFF]' : 'bg-neutral-400'}`} />
              <div className={`w-1.5 h-1.5 rounded-[1.5px] ${activeNav === 'overview' ? 'bg-[#6C3BFF]' : 'bg-neutral-400'}`} />
            </div>
          </motion.button>

          {/* 2. Shipments / Packages */}
          <motion.button 
            variants={navItemVariants}
            onClick={() => onNavigate('shipments')}
            className={`w-8 h-8 rounded-xl flex items-center justify-center transition-all cursor-pointer ${
              activeNav === 'shipments' || activeNav === 'new-shipment'
                ? 'bg-[#F4F1FD] border border-[#E9E3FC] text-[#6C3BFF] shadow-xs'
                : 'text-neutral-400 hover:text-neutral-700 hover:bg-neutral-50'
            }`}
            title="Shipments"
          >
            <Package className="w-4 h-4" />
          </motion.button>

          {/* 3. Send / Dispatch */}
          <motion.button 
            variants={navItemVariants}
            onClick={() => onNavigate('dispatch')}
            className={`w-8 h-8 rounded-xl flex items-center justify-center transition-all cursor-pointer ${
              activeNav === 'dispatch'
                ? 'bg-[#F4F1FD] border border-[#E9E3FC] text-[#6C3BFF] shadow-xs'
                : 'text-neutral-400 hover:text-neutral-700 hover:bg-neutral-50'
            }`}
            title="Dispatch"
          >
            <Send className="w-4 h-4" />
          </motion.button>

          {/* 4. Live Tracking (Matching Reference 2 Navigation) */}
          <motion.button 
            variants={navItemVariants}
            onClick={() => onNavigate('tracking')}
            className={`w-8 h-8 rounded-xl flex items-center justify-center transition-all cursor-pointer ${
              activeNav === 'tracking'
                ? 'bg-[#F4F1FD] border border-[#E9E3FC] text-[#6C3BFF] shadow-xs'
                : 'text-neutral-400 hover:text-neutral-700 hover:bg-neutral-50'
            }`}
            title="Live Tracking"
          >
            <Radio className="w-4 h-4" />
          </motion.button>

          {/* 5. Route Optimization */}
          <motion.button 
            variants={navItemVariants}
            onClick={() => onNavigate('routes')}
            className={`w-8 h-8 rounded-xl flex items-center justify-center transition-all cursor-pointer ${
              activeNav === 'routes'
                ? 'bg-[#F4F1FD] border border-[#E9E3FC] text-[#6C3BFF] shadow-xs'
                : 'text-neutral-400 hover:text-neutral-700 hover:bg-neutral-50'
            }`}
            title="Route Optimization"
          >
            <Route className="w-4 h-4" />
          </motion.button>

          {/* 5. Exceptions with Red Badge 24 */}
          <motion.button 
            variants={navItemVariants}
            onClick={() => onNavigate('exceptions')}
            className={`relative w-8 h-8 rounded-xl flex items-center justify-center transition-all cursor-pointer ${
              activeNav === 'exceptions'
                ? 'bg-[#F4F1FD] border border-[#E9E3FC] text-[#6C3BFF] shadow-xs'
                : 'text-neutral-400 hover:text-neutral-700 hover:bg-neutral-50'
            }`}
            title="Exceptions & Reroutes"
          >
            <AlertTriangle className="w-4 h-4" />
            <span className="absolute -top-1 -right-1 bg-[#F0484A] text-white text-[8px] font-bold w-3.5 h-3.5 rounded-full flex items-center justify-center leading-none shadow-xs">
              24
            </span>
          </motion.button>

          {/* 6. Vehicles */}
          <motion.button 
            variants={navItemVariants}
            onClick={() => onNavigate('vehicles')}
            className={`w-8 h-8 rounded-xl flex items-center justify-center transition-all cursor-pointer ${
              activeNav === 'vehicles'
                ? 'bg-[#F4F1FD] border border-[#E9E3FC] text-[#6C3BFF] shadow-xs'
                : 'text-neutral-400 hover:text-neutral-700 hover:bg-neutral-50'
            }`}
            title="Vehicles"
          >
            <Truck className="w-4 h-4" />
          </motion.button>

          {/* 7. Messages / Inbox with Badge 6 */}
          <motion.button 
            variants={navItemVariants}
            onClick={() => onNavigate('messages')}
            className={`relative w-8 h-8 rounded-xl flex items-center justify-center transition-all cursor-pointer ${
              activeNav === 'messages'
                ? 'bg-[#F4F1FD] border border-[#E9E3FC] text-[#6C3BFF] shadow-xs'
                : 'text-neutral-400 hover:text-neutral-700 hover:bg-neutral-50'
            }`}
            title="Inbox & Communication"
          >
            <MessageSquare className="w-4 h-4" />
            <span className="absolute -top-1 -right-1 bg-[#111113] text-white text-[8px] font-bold w-3.5 h-3.5 rounded-full flex items-center justify-center leading-none shadow-xs">
              6
            </span>
          </motion.button>

          {/* 8. AI Agents with Violet Badge 3 */}
          <motion.button 
            variants={navItemVariants}
            onClick={() => onNavigate('agents')}
            className={`relative w-8 h-8 rounded-xl flex items-center justify-center transition-all cursor-pointer ${
              activeNav === 'agents'
                ? 'bg-[#F4F1FD] border border-[#E9E3FC] text-[#6C3BFF] shadow-xs'
                : 'text-neutral-400 hover:text-neutral-700 hover:bg-neutral-50'
            }`}
            title="Autonomous AI Agents"
          >
            <Sparkles className="w-4 h-4" />
            <span className="absolute -top-1 -right-1 bg-[#6C3BFF] text-white text-[8px] font-bold w-3.5 h-3.5 rounded-full flex items-center justify-center leading-none shadow-xs">
              3
            </span>
          </motion.button>

          {/* 9. Settings */}
          <motion.button 
            variants={navItemVariants}
            onClick={() => onNavigate('settings')}
            className={`w-8 h-8 rounded-xl flex items-center justify-center transition-all cursor-pointer ${
              activeNav === 'settings'
                ? 'bg-[#F4F1FD] border border-[#E9E3FC] text-[#6C3BFF] shadow-xs'
                : 'text-neutral-400 hover:text-neutral-700 hover:bg-neutral-50'
            }`}
            title="Settings"
          >
            <Settings className="w-4 h-4" />
          </motion.button>
        </motion.nav>
      </div>

      {/* Bottom Sidebar: AI Agent Orb & Sarah Avatar */}
      <motion.div 
        variants={navItemVariants}
        className="flex lg:flex-col items-center gap-2.5 pt-2"
      >
        {/* Violet AI Orb */}
        <div 
          onClick={() => onNavigate('agents')}
          className="w-7 h-7 rounded-full bg-[#0F1026] flex items-center justify-center border border-[#6C3BFF]/40 shadow-xs cursor-pointer hover:scale-105 transition-transform" 
          title="AI Orchestrator"
        >
          <Sparkles className="w-3.5 h-3.5 fill-[#6C3BFF] text-[#6C3BFF]" />
        </div>

        {/* Sarah Profile Photo */}
        <div 
          onClick={() => onNavigate('settings')}
          className="relative cursor-pointer hover:scale-105 transition-transform" 
          title="Sarah - Operations Lead"
        >
          <img
            src="/avatar-sarah.png"
            alt="Sarah"
            className="w-7 h-7 rounded-full object-cover border border-neutral-200"
          />
        </div>
      </motion.div>
    </motion.aside>
  );
};
