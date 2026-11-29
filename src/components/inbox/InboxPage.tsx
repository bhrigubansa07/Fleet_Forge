import React, { useState, useEffect } from 'react';
import {
  Sparkles,
  Search,
  Plus,
  Bell,
  HelpCircle,
  FileText,
  Phone,
  MoreHorizontal,
  Send,
  Paperclip,
  Package,
  AlertTriangle,
  Link2,
  ExternalLink,
  Clock,
  ShieldCheck,
} from 'lucide-react';
import { NavPage } from '../Sidebar';
import { NewMessageModal } from './NewMessageModal';

interface InboxPageProps {
  onNavigate: (page: NavPage) => void;
  onBackToLanding?: () => void;
}

interface ConversationItem {
  id: string;
  name: string;
  avatar: string;
  roleCompany: string;
  shipmentId?: string;
  time: string;
  lastMessage: string;
  isAiDraft?: boolean;
  category: 'customers' | 'drivers' | 'internal';
}

interface MessageItem {
  id: string;
  sender: string;
  time: string;
  text: string;
  isOutgoing: boolean;
  agentBadge?: string;
  isTrackingCard?: boolean;
  trackingUrl?: string;
  shipmentId?: string;
  recipients?: string;
  expires?: string;
}

const CONVERSATIONS: ConversationItem[] = [
  {
    id: 'conv-1',
    name: 'Thomas Reed',
    avatar: '/avatar-marcus.png',
    roleCompany: 'Atlas Home Goods · SF-48612',
    shipmentId: 'SF-48612',
    time: '11:52 AM',
    lastMessage: 'AI draft waiting for approval: Hi Thomas, our driver reached your Davis store...',
    isAiDraft: true,
    category: 'customers',
  },
  {
    id: 'conv-2',
    name: 'Sarah Mitchell',
    avatar: '/avatar-emily.png',
    roleCompany: 'VP Supply Chain · Acme Retail · Email',
    shipmentId: 'SF-48291',
    time: '11:58 AM',
    lastMessage: 'Live tracking shared — SF-48291 (Ethan Cole)',
    category: 'customers',
  },
  {
    id: 'conv-3',
    name: 'David Morgan',
    avatar: '/avatar-luis.png',
    roleCompany: 'Northstar Supply · Booking',
    shipmentId: 'SF-49305',
    time: '9:58 AM',
    lastMessage: "Can we add 6 pallets to Thursday's Stockton run?",
    category: 'customers',
  },
  {
    id: 'conv-4',
    name: 'Amara Okafor',
    avatar: '/avatar-emily.png',
    roleCompany: 'BluePeak Distribution · SF-49340',
    shipmentId: 'SF-49340',
    time: '9:44 AM',
    lastMessage: 'Please move SF-49340 to tomorrow morning if possible.',
    category: 'customers',
  },
  {
    id: 'conv-5',
    name: 'Rachel Adams',
    avatar: '/avatar-emily.png',
    roleCompany: 'Vertex Commerce · SF-48640',
    shipmentId: 'SF-48640',
    time: 'Yesterday',
    lastMessage: 'POD received, thank you for the quick turnaround!',
    category: 'customers',
  },
  {
    id: 'conv-6',
    name: 'Chloe Martin',
    avatar: '/avatar-emily.png',
    roleCompany: 'Summit Foods · Cold chain',
    time: 'Yesterday',
    lastMessage: 'Could you share the reefer temps for the Walnut Creek load?',
    category: 'customers',
  },
];

