import React, { useState } from 'react';
import {
  Sparkles,
  X,
  Package,
  Send,
  Check,
} from 'lucide-react';
import { SharedAnimatedModal } from '../common/SharedAnimatedModal';

interface NewMessageModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSend?: (msg: { channel: string; to: string; subject: string; body: string }) => void;
}

export const NewMessageModal: React.FC<NewMessageModalProps> = ({
  isOpen,
  onClose,
  onSend,
}) => {
  const [recipient, setRecipient] = useState({
    name: 'Rachel Adams',
    company: 'Vertex Commerce',
    avatar: '/avatar-emily.png',
  });
  const [channel, setChannel] = useState<'email' | 'sms'>('email');
  const [selectedShipment, setSelectedShipment] = useState('SF-49412 · Mon, Oct 5');
  const [subject, setSubject] = useState('SF-49412 booked for Monday, Oct 5');
  const [message, setMessage] = useState(
    "Hi Rachel,\n\nSF-49412 is booked for pickup Monday at 8:00 AM from our Oakland DC. Your San Jose receiving closes at 2:30 PM, so we set delivery for 1:00 to 2:30 PM.\n\nYou'll get a live tracking link"
  );
  const [isSent, setIsSent] = useState(false);

  const handleChipClick = (text: string) => {
    setMessage((prev) => `${prev} ${text}`);
  };

  const handleSend = () => {
    setIsSent(true);
    onSend?.({
      channel,
      to: `${recipient.name} (${recipient.company})`,
      subject,
      body: message,
    });
    setTimeout(() => {
      setIsSent(false);
      onClose();
    }, 800);
  };

  return (
    <SharedAnimatedModal isOpen={isOpen} onClose={onClose} maxWidth="max-w-2xl">
      <div className="p-5 sm:p-6 flex flex-col gap-4">
        {/* Header */}
        <div>
          <div className="flex items-center gap-1.5 text-[10.5px] font-mono uppercase tracking-wider text-[#6C3BFF] font-semibold mb-1">
            <Sparkles className="w-3.5 h-3.5 fill-[#6C3BFF] text-[#6C3BFF]" />
            <span>Customer Agent</span>
          </div>
          <h2 className="text-xl sm:text-[23px] font-bold text-[#111113] tracking-tight">
            New message
          </h2>
          <p className="text-[12px] text-neutral-500 mt-0.5">
            Write it yourself or start from the Customer Agent's draft. Nothing sends until you press Send.
          </p>
        </div>

        {/* Form Fields */}
        <div className="space-y-3.5">
          {/* To: Recipient chip */}
          <div>
            <label className="block text-[11px] font-medium text-neutral-600 mb-1">To</label>
            <div className="flex items-center flex-wrap gap-2 bg-[#F9FAFB] border border-neutral-200/90 rounded-xl px-3 py-2 text-xs">
              {recipient && (
                <div className="inline-flex items-center gap-2 bg-white border border-neutral-200/90 rounded-full pl-1 pr-2.5 py-0.5 shadow-2xs">
                  <img
                    src={recipient.avatar}
                    alt={recipient.name}
                    className="w-5 h-5 rounded-full object-cover"
                  />
                  <span className="font-semibold text-neutral-800 text-[11.5px]">
                    {recipient.name} <span className="font-normal text-neutral-400">· {recipient.company}</span>
                  </span>
                  <button
                    onClick={() => setRecipient(null as any)}
                    className="text-neutral-400 hover:text-neutral-700 cursor-pointer ml-0.5"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              )}
              <input
                type="text"
                placeholder="Add people"
                className="bg-transparent border-none outline-none text-xs text-neutral-500 placeholder-neutral-400 flex-1 min-w-[100px]"
              />
            </div>
          </div>

          {/* Channel & About 2-column row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {/* Channel */}
            <div>
              <label className="block text-[11px] font-medium text-neutral-600 mb-1">Channel</label>
              <div className="flex items-center bg-[#F3F4F6] rounded-xl p-1 text-xs font-semibold text-neutral-600">
                <button
                  type="button"
                  onClick={() => setChannel('email')}
                  className={`flex-1 py-1.5 rounded-lg text-center transition-all cursor-pointer ${
                    channel === 'email' ? 'bg-white text-[#111113] shadow-2xs font-bold' : 'hover:text-neutral-900'
                  }`}
                >
                  Email
                </button>
                <button
                  type="button"
                  onClick={() => setChannel('sms')}
                  className={`flex-1 py-1.5 rounded-lg text-center transition-all cursor-pointer ${
                    channel === 'sms' ? 'bg-white text-[#111113] shadow-2xs font-bold' : 'hover:text-neutral-900'
                  }`}
                >
                  SMS
                </button>
              </div>
            </div>

            {/* About Shipment */}
            <div>
              <label className="block text-[11px] font-medium text-neutral-600 mb-1">About</label>
              <div className="relative flex items-center bg-[#F9FAFB] border border-neutral-200/90 rounded-xl px-3 py-2 text-xs">
                <Package className="w-4 h-4 text-[#6C3BFF] mr-2 shrink-0" />
                <select
                  value={selectedShipment}
                  onChange={(e) => setSelectedShipment(e.target.value)}
                  className="bg-transparent border-none outline-none w-full text-xs font-semibold text-[#111113] cursor-pointer"
                >
                  <option value="SF-49412 · Mon, Oct 5">SF-49412 · Mon, Oct 5</option>
                  <option value="SF-48291 · Today, Oct 4">SF-48291 · Today, Oct 4</option>
                  <option value="SF-49281 · Today, Oct 4">SF-49281 · Today, Oct 4</option>
                  <option value="SF-49305 · Thu, Oct 8">SF-49305 · Thu, Oct 8</option>
                </select>
              </div>
            </div>
          </div>

          {/* Subject (for Email) */}
          {channel === 'email' && (
            <div>
              <label className="block text-[11px] font-medium text-neutral-600 mb-1">Subject</label>
              <input
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="w-full bg-[#F5F2FF] border border-[#E0D7FE] rounded-xl px-3.5 py-2 text-xs font-semibold text-[#111113] outline-none"
              />
            </div>
          )}

          {/* Message Body Editor */}
          <div>
            <label className="block text-[11px] font-medium text-neutral-600 mb-1">Message</label>
            <div className="bg-[#F9F7FE] border border-[#E8E1FC] rounded-2xl p-4 flex flex-col justify-between min-h-[170px] gap-3">
              <textarea
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                rows={5}
                className="bg-transparent border-none outline-none w-full text-xs text-neutral-800 leading-relaxed resize-none"
              />

              {/* Suggestion Chips */}
              <div className="flex items-center flex-wrap gap-2 pt-2 border-t border-[#E8E1FC]/80">
                <div className="w-4 h-4 rounded-full bg-[#0F1026] flex items-center justify-center text-[#6C3BFF] shrink-0">
                  <Sparkles className="w-2.5 h-2.5 fill-[#6C3BFF]" />
                </div>
                <button
                  type="button"
                  onClick={() => handleChipClick('Confirmation attached.')}
                  className="bg-white border border-[#E8E1FC] hover:border-[#6C3BFF] text-[#6C3BFF] text-[10.5px] font-semibold px-2.5 py-1 rounded-full shadow-2xs transition-colors cursor-pointer"
                >
                  Confirm time
                </button>
                <button
                  type="button"
                  onClick={() => handleChipClick('Rate confirmation attached.')}
                  className="bg-white border border-[#E8E1FC] hover:border-[#6C3BFF] text-[#6C3BFF] text-[10.5px] font-semibold px-2.5 py-1 rounded-full shadow-2xs transition-colors cursor-pointer"
                >
                  Add the rate confirmation
                </button>
                <button
                  type="button"
                  onClick={() => handleChipClick('Live link: https://ff.link/SF-49412')}
                  className="bg-white border border-[#E8E1FC] hover:border-[#6C3BFF] text-[#6C3BFF] text-[10.5px] font-semibold px-2.5 py-1 rounded-full shadow-2xs transition-colors cursor-pointer"
                >
                  Tracking link
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between pt-3 border-t border-neutral-100 mt-1">
          <div className="flex items-center gap-2 text-[11.5px] text-neutral-400">
            <div className="w-4 h-4 rounded-full bg-neutral-100 flex items-center justify-center text-neutral-500 text-[10px]">
              ✓
            </div>
            <span>Drafted from SF-49412 · edits are yours</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-neutral-600 hover:text-neutral-800 rounded-full hover:bg-neutral-100 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              onClick={handleSend}
              className="px-5 py-2.5 text-xs font-semibold bg-[#6C3BFF] hover:bg-[#5828E8] text-white rounded-full shadow-xs shadow-[#6C3BFF]/25 transition-all flex items-center gap-1.5 cursor-pointer"
            >
              {isSent ? <Check className="w-3.5 h-3.5 stroke-[3]" /> : <Send className="w-3.5 h-3.5" />}
              <span>{isSent ? 'Sent!' : channel === 'email' ? 'Send email' : 'Send SMS'}</span>
            </button>
          </div>
        </div>
      </div>
    </SharedAnimatedModal>
  );
};
