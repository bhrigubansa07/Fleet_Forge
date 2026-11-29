import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import {
  X,
  Link2,
  Check,
  Clock,
  ChevronDown,
  UserPlus,
  ShieldCheck,
  CheckCircle2,
  Copy,
} from 'lucide-react';
import { EASE_PREMIUM } from '../../utils/motionVariants';

export interface Recipient {
  id: string;
  name: string;
  role: string;
  email: string;
  avatar: string;
  selected: boolean;
}

export interface SharedTrackingData {
  shipmentId: string;
  customerName: string;
  trackingUrl: string;
  recipients: { name: string; email: string }[];
  permissions: {
    liveMapAndEta: boolean;
    reeferTemperature: boolean;
    driverNameAndPhone: boolean;
  };
  expires: string;
  timestamp: string;
}

interface ShareLiveTrackingModalProps {
  isOpen: boolean;
  onClose: () => void;
  shipmentId?: string;
  customerName?: string;
  initialTrackingUrl?: string;
  hasReeferTelemetry?: boolean;
  onSendSuccess?: (data: SharedTrackingData) => void;
}

export const ShareLiveTrackingModal: React.FC<ShareLiveTrackingModalProps> = ({
  isOpen,
  onClose,
  shipmentId = 'SF-48291',
  customerName = 'Acme Retail',
  initialTrackingUrl = 'track.westbayfreight.com/s/48291-k7q',
  hasReeferTelemetry = true,
  onSendSuccess,
}) => {
  const shouldReduceMotion = useReducedMotion();

  // State
  const [trackingUrl, setTrackingUrl] = useState(initialTrackingUrl);
  const [isCopied, setIsCopied] = useState(false);
  const [recipients, setRecipients] = useState<Recipient[]>([
    {
      id: 'rec-1',
      name: 'Ethan Cole',
      role: 'Receiving manager · Sacramento',
      email: 'ethan.cole@acmeretail.com',
      avatar: '/avatar-marcus.png',
      selected: true,
    },
    {
      id: 'rec-2',
      name: 'Zoe Turner',
      role: 'Accounts payable',
      email: 'zoe.turner@acmeretail.com',
      avatar: '/avatar-sarah.png',
      selected: false,
    },
  ]);

  // Adding recipient inline
  const [isAddingRecipient, setIsAddingRecipient] = useState(false);
  const [newRecipientName, setNewRecipientName] = useState('');
  const [newRecipientContact, setNewRecipientContact] = useState('');

  // What they can see
  const [liveMapAndEta, setLiveMapAndEta] = useState(true);
  const [reeferTemperature, setReeferTemperature] = useState(hasReeferTelemetry);
  const [driverNameAndPhone, setDriverNameAndPhone] = useState(false);

  // Link expiration
  const [expiration, setExpiration] = useState('24 hours after delivery');
  const [isExpirationOpen, setIsExpirationOpen] = useState(false);

  // Sending status
  const [isSending, setIsSending] = useState(false);

  // Keyboard escape
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  // Reset copied status after 2.5s
  useEffect(() => {
    if (isCopied) {
      const timer = setTimeout(() => setIsCopied(false), 2500);
      return () => clearTimeout(timer);
    }
  }, [isCopied]);

  const handleCopyLink = () => {
    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(`https://${trackingUrl}`).catch(() => {});
    }
    setIsCopied(true);
  };

  const handleToggleRecipient = (id: string) => {
    setRecipients((prev) =>
      prev.map((r) => (r.id === id ? { ...r, selected: !r.selected } : r))
    );
  };

  const handleAddRecipient = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRecipientName.trim()) return;

    const newRec: Recipient = {
      id: `rec-${Date.now()}`,
      name: newRecipientName.trim(),
      role: 'Customer Contact',
      email: newRecipientContact.trim() || 'contact@acmeretail.com',
      avatar: '/avatar-luis.png',
      selected: true,
    };

    setRecipients((prev) => [...prev, newRec]);
    setNewRecipientName('');
    setNewRecipientContact('');
    setIsAddingRecipient(false);
  };

  const selectedRecipients = recipients.filter((r) => r.selected);

  // Dynamic Send button text based on selected recipients
  const getSendButtonText = () => {
    if (selectedRecipients.length === 0) return 'Send tracking link';
    if (selectedRecipients.length === 1) {
      const firstName = selectedRecipients[0].name.split(' ')[0];
      return `Send to ${firstName}`;
    }
    return `Send to ${selectedRecipients.length} recipients`;
  };

  const handleSend = () => {
    setIsSending(true);

    const sharePayload: SharedTrackingData = {
      shipmentId,
      customerName,
      trackingUrl: `https://${trackingUrl}`,
      recipients: selectedRecipients.map((r) => ({ name: r.name, email: r.email })),
      permissions: {
        liveMapAndEta,
        reeferTemperature,
        driverNameAndPhone,
      },
      expires: expiration,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    // Store in localStorage for permanent session consistency and Inbox synchronization
    try {
      const existingRaw = localStorage.getItem('fleetforge_tracking_shares');
      const existing = existingRaw ? JSON.parse(existingRaw) : [];
      localStorage.setItem(
        'fleetforge_tracking_shares',
        JSON.stringify([sharePayload, ...existing])
      );
    } catch (e) {
      console.warn('Could not persist tracking share to localStorage', e);
    }

    if (onSendSuccess) {
      onSendSuccess(sharePayload);
    }

    setTimeout(() => {
      setIsSending(false);
      onClose();
    }, 400);
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[1000] flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          {/* Backdrop with Blur */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/45 backdrop-blur-md"
            aria-hidden="true"
          />

          {/* Modal Container */}
          <motion.div
            initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.95, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.3, ease: EASE_PREMIUM }}
            className="relative w-full max-w-[490px] bg-white rounded-[26px] p-5 sm:p-7 shadow-[0_25px_60px_-15px_rgba(0,0,0,0.22)] border border-neutral-100 z-10 select-none overflow-hidden"
          >
            {/* Header: Title and Close */}
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-xl sm:text-[22px] font-bold tracking-tight text-[#111113]">
                  Share live tracking
                </h2>
                <p className="text-xs sm:text-[13px] text-neutral-500 mt-1 leading-snug">
                  Send {customerName} a link to {shipmentId}. They see the live map and ETA, never your rates or other loads.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="w-7 h-7 rounded-full bg-neutral-100 hover:bg-neutral-200 text-neutral-500 flex items-center justify-center transition-colors cursor-pointer shrink-0 ml-3"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Section 1: Tracking link */}
            <div className="mt-5">
              <label className="block text-[10px] font-mono uppercase text-neutral-400 font-semibold tracking-wider mb-1.5">
                Tracking link
              </label>
              <div className="bg-[#F5F5F3] border border-neutral-200/70 rounded-full px-3.5 py-1.5 flex items-center justify-between shadow-2xs">
                <div className="flex items-center gap-2 min-w-0 pr-2">
                  <Link2 className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
                  <span className="text-xs font-mono text-[#111113] truncate font-medium">
                    {trackingUrl}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleCopyLink}
                  className={`px-3 py-1 rounded-full text-xs font-semibold transition-all shadow-2xs cursor-pointer shrink-0 ${
                    isCopied
                      ? 'bg-[#10B981] text-white'
                      : 'bg-white hover:bg-neutral-50 text-neutral-700 border border-neutral-200/80'
                  }`}
                >
                  {isCopied ? 'Copied' : 'Copy'}
                </button>
              </div>
            </div>

            {/* Section 2: Send to */}
            <div className="mt-5">
              <label className="block text-[10px] font-mono uppercase text-neutral-400 font-semibold tracking-wider mb-2">
                Send to
              </label>
              
              <div className="border border-neutral-200/80 rounded-2xl p-2.5 space-y-2 bg-white">
                {recipients.map((recipient) => (
                  <div
                    key={recipient.id}
                    onClick={() => handleToggleRecipient(recipient.id)}
                    className="flex items-center gap-3 p-1.5 rounded-xl hover:bg-neutral-50/80 transition-colors cursor-pointer"
                  >
                    {/* Checkbox */}
                    <div
                      className={`w-4.5 h-4.5 rounded-md flex items-center justify-center transition-all ${
                        recipient.selected
                          ? 'bg-[#6C3BFF] text-white shadow-2xs'
                          : 'border border-neutral-300 bg-white'
                      }`}
                    >
                      {recipient.selected && <Check className="w-3 h-3 stroke-[3]" />}
                    </div>

                    {/* Avatar */}
                    <img
                      src={recipient.avatar}
                      alt={recipient.name}
                      className="w-8 h-8 rounded-full object-cover border border-neutral-200 shadow-2xs shrink-0"
                    />

                    {/* Details */}
                    <div className="flex-1 min-w-0">
                      <div className="text-xs font-bold text-[#111113] leading-tight">
                        {recipient.name}
                      </div>
                      <div className="text-[10px] text-neutral-400 truncate mt-0.5">
                        {recipient.role} · {recipient.email}
                      </div>
                    </div>
                  </div>
                ))}

                {/* Add someone by email or phone action */}
                {!isAddingRecipient ? (
                  <button
                    type="button"
                    onClick={() => setIsAddingRecipient(true)}
                    className="text-xs font-semibold text-[#6C3BFF] hover:underline flex items-center gap-1.5 pt-1.5 pl-1.5 cursor-pointer"
                  >
                    <span className="text-base leading-none font-normal">+</span>
                    <span>Add someone by email or phone</span>
                  </button>
                ) : (
                  <form onSubmit={handleAddRecipient} className="pt-2 border-t border-neutral-100 flex flex-col gap-2">
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        placeholder="Full name"
                        value={newRecipientName}
                        onChange={(e) => setNewRecipientName(e.target.value)}
                        className="text-xs border border-neutral-200 rounded-lg px-2.5 py-1.5 outline-none focus:border-[#6C3BFF]"
                        autoFocus
                      />
                      <input
                        type="text"
                        placeholder="Email or phone"
                        value={newRecipientContact}
                        onChange={(e) => setNewRecipientContact(e.target.value)}
                        className="text-xs border border-neutral-200 rounded-lg px-2.5 py-1.5 outline-none focus:border-[#6C3BFF]"
                      />
                    </div>
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setIsAddingRecipient(false)}
                        className="text-[11px] text-neutral-400 hover:text-neutral-600 px-2 py-1 cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={!newRecipientName.trim()}
                        className="text-[11px] bg-[#6C3BFF] text-white font-semibold px-3 py-1 rounded-lg hover:bg-[#5B2FE6] disabled:opacity-50 cursor-pointer"
                      >
                        Add
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </div>

            {/* Section 3: What they can see */}
            <div className="mt-5">
              <label className="block text-[10px] font-mono uppercase text-neutral-400 font-semibold tracking-wider mb-2">
                What they can see
              </label>

              <div className="bg-[#F5F5F3] rounded-2xl p-3.5 space-y-3.5">
                {/* Option 1: Live map and ETA */}
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-xs font-bold text-[#111113]">Live map and ETA</div>
                    <div className="text-[10px] text-neutral-400 mt-0.5">Updates every 2 minutes</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setLiveMapAndEta(!liveMapAndEta)}
                    className={`w-10 h-5.5 rounded-full transition-colors relative cursor-pointer ${
                      liveMapAndEta ? 'bg-[#6C3BFF]' : 'bg-neutral-300'
                    }`}
                  >
                    <span
                      className={`block w-4 h-4 rounded-full bg-white shadow-xs transition-transform transform ${
                        liveMapAndEta ? 'translate-x-5' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                {/* Option 2: Reefer temperature */}
                {hasReeferTelemetry && (
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-xs font-bold text-[#111113]">Reefer temperature</div>
                      <div className="text-[10px] text-neutral-400 mt-0.5">Set point 34°F and the last 6 hours</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setReeferTemperature(!reeferTemperature)}
                      className={`w-10 h-5.5 rounded-full transition-colors relative cursor-pointer ${
                        reeferTemperature ? 'bg-[#6C3BFF]' : 'bg-neutral-300'
                      }`}
                    >
                      <span
                        className={`block w-4 h-4 rounded-full bg-white shadow-xs transition-transform transform ${
                          reeferTemperature ? 'translate-x-5' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>
                )}

                {/* Option 3: Driver name and phone */}
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-xs font-bold text-[#111113]">Driver name and phone</div>
                    <div className="text-[10px] text-neutral-400 mt-0.5">Off by default for driver privacy</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDriverNameAndPhone(!driverNameAndPhone)}
                    className={`w-10 h-5.5 rounded-full transition-colors relative cursor-pointer ${
                      driverNameAndPhone ? 'bg-[#6C3BFF]' : 'bg-neutral-300'
                    }`}
                  >
                    <span
                      className={`block w-4 h-4 rounded-full bg-white shadow-xs transition-transform transform ${
                        driverNameAndPhone ? 'translate-x-5' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>
              </div>
            </div>

            {/* Section 4: Link expires */}
            <div className="mt-5 relative">
              <label className="block text-[10px] font-mono uppercase text-neutral-400 font-semibold tracking-wider mb-1.5">
                Link expires
              </label>

              <button
                type="button"
                onClick={() => setIsExpirationOpen(!isExpirationOpen)}
                className="w-full bg-[#F5F5F3] border border-neutral-200/70 rounded-xl px-3.5 py-2.5 flex items-center justify-between text-xs font-medium text-[#111113] cursor-pointer hover:bg-neutral-100 transition-colors"
              >
                <div className="flex items-center gap-2">
                  <Clock className="w-3.5 h-3.5 text-neutral-500" />
                  <span>{expiration}</span>
                </div>
                <ChevronDown className={`w-3.5 h-3.5 text-neutral-400 transition-transform ${isExpirationOpen ? 'rotate-180' : ''}`} />
              </button>

              {isExpirationOpen && (
                <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-neutral-200 rounded-xl shadow-lg z-20 py-1 text-xs">
                  {[
                    '24 hours after delivery',
                    '48 hours after delivery',
                    '7 days',
                    'Custom expiration',
                  ].map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => {
                        setExpiration(opt);
                        setIsExpirationOpen(false);
                      }}
                      className={`w-full px-3.5 py-2 text-left hover:bg-neutral-50 flex items-center justify-between cursor-pointer ${
                        expiration === opt ? 'font-bold text-[#6C3BFF] bg-purple-50/50' : 'text-neutral-700'
                      }`}
                    >
                      <span>{opt}</span>
                      {expiration === opt && <Check className="w-3.5 h-3.5 text-[#6C3BFF]" />}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Section 5: Footer */}
            <div className="mt-6 pt-4 border-t border-neutral-100 flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="flex items-center gap-1.5 text-[11px] text-neutral-400 select-none">
                <CheckCircle2 className="w-3.5 h-3.5 text-neutral-400" />
                <span>You can turn the link off at any time</span>
              </div>

              <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-full border border-neutral-200 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSend}
                  disabled={isSending}
                  className="px-5 py-2 rounded-full bg-[#6C3BFF] hover:bg-[#5B2FE6] text-white text-xs font-semibold shadow-xs transition-colors cursor-pointer flex items-center gap-1.5"
                >
                  {isSending ? (
                    <span>Sending...</span>
                  ) : (
                    <span>{getSendButtonText()}</span>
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
