import React, { useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import {
  Sparkles,
  X,
  Check,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  Loader2,
} from 'lucide-react';
import { EASE_PREMIUM } from '../../utils/motionVariants';

export interface RouteApprovalData {
  shipmentId: string;
  customerName?: string;
  origin?: string;
  destination?: string;
  currentHighway: string;
  currentEta: string;
  currentDistance: string;
  currentDelayMins?: number;
  currentStatusNote?: string;
  proposedHighway: string;
  proposedEta: string;
  proposedDistance: string;
  proposedStatusNote?: string;
  expectedImpact: string;
  additionalDistance: string;
  customerImpact: string;
  driverName?: string;
  driverDriveTimeRemaining?: string;
  reasoning?: string;
  actionId?: string;
  routeId?: string;
}

interface RouteApprovalModalProps {
  isOpen: boolean;
  onClose: () => void;
  data: RouteApprovalData;
  onApprove: (data: RouteApprovalData) => Promise<boolean | void>;
  onReject: (data: RouteApprovalData) => void;
}

export const RouteApprovalModal: React.FC<RouteApprovalModalProps> = ({
  isOpen,
  onClose,
  data,
  onApprove,
  onReject,
}) => {
  const [showDetails, setShowDetails] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [showStamp, setShowStamp] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const shouldReduceMotion = useReducedMotion();

  // Close on Escape key if not processing
  React.useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isProcessing && !showStamp) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isProcessing, showStamp, onClose]);

  // Reset state when opening
  React.useEffect(() => {
    if (isOpen) {
      setShowDetails(false);
      setIsProcessing(false);
      setIsSuccess(false);
      setShowStamp(false);
      setErrorMessage(null);
    }
  }, [isOpen]);

  const handleApprove = async () => {
    if (isProcessing || showStamp) return;
    setIsProcessing(true);
    setErrorMessage(null);

    try {
      const result = await onApprove(data);
      if (result === false) {
        throw new Error('Approval request failed. Please retry.');
      }
      // Backend confirmation verified -> trigger rubber stamp
      setIsSuccess(true);
      setShowStamp(true);

      // Keep APPROVED stamp visible for 850ms before smooth exit
      setTimeout(() => {
        onClose();
      }, 900);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to approve route change. Please try again.');
      setIsProcessing(false);
      setShowStamp(false);
      setIsSuccess(false);
    }
  };

  const handleReject = () => {
    if (isProcessing || showStamp) return;
    onReject(data);
    onClose();
  };

  const currentHighwayLabel = data.currentHighway || 'I-80 E';
  const proposedHighwayLabel = data.proposedHighway || 'I-680';
  const delayText = data.currentDelayMins ? `${data.currentDelayMins}-minute delay` : 'significant congestion';

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[1000] flex items-center justify-center p-3 sm:p-5 sm:py-6 overflow-y-auto">
          {/* Backdrop with dark blur */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25, ease: 'easeOut' }}
            onClick={() => {
              if (!isProcessing) onClose();
            }}
            className="fixed inset-0 bg-[#0F1026]/40 backdrop-blur-md -z-10"
          />

          {/* Modal Container: Scale 0.96 -> 1 */}
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            transition={{ duration: 0.3, ease: EASE_PREMIUM }}
            className="w-full max-w-[560px] bg-white rounded-[28px] border border-neutral-200/90 shadow-[0_25px_60px_-15px_rgba(0,0,0,0.22),0_0_1px_1px_rgba(0,0,0,0.06)] overflow-hidden relative my-auto flex flex-col p-6 sm:p-7"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Top Bar: Route Agent pill & Close button */}
            <div className="flex items-center justify-between">
              {/* Route Agent Badge with animated/glowing orb */}
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#F5F0FF] text-[#6C3BFF] text-[11px] font-semibold select-none">
                <div className="relative w-3.5 h-3.5 rounded-full bg-[#111113] border border-[#6C3BFF]/60 flex items-center justify-center text-[#6C3BFF] shrink-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#6C3BFF] animate-pulse" />
                </div>
                <span>Route Agent</span>
              </div>

              {/* Close Button */}
              <button
                onClick={onClose}
                disabled={isProcessing}
                className="w-7 h-7 rounded-full hover:bg-neutral-100 flex items-center justify-center text-neutral-400 hover:text-neutral-700 transition-colors cursor-pointer disabled:opacity-40"
                title="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Title & Subtitle */}
            <div className="mt-3">
              <h2 className="text-[22px] sm:text-[24px] font-bold text-[#111113] tracking-tight leading-tight">
                Approve route change?
              </h2>
              <p className="text-[13px] text-neutral-500 mt-1.5 leading-relaxed">
                Move {data.shipmentId} from {currentHighwayLabel} to {proposedHighwayLabel} via Walnut Creek. The current route carries a {delayText}.
              </p>
            </div>

            {/* Error Message banner if any */}
            {errorMessage && (
              <div className="mt-3.5 p-3 rounded-xl bg-red-50 border border-red-200/80 flex items-center gap-2.5 text-xs text-red-700">
                <AlertTriangle className="w-4 h-4 text-red-500 shrink-0" />
                <span className="flex-1 font-medium">{errorMessage}</span>
                <button
                  onClick={() => setErrorMessage(null)}
                  className="text-red-500 hover:text-red-800 text-[11px] font-bold cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            )}

            {/* ================================================================
                MAIN COMPARISON CARDS: CURRENT VS PROPOSED + APPROVED STAMP
               ================================================================ */}
            <div className="relative mt-4 mb-4">
              {/* PHYSICAL APPROVED RUBBER STAMP - Centered perfectly between and inside the container */}
              <AnimatePresence>
                {showStamp && (
                  <div className="absolute inset-0 z-30 pointer-events-none flex items-center justify-center">
                    <motion.div
                      initial={
                        shouldReduceMotion
                          ? { opacity: 0, scale: 1 }
                          : { opacity: 0, scale: 1.45, y: -28, rotate: -12 }
                      }
                      animate={{
                        opacity: 1,
                        scale: shouldReduceMotion ? 1 : [1.45, 0.94, 1.0],
                        y: shouldReduceMotion ? 0 : [-28, 2, 0],
                        rotate: shouldReduceMotion ? 0 : [-12, -5.0, -6.0],
                      }}
                      transition={{
                        opacity: { duration: 0.1, ease: 'easeOut' },
                        scale: {
                          duration: shouldReduceMotion ? 0.2 : 0.4,
                          times: [0, 0.72, 1],
                          ease: [0.175, 0.885, 0.32, 1.15],
                        },
                        y: {
                          duration: shouldReduceMotion ? 0.2 : 0.4,
                          times: [0, 0.72, 1],
                          ease: [0.175, 0.885, 0.32, 1.15],
                        },
                        rotate: {
                          duration: shouldReduceMotion ? 0.2 : 0.4,
                          times: [0, 0.72, 1],
                          ease: [0.175, 0.885, 0.32, 1.15],
                        },
                      }}
                      className="bg-[#ECFDF5]/95 backdrop-blur-[2px] border-[2.5px] border-[#059669] text-[#065F46] rounded-[18px] px-5 py-2 sm:px-6 sm:py-2.5 shadow-[0_10px_28px_rgba(5,150,105,0.22),0_2px_6px_rgba(0,0,0,0.06)] flex items-center gap-2.5 select-none"
                    >
                      <Check className="w-5 h-5 sm:w-6 sm:h-6 text-[#059669] stroke-[3.2]" />
                      <span className="font-sans font-black text-lg sm:text-xl tracking-[0.16em] leading-none text-[#047857]">
                        APPROVED
                      </span>
                    </motion.div>
                  </div>
                )}
              </AnimatePresence>

              {/* Cards Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {/* CURRENT ROUTE CARD */}
                <div className="bg-[#F9FAFB] border border-neutral-200/80 rounded-2xl p-4 flex flex-col justify-between min-h-[105px]">
                  <div>
                    <div className="text-[11px] font-medium text-neutral-500">
                      Current · {currentHighwayLabel}
                    </div>
                    <div className="flex items-baseline gap-2 mt-1">
                      <span className="text-[26px] font-bold text-[#111113] font-sans tracking-tight leading-none">
                        {data.currentEta || 'Not available'}
                      </span>
                      <span className="text-[11.5px] font-normal text-neutral-400">
                        {data.currentDistance || '81.0 mi'}
                      </span>
                    </div>
                  </div>
                  <div className="text-[11.5px] font-medium text-[#EF4444] mt-2.5">
                    {data.currentStatusNote || 'Misses window'}
                  </div>
                </div>

                {/* PROPOSED ROUTE CARD */}
                <div className="bg-[#FAF7FE] border-2 border-[#7C3AED] rounded-2xl p-4 flex flex-col justify-between min-h-[105px] shadow-xs">
                  <div>
                    <div className="text-[11px] font-medium text-neutral-600">
                      Proposed · {proposedHighwayLabel}
                    </div>
                    <div className="flex items-baseline gap-2 mt-1">
                      <span className="text-[26px] font-bold text-[#111113] font-sans tracking-tight leading-none">
                        {data.proposedEta || 'Not available'}
                      </span>
                      <span className="text-[11.5px] font-normal text-neutral-400">
                        {data.proposedDistance || '85.2 mi'}
                      </span>
                    </div>
                  </div>
                  <div className="mt-2.5">
                    <span className="inline-block bg-[#BEF264] text-[#1E3A0F] text-[10.5px] font-bold px-2.5 py-0.5 rounded-full leading-snug">
                      {data.proposedStatusNote || 'Inside window'}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* ================================================================
                EXPECTED IMPACT SECTION (4 ROWS)
               ================================================================ */}
            <div className="border-t border-neutral-100 divide-y divide-neutral-100 text-xs">
              {/* Row 1: Expected Impact */}
              <div className="py-2.5 flex items-center justify-between">
                <span className="text-neutral-400 font-normal">Expected impact</span>
                <span className="text-[#111113] font-semibold text-right">
                  {data.expectedImpact || 'Arrives 31 min earlier'}
                </span>
              </div>

              {/* Row 2: Additional Distance */}
              <div className="py-2.5 flex items-center justify-between">
                <span className="text-neutral-400 font-normal">Additional distance</span>
                <span className="text-[#111113] font-semibold text-right">
                  {data.additionalDistance || '+4.2 mi · est. +$6.80 fuel'}
                </span>
              </div>

              {/* Row 3: Customer Impact */}
              <div className="py-2.5 flex items-center justify-between">
                <span className="text-neutral-400 font-normal">Customer impact</span>
                <span className="text-[#111113] font-semibold text-right">
                  {data.customerImpact || 'No change to 3:00–3:30 PM window'}
                </span>
              </div>

              {/* Row 4: Driver */}
              <div className="py-2.5 flex items-center justify-between">
                <span className="text-neutral-400 font-normal">Driver</span>
                <span className="text-[#111113] font-semibold text-right">
                  {data.driverName
                    ? `${data.driverName} · ${data.driverDriveTimeRemaining || '4h 48m drive time left'}`
                    : 'Marcus Johnson · 4h 48m drive time left'}
                </span>
              </div>
            </div>

            {/* ================================================================
                EXPANDABLE REVIEW DETAILS VIEW
               ================================================================ */}
            <AnimatePresence>
              {showDetails && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.25, ease: EASE_PREMIUM }}
                  className="overflow-hidden"
                >
                  <div className="bg-[#F9F7FE] border border-[#E9E3FC] rounded-2xl p-4 mt-3 mb-1 text-xs space-y-3">
                    <div className="flex items-center justify-between text-[11px] font-semibold text-[#6C3BFF] pb-2 border-b border-[#E9E3FC]/80">
                      <span>Technical reasoning & simulation</span>
                      <span className="text-neutral-400 font-mono font-normal">Sensor Fusion v2.4</span>
                    </div>

                    <p className="text-neutral-700 leading-relaxed font-normal">
                      {data.reasoning ||
                        'Severe recurring bottleneck on I-80 East near Vallejo has slowed average corridor speed by 24% to 28 mph. Current transit trajectory accumulates 47 minutes of delay, missing Acme Retail dock cutoff at 3:30 PM. The I-680 bypass via Walnut Creek and Benicia Bridge maintains free-flow 62 mph speeds, advancing arrival to 3:18 PM.'}
                    </p>

                    <div className="grid grid-cols-2 gap-2 pt-1 text-[11px]">
                      <div className="bg-white rounded-lg p-2.5 border border-[#E9E3FC]/70">
                        <div className="font-semibold text-neutral-800">I-80 E Corridor</div>
                        <div className="text-neutral-400 mt-0.5">Oakland → Vallejo → Davis</div>
                        <div className="text-red-600 font-bold mt-1">Late · 3:49 PM</div>
                      </div>
                      <div className="bg-white rounded-lg p-2.5 border border-[#6C3BFF]/30">
                        <div className="font-semibold text-[#6C3BFF]">I-680 Bypass</div>
                        <div className="text-neutral-400 mt-0.5">Walnut Creek → Concord → Benicia</div>
                        <div className="text-emerald-700 font-bold mt-1">On Time · 3:18 PM</div>
                      </div>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* ================================================================
                AUDIT INFORMATION STRIP
               ================================================================ */}
            <div className="bg-[#F9FAFB] rounded-xl px-3.5 py-2.5 flex items-center gap-2.5 text-[11.5px] text-neutral-500 my-3.5 border border-neutral-100">
              <div className="w-4 h-4 rounded-full bg-[#111113] flex items-center justify-center text-white text-[9px] shrink-0">
                ✓
              </div>
              <span>Logged to the audit trail with your name, the agent reasoning and the outcome.</span>
            </div>

            {/* ================================================================
                FOOTER ACTIONS: REJECT | REVIEW DETAILS | APPROVE ACTION
               ================================================================ */}
            <div className="flex items-center justify-between gap-2.5 pt-1">
              {/* Reject Button */}
              <button
                type="button"
                onClick={handleReject}
                disabled={isProcessing}
                className="h-10 px-4.5 rounded-full border border-neutral-200/90 hover:bg-red-50/60 hover:border-red-200 text-[#EF4444] text-[12px] font-semibold flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-40"
              >
                <X className="w-3.5 h-3.5 stroke-[2.5]" />
                <span>Reject</span>
              </button>

              {/* Right Button Group */}
              <div className="flex items-center gap-2">
                {/* Review Details Button */}
                <button
                  type="button"
                  onClick={() => setShowDetails(!showDetails)}
                  disabled={isProcessing}
                  className="h-10 px-5 rounded-full border border-neutral-200/90 hover:bg-neutral-50 text-neutral-800 text-[12px] font-semibold transition-all cursor-pointer flex items-center justify-center disabled:opacity-40"
                >
                  <span>{showDetails ? 'Hide details' : 'Review details'}</span>
                </button>

                {/* Approve Action Button */}
                <button
                  type="button"
                  onClick={handleApprove}
                  disabled={isProcessing || isSuccess}
                  className="h-10 px-5 sm:px-5.5 rounded-full bg-[#111113] hover:bg-black text-white text-[12px] font-semibold flex items-center gap-1.5 shadow-xs transition-all cursor-pointer disabled:opacity-90"
                >
                  {isProcessing && !showStamp ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Processing...</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                      <span>Approve action</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