export const InboxPage: React.FC<InboxPageProps> = ({
  onNavigate,
}) => {
  const [activeTab, setActiveTab] = useState<'customers' | 'drivers' | 'internal' | 'drafts'>('customers');
  const [selectedConvId, setSelectedConvId] = useState<string>('conv-2');
  const [isNewMessageOpen, setIsNewMessageOpen] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [messages, setMessages] = useState<MessageItem[]>([
    {
      id: 'm1',
      sender: 'Sarah Mitchell',
      time: '11:30 AM',
      text: 'Can you confirm the new arrival time for the Sacramento store? Our receiving team leaves the dock at 3:30.',
      isOutgoing: false,
    },
    {
      id: 'm2',
      sender: 'Me',
      time: '11:33 AM',
      text: 'Hi Sarah, SF-48291 is tracking 3:49 PM because of I-80 congestion near Vallejo. We are checking a reroute and will confirm within 15 minutes.',
      isOutgoing: true,
      agentBadge: 'Customer Agent · approved by Dispatch 11:33 AM',
    },
    {
      id: 'm3-tracking',
      sender: 'FleetForge / Live Tracking',
      time: '11:58 AM',
      text: 'Live tracking link shared for shipment SF-48291 with Acme Retail receiving team.',
      isOutgoing: true,
      agentBadge: 'Live Tracking shared · expires in 24 hours after delivery',
      isTrackingCard: true,
      shipmentId: 'SF-48291',
      trackingUrl: 'track.westbayfreight.com/s/48291-k7q',
      recipients: 'Ethan Cole (ethan.cole@acmeretail.com)',
      expires: '24 hours after delivery',
    },
  ]);

  // Load dynamically shared tracking events from localStorage
  useEffect(() => {
    try {
      const storedRaw = localStorage.getItem('fleetforge_tracking_shares');
      if (storedRaw) {
        const shares = JSON.parse(storedRaw);
        if (Array.isArray(shares) && shares.length > 0) {
          const latest = shares[0];
          // Check if already in messages to avoid duplicate
          setMessages((prev) => {
            const hasExisting = prev.some((m) => m.id === `share-${latest.shipmentId}-${latest.timestamp}`);
            if (hasExisting) return prev;
            const newShareMessage: MessageItem = {
              id: `share-${latest.shipmentId}-${latest.timestamp}`,
              sender: 'FleetForge / Live Tracking',
              time: latest.timestamp || 'Just now',
              text: `Live tracking link shared for shipment ${latest.shipmentId}.`,
              isOutgoing: true,
              agentBadge: `Live Tracking shared · expires ${latest.expires}`,
              isTrackingCard: true,
              shipmentId: latest.shipmentId,
              trackingUrl: latest.trackingUrl?.replace('https://', '') || 'track.westbayfreight.com/s/48291-k7q',
              recipients: latest.recipients?.map((r: any) => `${r.name} (${r.email})`).join(', ') || 'Ethan Cole',
              expires: latest.expires,
            };
            return [...prev, newShareMessage];
          });
        }
      }
    } catch (e) {
      console.warn('Error reading tracking shares in Inbox', e);
    }
  }, []);

  const selectedConv = CONVERSATIONS.find((c) => c.id === selectedConvId) || CONVERSATIONS[1];

  const handleSendReply = (e: React.FormEvent) => {
    e.preventDefault();
    if (!replyText.trim()) return;

    setMessages((prev) => [
      ...prev,
      {
        id: `m-${Date.now()}`,
        sender: 'Me',
        time: 'Just now',
        text: replyText.trim(),
        isOutgoing: true,
        agentBadge: 'Sent by Dispatcher',
      },
    ]);
    setReplyText('');
  };

  return (
    <main className="flex-1 min-w-0 flex flex-col p-2.5 sm:p-3.5 lg:p-4 overflow-y-auto bg-white">
      <div className="w-full flex flex-col gap-3 sm:gap-3.5">
        {/* ================================================================
            HEADER: CRM / COMMUNICATION
           ================================================================ */}
        <header className="flex flex-col md:flex-row items-start md:items-center justify-between gap-3 pb-0.5">
          <div>
            <div className="text-[10px] font-mono tracking-wider uppercase text-neutral-400 font-semibold">
              CRM / COMMUNICATION
            </div>
            <h1 className="text-2xl sm:text-[26px] font-semibold tracking-tight text-[#111113] mt-0.5 leading-tight font-sans">
              Inbox
            </h1>
          </div>

          {/* Header Controls */}
          <div className="flex items-center flex-wrap gap-2.5">
            {/* Search */}
            <div className="relative flex items-center bg-[#F3F4F6] rounded-full pl-3.5 pr-3 h-9 sm:h-9.5 text-[12.5px] text-[#111113] w-56 sm:w-68">
              <Search className="w-4 h-4 text-neutral-400 mr-2 pointer-events-none shrink-0" />
              <input
                type="text"
                placeholder="Search shipments, drivers..."
                className="bg-transparent border-none outline-none text-[12.5px] text-[#111113] placeholder-neutral-400 w-full font-sans"
              />
              <span className="text-[10px] font-mono text-neutral-400 font-medium pointer-events-none select-none pl-1 shrink-0">
                ⌘K
              </span>
            </div>

            {/* Templates */}
            <button className="h-9 sm:h-9.5 px-4 bg-white border border-neutral-200/90 hover:bg-neutral-50 text-neutral-800 text-[12px] font-semibold rounded-full shadow-2xs transition-colors flex items-center gap-1.5 cursor-pointer">
              <FileText className="w-3.5 h-3.5 text-neutral-500" />
              <span>Templates</span>
            </button>

            {/* + New Message */}
            <button
              onClick={() => setIsNewMessageOpen(true)}
              className="h-9 sm:h-9.5 px-4.5 bg-[#6C3BFF] hover:bg-[#5828E8] text-white text-[12px] font-semibold rounded-full shadow-xs shadow-[#6C3BFF]/25 transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              <span>New message</span>
            </button>

            {/* Notifications */}
            <button className="relative w-9 h-9 sm:w-9.5 sm:h-9.5 rounded-full border border-neutral-200/90 bg-white flex items-center justify-center text-neutral-700 hover:bg-neutral-50 transition-colors cursor-pointer shadow-2xs">
              <Bell className="w-4 h-4" />
              <span className="absolute -top-1 -right-0.5 bg-[#F0484A] text-white text-[9px] font-bold rounded-full w-4 h-4 flex items-center justify-center shadow-xs">
                12
              </span>
            </button>

            {/* Help */}
            <button className="w-9 h-9 sm:w-9.5 sm:h-9.5 rounded-full border border-neutral-200/90 bg-white flex items-center justify-center text-neutral-700 hover:bg-neutral-50 transition-colors cursor-pointer shadow-2xs">
              <HelpCircle className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* ================================================================
            3-COLUMN INBOX LAYOUT:
            Left (~25%) | Center Chat (~45%) | Right Context (~30%)
           ================================================================ */}
        <div className="flex flex-col lg:flex-row gap-3.5 items-stretch w-full min-h-[740px]">
          {/* -------------------------------------------------------------
              LEFT COLUMN: CONVERSATION LIST (~25%)
             ------------------------------------------------------------- */}
          <div className="w-full lg:w-[25%] shrink-0 flex flex-col gap-2.5">
            {/* Filter Tabs */}
            <div className="flex items-center gap-1 text-[11px] font-medium overflow-x-auto pb-1">
              <button
                onClick={() => setActiveTab('customers')}
                className={`h-7 px-3 rounded-full transition-all cursor-pointer whitespace-nowrap ${
                  activeTab === 'customers'
                    ? 'bg-[#111113] text-white font-bold'
                    : 'bg-white border border-neutral-200 text-neutral-600 hover:bg-neutral-100'
                }`}
              >
                Customers
              </button>
              <button
                onClick={() => setActiveTab('drivers')}
                className={`h-7 px-3 rounded-full transition-all cursor-pointer whitespace-nowrap ${
                  activeTab === 'drivers'
                    ? 'bg-[#111113] text-white font-bold'
                    : 'bg-white border border-neutral-200 text-neutral-600 hover:bg-neutral-100'
                }`}
              >
                Drivers
              </button>
              <button
                onClick={() => setActiveTab('internal')}
                className={`h-7 px-3 rounded-full transition-all cursor-pointer whitespace-nowrap ${
                  activeTab === 'internal'
                    ? 'bg-[#111113] text-white font-bold'
                    : 'bg-white border border-neutral-200 text-neutral-600 hover:bg-neutral-100'
                }`}
              >
                Internal
              </button>
              <button
                onClick={() => setActiveTab('drafts')}
                className={`h-7 px-2.5 rounded-full transition-all cursor-pointer whitespace-nowrap ${
                  activeTab === 'drafts'
                    ? 'bg-[#111113] text-white font-bold'
                    : 'bg-white border border-neutral-200 text-[#6C3BFF] font-semibold hover:bg-neutral-100'
                }`}
              >
                AI drafts · 4
              </button>
            </div>

            {/* Conversation Cards List */}
            <div className="space-y-2 overflow-y-auto max-h-[670px] pr-0.5">
              {CONVERSATIONS.map((conv) => {
                const isSelected = conv.id === selectedConvId;

                return (
                  <div
                    key={conv.id}
                    onClick={() => setSelectedConvId(conv.id)}
                    className={`rounded-2xl p-3 sm:p-3.5 transition-all cursor-pointer relative bg-white ${
                      isSelected
                        ? 'border-2 border-[#6C3BFF] shadow-sm ring-2 ring-[#6C3BFF]/15'
                        : 'border border-neutral-200/90 shadow-2xs hover:border-neutral-300'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <img
                        src={conv.avatar}
                        alt={conv.name}
                        className="w-8 h-8 rounded-full object-cover shrink-0 mt-0.5"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-[#111113] truncate">
                            {conv.name}
                          </span>
                          <span className="text-[10.5px] text-neutral-400 font-mono shrink-0 pl-1">
                            {conv.time}
                          </span>
                        </div>

                        <div className="text-[10.5px] text-neutral-400 truncate mt-0.5">
                          {conv.roleCompany}
                        </div>

                        <p className={`text-[11.5px] mt-1 line-clamp-2 leading-snug ${conv.isAiDraft ? 'text-[#6C3BFF] font-medium' : 'text-neutral-600'}`}>
                          {conv.lastMessage}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* -------------------------------------------------------------
              CENTER COLUMN: ACTIVE CHAT CONVERSATION (~45%)
             ------------------------------------------------------------- */}
          <div className="w-full lg:w-[45%] flex-1 min-w-0 flex flex-col bg-[#F9FAFB] rounded-[22px] border border-neutral-200/80 shadow-2xs overflow-hidden">
            {/* Conversation Header */}
            <div className="bg-white px-4 py-3 border-b border-neutral-200/80 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <img
                  src={selectedConv.avatar}
                  alt={selectedConv.name}
                  className="w-8 h-8 rounded-full object-cover"
                />
                <div>
                  <div className="text-xs font-bold text-[#111113]">{selectedConv.name}</div>
                  <div className="text-[10.5px] text-neutral-400">{selectedConv.roleCompany}</div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {selectedConv.shipmentId && (
                  <button
                    onClick={() => onNavigate('dispatch')}
                    className="flex items-center gap-1.5 bg-[#F5F2FF] border border-[#E0D7FE] text-[#6C3BFF] px-2.5 py-1 rounded-full text-[11px] font-semibold hover:bg-[#EBE5FD] transition-colors cursor-pointer"
                  >
                    <Package className="w-3 h-3" />
                    <span>{selectedConv.shipmentId}</span>
                  </button>
                )}
                <button className="w-7 h-7 rounded-full hover:bg-neutral-100 flex items-center justify-center text-neutral-600 transition-colors cursor-pointer">
                  <Phone className="w-3.5 h-3.5" />
                </button>
                <button className="w-7 h-7 rounded-full hover:bg-neutral-100 flex items-center justify-center text-neutral-600 transition-colors cursor-pointer">
                  <MoreHorizontal className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Chat Messages Feed */}
            <div className="flex-1 p-4 overflow-y-auto space-y-4">
              <div className="flex items-center justify-center">
                <span className="text-[9.5px] font-mono uppercase tracking-wider text-neutral-400 bg-neutral-200/60 px-2 py-0.5 rounded-full">
                  TODAY
                </span>
              </div>

              {messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex flex-col ${m.isOutgoing ? 'items-end' : 'items-start'}`}
                >
                  <div className="flex items-center gap-2 text-[10.5px] text-neutral-400 mb-1 px-1">
                    <span>{m.sender}</span>
                    <span>·</span>
                    <span className="font-mono">{m.time}</span>
                  </div>

                  {m.isTrackingCard ? (
                    <div className="bg-white border-2 border-[#6C3BFF]/40 rounded-2xl p-4 text-xs max-w-md shadow-sm text-left">
                      <div className="flex items-center gap-2 pb-2 border-b border-neutral-100">
                        <div className="w-5 h-5 rounded-full bg-[#6C3BFF] text-white flex items-center justify-center shrink-0">
                          <Link2 className="w-3 h-3" />
                        </div>
                        <span className="font-bold text-[#111113] text-xs">
                          Live tracking shared — {m.shipmentId || 'SF-48291'}
                        </span>
                      </div>

                      <p className="text-neutral-600 mt-2 text-[11px] leading-relaxed">
                        {m.text}
                      </p>

                      <div className="mt-2.5 bg-[#F5F2FF] border border-[#E0D7FE] rounded-xl p-2.5 flex items-center justify-between font-mono text-[11px]">
                        <span className="text-[#6C3BFF] font-semibold truncate pr-2">
                          {m.trackingUrl || 'track.westbayfreight.com/s/48291-k7q'}
                        </span>
                        <span className="text-[9.5px] bg-white border border-[#E0D7FE] px-2 py-0.5 rounded-full text-neutral-600 font-sans font-medium shrink-0">
                          Secure Link
                        </span>
                      </div>

                      <div className="mt-2.5 flex flex-col gap-1 text-[10.5px] text-neutral-500">
                        <div className="flex items-center justify-between">
                          <span>Recipient:</span>
                          <span className="font-semibold text-neutral-800">{m.recipients || 'Ethan Cole'}</span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span>Expires:</span>
                          <span className="font-semibold text-neutral-800">{m.expires || '24 hours after delivery'}</span>
                        </div>
                      </div>

                      {/* Open Tracking Link Action */}
                      <div className="mt-3 pt-2.5 border-t border-neutral-100 flex items-center justify-between">
                        <span className="text-[10px] text-emerald-600 font-semibold flex items-center gap-1">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                          Live Tracking Active
                        </span>
                        <button
                          type="button"
                          onClick={() => onNavigate('tracking')}
                          className="inline-flex items-center gap-1.5 bg-[#6C3BFF] hover:bg-[#5828E8] text-white text-[11px] font-semibold px-3 py-1.5 rounded-full shadow-2xs transition-colors cursor-pointer"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>Open Tracking Link</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div
                      className={`p-3.5 rounded-2xl text-xs max-w-md leading-relaxed shadow-2xs ${
                        m.isOutgoing
                          ? 'bg-[#111113] text-white rounded-tr-xs'
                          : 'bg-white text-neutral-800 border border-neutral-200/80 rounded-tl-xs'
                      }`}
                    >
                      {m.text}
                    </div>
                  )}

                  {m.agentBadge && (
                    <div className="flex items-center gap-1 text-[10px] text-[#6C3BFF] font-medium mt-1 px-1">
                      <Sparkles className="w-2.5 h-2.5 fill-[#6C3BFF]" />
                      <span>{m.agentBadge}</span>
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Message Composer */}
            <form onSubmit={handleSendReply} className="p-3 bg-white border-t border-neutral-200/80 flex items-center gap-2">
              <button
                type="button"
                className="w-8 h-8 rounded-full hover:bg-neutral-100 flex items-center justify-center text-neutral-400 hover:text-neutral-700 transition-colors cursor-pointer"
              >
                <Paperclip className="w-4 h-4" />
              </button>

              <input
                type="text"
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                placeholder="Write a reply..."
                className="flex-1 bg-[#F9FAFB] border border-neutral-200 rounded-full px-4 py-2 text-xs text-neutral-800 placeholder-neutral-400 outline-none"
              />

              <button
                type="submit"
                className="w-8 h-8 rounded-full bg-[#6C3BFF] hover:bg-[#5828E8] text-white flex items-center justify-center transition-colors shadow-xs shadow-[#6C3BFF]/25 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>

          {/* -------------------------------------------------------------
              RIGHT COLUMN: SHIPMENT & CUSTOMER CONTEXT (~30%)
             ------------------------------------------------------------- */}
          <div className="w-full lg:w-[30%] shrink-0 flex flex-col gap-3">
            {/* Shipment Card Section */}
            <div className="bg-white border border-neutral-200/90 rounded-2xl p-4 shadow-2xs flex flex-col gap-3">
              <span className="text-[10px] font-mono uppercase tracking-wider text-neutral-400 font-bold block">
                SHIPMENT
              </span>

              {/* Exact Card Design for SF-48291 */}
              <div className="border border-neutral-200/90 rounded-2xl p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-[13px] font-bold text-[#111113]">SF-48291</span>
                  <span className="inline-flex items-center gap-1 bg-[#FFFBEB] text-[#B45309] text-[10.5px] font-semibold px-2.5 py-0.5 rounded-full border border-[#FDE68A]/60">
                    <AlertTriangle className="w-2.5 h-2.5 text-[#B45309]" />
                    <span>At Risk</span>
                  </span>
                </div>

                <div className="flex items-center gap-2 mt-2">
                  <div className="w-7 h-7 rounded-lg bg-[#6C3BFF] text-white flex items-center justify-center text-xs font-bold shadow-xs">
                    📦
                  </div>
                  <div>
                    <span className="text-xs font-bold text-[#111113]">Acme Retail</span>
                    <span className="text-neutral-400 font-normal text-[11px] ml-1.5">• 14 pallets</span>
                  </div>
                </div>

                {/* Location Container */}
                <div className="mt-2.5 bg-[#F8F9FA] rounded-xl px-3 py-2 flex flex-col justify-between">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-[#111113]" />
                      <span className="font-medium text-[#111113]">Oakland, CA</span>
                    </div>
                    <span className="text-neutral-400 text-[11px]">09:14</span>
                  </div>
                  <div className="ml-[3px] my-0.5 w-[2px] h-2.5 bg-neutral-200" />
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full border-2 border-[#6C3BFF] bg-white" />
                      <span className="font-medium text-[#111113]">Sacramento, CA</span>
                    </div>
                    <span className="font-semibold text-[#B45309] text-[11px]">15:49</span>
                  </div>
                </div>

                {/* Bottom Driver */}
                <div className="mt-2.5 pt-2 border-t border-neutral-100 flex items-center justify-between text-xs">
                  <div className="flex items-center gap-1.5">
                    <img src="/avatar-marcus.png" alt="Marcus" className="w-5 h-5 rounded-full object-cover" />
                    <span className="font-medium text-neutral-700">Marcus Johnson</span>
                  </div>
                  <span className="text-[#B45309] font-semibold text-[11px]">Medium</span>
                </div>
              </div>
            </div>

            {/* Customer Details Card */}
            <div className="bg-white border border-neutral-200/90 rounded-2xl p-4 shadow-2xs flex flex-col gap-3">
              <span className="text-[10px] font-mono uppercase tracking-wider text-neutral-400 font-bold block">
                CUSTOMER
              </span>

              <div className="space-y-2 text-xs">
                <div>
                  <div className="text-[10px] text-neutral-400 uppercase font-mono">Account</div>
                  <div className="font-bold text-[#111113] mt-0.5">Acme Retail · Enterprise</div>
                </div>

                <div>
                  <div className="text-[10px] text-neutral-400 uppercase font-mono">Primary Contact</div>
                  <div className="font-semibold text-[#111113] mt-0.5">Sarah Mitchell</div>
                  <div className="text-[10.5px] text-neutral-500">VP Supply Chain · s.mitchell@acmeretail.com</div>
                </div>

                <div>
                  <div className="text-[10px] text-neutral-400 uppercase font-mono">On-Time SLA</div>
                  <div className="font-semibold text-[#199B62] mt-0.5">98.5% required · currently 99.1%</div>
                </div>

                <div>
                  <div className="text-[10px] text-neutral-400 uppercase font-mono">Volume</div>
                  <div className="font-medium text-neutral-700 mt-0.5">42 loads / month on NorCal corridor</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* New Message Modal */}
      <NewMessageModal
        isOpen={isNewMessageOpen}
        onClose={() => setIsNewMessageOpen(false)}
      />
    </main>
  );
};
