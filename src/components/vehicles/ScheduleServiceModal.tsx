import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X,
  Sparkles,
  Wrench,
  Building2,
  Calendar,
  ShieldCheck,
  Check,
  AlertTriangle,
  ChevronDown,
} from 'lucide-react';
import { FleetVehicleDetail } from './vehicleData';

interface ScheduleServiceModalProps {
  isOpen: boolean;
  onClose: () => void;
  vehicle: FleetVehicleDetail;
  onBookingSuccess: (bookingSummary: {
    service: string;
    shop: string;
    dateDay: string;
    time: string;
    addons: string[];
  }) => void;
}

export const ScheduleServiceModal: React.FC<ScheduleServiceModalProps> = ({
  isOpen,
  onClose,
  vehicle,
  onBookingSuccess,
}) => {
  const scheduleData = vehicle.scheduleServiceData;

  const [selectedService, setSelectedService] = useState<string>(scheduleData.defaultService);
  const [selectedShop, setSelectedShop] = useState<string>(scheduleData.defaultShop);
  const [selectedWindowId, setSelectedWindowId] = useState<string>(
    scheduleData.windows[0]?.id || ''
  );
  const [selectedAddons, setSelectedAddons] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    scheduleData.sameVisitAddons.forEach((addon) => {
      initial[addon.id] = addon.checkedDefault;
    });
    return initial;
  });

  const [isServiceDropdownOpen, setIsServiceDropdownOpen] = useState(false);
  const [isShopDropdownOpen, setIsShopDropdownOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!isOpen) return null;

  const activeWindow =
    scheduleData.windows.find((w) => w.id === selectedWindowId) || scheduleData.windows[0];

  const handleToggleAddon = (id: string) => {
    setSelectedAddons((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  const handleBook = async () => {
    if (!activeWindow) return;
    setIsSubmitting(true);
    await new Promise((r) => setTimeout(r, 450));
    const chosenAddonNames = scheduleData.sameVisitAddons
      .filter((a) => selectedAddons[a.id])
      .map((a) => a.name);

    setIsSubmitting(false);
    onBookingSuccess({
      service: selectedService,
      shop: selectedShop,
      dateDay: activeWindow.dateDay,
      time: activeWindow.time,
      addons: chosenAddonNames,
    });
    onClose();
  };

  // Extract short day abbreviation, e.g. "Tue" from "Tue, Oct 6"
  const shortDay = activeWindow?.dateDay.split(',')[0] || 'Appointment';

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5">
        {/* Blurred backdrop */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 bg-black/45 backdrop-blur-sm cursor-pointer"
        />

        {/* Modal Dialog Card */}
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 12 }}
          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          className="relative w-full max-w-[560px] bg-white rounded-[26px] p-6 sm:p-7 shadow-2xl border border-neutral-200/90 z-10 flex flex-col gap-4.5 select-none"
        >
          {/* Top Header */}
          <div className="flex items-start justify-between gap-3">
            <div className="flex flex-col gap-1.5">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#F4EEFF] text-[#6C3BFF] text-[11px] font-semibold w-fit">
                <Sparkles className="w-3.5 h-3.5 text-[#6C3BFF]" />
                <span>Fleet Agent</span>
              </div>
              <h2 className="text-2xl sm:text-[25px] font-medium tracking-tight text-[#111113] leading-tight">
                Schedule service for {vehicle.id}
              </h2>
              <p className="text-xs text-neutral-500 leading-relaxed max-w-[440px]">
                {vehicle.fleetAgent.serviceDueNotice}
              </p>
            </div>

            <button
              onClick={onClose}
              className="w-8 h-8 rounded-full bg-neutral-100 hover:bg-neutral-200 text-neutral-400 hover:text-neutral-700 flex items-center justify-center transition-colors cursor-pointer shrink-0"
              title="Close modal"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Service & Shop Side-by-Side Selectors */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-0.5">
            {/* Service Dropdown */}
            <div className="relative">
              <label className="block text-[11px] text-neutral-500 font-medium mb-1">
                Service
              </label>
              <button
                type="button"
                onClick={() => {
                  setIsServiceDropdownOpen((prev) => !prev);
                  setIsShopDropdownOpen(false);
                }}
                className="w-full h-10 px-3 bg-neutral-50 hover:bg-neutral-100/90 border border-neutral-200 rounded-xl flex items-center justify-between text-xs text-[#111113] font-medium transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2 truncate">
                  <Wrench className="w-3.5 h-3.5 text-neutral-600 shrink-0" />
                  <span className="truncate">{selectedService}</span>
                </div>
                <ChevronDown className="w-4 h-4 text-neutral-400 shrink-0 ml-1" />
              </button>

              {isServiceDropdownOpen && (
                <div className="absolute top-full left-0 mt-1 z-30 w-full bg-white rounded-xl border border-neutral-200 shadow-xl overflow-hidden p-1">
                  {scheduleData.services.map((svc) => (
                    <button
                      key={svc}
                      type="button"
                      onClick={() => {
                        setSelectedService(svc);
                        setIsServiceDropdownOpen(false);
                      }}
                      className={`w-full px-2.5 py-1.5 text-left text-xs rounded-lg flex items-center justify-between transition-colors ${
                        selectedService === svc
                          ? 'bg-[#F4EEFF] text-[#6C3BFF] font-semibold'
                          : 'hover:bg-neutral-50 text-neutral-700'
                      }`}
                    >
                      <span className="truncate">{svc}</span>
                      {selectedService === svc && <Check className="w-3.5 h-3.5 text-[#6C3BFF]" />}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Shop Dropdown */}
            <div className="relative">
              <label className="block text-[11px] text-neutral-500 font-medium mb-1">
                Shop
              </label>
              <button
                type="button"
                onClick={() => {
                  setIsShopDropdownOpen((prev) => !prev);
                  setIsServiceDropdownOpen(false);
                }}
                className="w-full h-10 px-3 bg-neutral-50 hover:bg-neutral-100/90 border border-neutral-200 rounded-xl flex items-center justify-between text-xs text-[#111113] font-medium transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2 truncate">
                  <Building2 className="w-3.5 h-3.5 text-neutral-600 shrink-0" />
                  <span className="truncate">{selectedShop}</span>
                </div>
                <ChevronDown className="w-4 h-4 text-neutral-400 shrink-0 ml-1" />
              </button>

              {isShopDropdownOpen && (
                <div className="absolute top-full left-0 mt-1 z-30 w-full bg-white rounded-xl border border-neutral-200 shadow-xl overflow-hidden p-1">
                  {scheduleData.shops.map((shop) => (
                    <button
                      key={shop}
                      type="button"
                      onClick={() => {
                        setSelectedShop(shop);
                        setIsShopDropdownOpen(false);
                      }}
                      className={`w-full px-2.5 py-1.5 text-left text-xs rounded-lg flex items-center justify-between transition-colors ${
                        selectedShop === shop
                          ? 'bg-[#F4EEFF] text-[#6C3BFF] font-semibold'
                          : 'hover:bg-neutral-50 text-neutral-700'
                      }`}
                    >
                      <span className="truncate">{shop}</span>
                      {selectedShop === shop && <Check className="w-3.5 h-3.5 text-[#6C3BFF]" />}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Section: Pick a window */}
          <div className="space-y-1.5">
            <div className="text-[11px] text-neutral-500 font-medium">Pick a window</div>
            <div className="grid grid-cols-3 gap-2.5">
              {scheduleData.windows.map((win) => {
                const isSelected = selectedWindowId === win.id;
                return (
                  <button
                    key={win.id}
                    type="button"
                    onClick={() => setSelectedWindowId(win.id)}
                    className={`p-3 rounded-2xl text-left border transition-all flex flex-col justify-between cursor-pointer ${
                      isSelected
                        ? 'border-2 border-[#6C3BFF] bg-[#FAF8FE] shadow-xs'
                        : 'border-neutral-200/90 bg-white hover:bg-neutral-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 w-full">
                      <span className="text-xs font-semibold text-neutral-700">
                        {win.dateDay}
                      </span>
                      {win.isBest ? (
                        <span className="text-[10px] font-bold px-1.5 py-0.2 rounded-full bg-[#E8F8CE] text-[#3B6506]">
                          Best
                        </span>
                      ) : (
                        <span
                          className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center ${
                            isSelected
                              ? 'border-[#6C3BFF] bg-[#6C3BFF]'
                              : 'border-neutral-300 bg-white'
                          }`}
                        >
                          {isSelected && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                        </span>
                      )}
                    </div>

                    <div className="text-[22px] font-bold text-[#111113] tracking-tight mt-1 leading-none">
                      {win.time}
                    </div>

                    <div
                      className={`text-[11px] mt-1 leading-tight ${
                        isSelected && win.isBest ? 'text-[#6C3BFF] font-medium' : 'text-neutral-500'
                      }`}
                    >
                      {win.impact}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Section: Do at the same visit */}
          {scheduleData.sameVisitAddons.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] text-neutral-500 font-medium">Do at the same visit</div>
              <div className="bg-[#F8F9FA] rounded-2xl p-3 border border-neutral-200/70 flex flex-col gap-2.5">
                {scheduleData.sameVisitAddons.map((addon) => {
                  const checked = !!selectedAddons[addon.id];
                  return (
                    <label
                      key={addon.id}
                      className="flex items-start gap-2.5 cursor-pointer group"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => handleToggleAddon(addon.id)}
                        className="mt-0.5 rounded border-neutral-300 text-[#6C3BFF] focus:ring-[#6C3BFF] cursor-pointer"
                      />
                      <div className="flex-1 text-xs">
                        <div className="font-semibold text-[#111113] group-hover:text-[#6C3BFF] transition-colors">
                          {addon.name}
                        </div>
                        <div className="text-[11px] text-neutral-400 font-normal">
                          {addon.desc}
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {/* Availability Status Message */}
          <div className="flex items-center gap-2 px-1">
            <Calendar className="w-4 h-4 text-[#10B981] shrink-0" />
            <span className="text-xs text-[#10B981] font-medium">
              {activeWindow?.availabilityMessage}
            </span>
          </div>

          {/* Modal Footer */}
          <div className="flex items-center justify-between pt-2 border-t border-neutral-100">
            <div className="flex items-center gap-1.5 text-neutral-400">
              <ShieldCheck className="w-4 h-4 text-neutral-400" />
              <span className="text-[11px] text-neutral-500">
                {vehicle.assignedDriver
                  ? `${vehicle.assignedDriver.name.split(' ')[0]} and the shop get the booking`
                  : 'The shop gets the booking'}
              </span>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-full border border-neutral-200 text-xs font-medium text-neutral-700 hover:bg-neutral-50 transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleBook}
                className="px-5 py-2.5 rounded-full bg-[#6C3BFF] hover:bg-[#582CD6] text-white text-xs font-semibold shadow-xs transition-colors cursor-pointer disabled:opacity-60 flex items-center gap-1.5"
              >
                {isSubmitting ? (
                  <span>Booking...</span>
                ) : (
                  <span>
                    Book {shortDay}, {activeWindow?.time}
                  </span>
                )}
              </button>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
