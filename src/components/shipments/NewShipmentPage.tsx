import React, { useState } from 'react';
import {
  ArrowLeft,
  Sparkles,
  FileText,
  Copy,
  Calendar,
  AlertTriangle,
  Building2,
  User,
  Truck,
  Plus,
  Check,
  Bell,
  HelpCircle,
  Lock,
} from 'lucide-react';
import { NavPage } from '../Sidebar';

interface NewShipmentPageProps {
  onNavigate: (page: NavPage) => void;
  onBackToLanding?: () => void;
}

export const NewShipmentPage: React.FC<NewShipmentPageProps> = ({
  onNavigate,
}) => {
  // Form states
  const [customer, setCustomer] = useState('Vertex Commerce');
  const [contact, setContact] = useState('Rachel Adams');
  const [poNumber, setPoNumber] = useState('77341-118');
  const [billTo, setBillTo] = useState('AP · Net 30');

  const [pickupLocation, setPickupLocation] = useState('Oakland DC · Dock 4');
  const [pickupDate, setPickupDate] = useState('Mon, Oct 5');
  const [pickupWindow, setPickupWindow] = useState('8:00 to 10:00 AM');

  const [deliveryLocation, setDeliveryLocation] = useState('Vertex Commerce · San Jose');
  const [deliveryDate, setDeliveryDate] = useState('Mon, Oct 5');
  const [deliveryWindow, setDeliveryWindow] = useState('1:00 to 3:00 PM');

  const [pallets, setPallets] = useState('12');
  const [weight, setWeight] = useState('7,400 lb');
  const [commodity, setCommodity] = useState('Consumer electronics');
  const [equipment, setEquipment] = useState('Dry van 53\'');
  const [specialInstructions, setSpecialInstructions] = useState('Call receiving 30 min out. No lift gate needed.');

  const [assignDriver, setAssignDriver] = useState(true);
  const [bookingConfirmation, setBookingConfirmation] = useState(true);
  const [etaUpdates, setEtaUpdates] = useState(true);

  const [showToast, setShowToast] = useState(false);

  const handleCreateShipment = () => {
    setShowToast(true);
    setTimeout(() => {
      setShowToast(false);
      onNavigate('shipments');
    }, 2200);
  };

  return (
    <main className="flex-1 min-w-0 flex flex-col p-2.5 sm:p-3.5 lg:p-4 overflow-y-auto bg-white relative">
      <div className="w-full flex flex-col gap-3 sm:gap-3.5">
        {/* ================================================================
            HEADER: SHIPMENTS / NEW
           ================================================================ */}
        <header className="flex flex-col md:flex-row items-start md:items-center justify-between gap-3 pb-0.5">
          <div className="flex items-center gap-3">
            <button
              onClick={() => onNavigate('shipments')}
              className="w-8 h-8 rounded-full border border-neutral-200/90 bg-white hover:bg-neutral-50 flex items-center justify-center text-neutral-600 transition-colors cursor-pointer shadow-2xs"
              title="Back to Shipments"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <div className="text-[10px] font-mono tracking-wider uppercase text-neutral-400 font-semibold">
                SHIPMENTS / NEW
              </div>
              <h1 className="text-2xl sm:text-[26px] font-semibold tracking-tight text-[#111113] mt-0.5 leading-tight font-sans">
                New shipment
              </h1>
            </div>
          </div>

          {/* Header Action Controls */}
          <div className="flex items-center flex-wrap gap-2.5">
            <button className="h-9 sm:h-9.5 px-4 bg-white border border-neutral-200/90 hover:bg-neutral-50 text-neutral-800 text-[12px] font-semibold rounded-full shadow-2xs transition-colors flex items-center gap-1.5 cursor-pointer">
              <FileText className="w-3.5 h-3.5 text-neutral-500" />
              <span>Save draft</span>
            </button>

            <button
              onClick={handleCreateShipment}
              className="h-9 sm:h-9.5 px-4.5 bg-[#6C3BFF] hover:bg-[#5828E8] text-white text-[12px] font-semibold rounded-full shadow-xs shadow-[#6C3BFF]/25 transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <Check className="w-4 h-4 stroke-[3]" />
              <span>Create shipment</span>
            </button>

            {/* Notification & Help */}
            <button className="relative w-9 h-9 sm:w-9.5 sm:h-9.5 rounded-full border border-neutral-200/90 bg-white flex items-center justify-center text-neutral-700 hover:bg-neutral-50 transition-colors cursor-pointer shadow-2xs">
              <Bell className="w-4 h-4" />
              <span className="absolute -top-1 -right-0.5 bg-[#F0484A] text-white text-[9px] font-bold rounded-full w-4 h-4 flex items-center justify-center shadow-xs">
                12
              </span>
            </button>
            <button className="w-9 h-9 sm:w-9.5 sm:h-9.5 rounded-full border border-neutral-200/90 bg-white flex items-center justify-center text-neutral-700 hover:bg-neutral-50 transition-colors cursor-pointer shadow-2xs">
              <HelpCircle className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* ================================================================
            AI DOCUMENT EXTRACTION BANNER
           ================================================================ */}
        <div className="bg-[#F5F0FF] border border-[#E8E1FC] rounded-2xl p-3.5 sm:p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-2xs">
          <div className="flex items-center gap-3">
            <div className="w-7 h-7 rounded-full bg-[#0F1026] flex items-center justify-center text-[#6C3BFF] shrink-0 shadow-xs">
              <Sparkles className="w-3.5 h-3.5 fill-[#6C3BFF]" />
            </div>
            <div>
              <div className="text-xs sm:text-[13px] font-bold text-[#111113]">
                Filled from Vertex Commerce rate confirmation
              </div>
              <div className="text-[11px] text-neutral-500 mt-0.5">
                RC-77341.pdf · 14 fields filled · 1 needs a check · <span className="text-[#6C3BFF] font-medium">AI filled fields are tinted violet</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button className="h-8 px-3.5 bg-white border border-[#E8E1FC] hover:bg-neutral-50 text-neutral-800 text-[11.5px] font-semibold rounded-full shadow-2xs transition-colors flex items-center gap-1.5 cursor-pointer">
              <FileText className="w-3.5 h-3.5 text-neutral-500" />
              <span>Replace file</span>
            </button>
            <button className="h-8 px-3.5 bg-white border border-[#E8E1FC] hover:bg-neutral-50 text-neutral-800 text-[11.5px] font-semibold rounded-full shadow-2xs transition-colors flex items-center gap-1.5 cursor-pointer">
              <Copy className="w-3.5 h-3.5 text-neutral-500" />
              <span>Paste email</span>
            </button>
          </div>
        </div>

        {/* ================================================================
            2-COLUMN LAYOUT: FORM (~68%) | PREVIEW & SUGGESTIONS (~32%)
           ================================================================ */}
        <div className="flex flex-col lg:flex-row gap-3.5 items-stretch w-full">
          {/* -------------------------------------------------------------
              LEFT COLUMN: SHIPMENT CREATION FORM (~68%)
             ------------------------------------------------------------- */}
          <div className="w-full lg:w-[68%] flex flex-col gap-3">
            {/* SECTION 01: Customer and reference */}
            <div className="bg-[#F9FAFB] rounded-2xl p-4 sm:p-5 border border-neutral-200/70 shadow-2xs">
              <div className="flex items-center gap-2 mb-3">
                <span className="w-5 h-5 rounded-full bg-[#111113] text-white font-mono text-[10px] font-bold flex items-center justify-center">
                  01
                </span>
                <div>
                  <h2 className="text-xs sm:text-[13px] font-bold text-[#111113]">Customer and reference</h2>
                  <p className="text-[10.5px] text-neutral-400">Who is shipping and how they reference it</p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {/* Customer */}
                <div>
                  <label className="block text-[11px] font-medium text-neutral-600 mb-1">Customer</label>
                  <div className="relative flex items-center bg-[#F5F2FF] border border-[#E0D7FE] rounded-xl px-3 py-2 text-xs">
                    <Building2 className="w-3.5 h-3.5 text-[#6C3BFF] mr-2 shrink-0" />
                    <input
                      type="text"
                      value={customer}
                      onChange={(e) => setCustomer(e.target.value)}
                      className="bg-transparent border-none outline-none w-full text-xs font-semibold text-[#111113]"
                    />
                  </div>
                </div>

                {/* Contact */}
                <div>
                  <label className="block text-[11px] font-medium text-neutral-600 mb-1">Contact</label>
                  <div className="relative flex items-center bg-[#F5F2FF] border border-[#E0D7FE] rounded-xl px-3 py-2 text-xs">
                    <User className="w-3.5 h-3.5 text-[#6C3BFF] mr-2 shrink-0" />
                    <input
                      type="text"
                      value={contact}
                      onChange={(e) => setContact(e.target.value)}
                      className="bg-transparent border-none outline-none w-full text-xs font-semibold text-[#111113]"
                    />
                  </div>
                </div>

                {/* Customer PO */}
                <div>
                  <label className="block text-[11px] font-medium text-neutral-600 mb-1">Customer PO</label>
                  <div className="relative flex items-center bg-[#F5F2FF] border border-[#E0D7FE] rounded-xl px-3 py-2 text-xs">
                    <input
                      type="text"
                      value={poNumber}
                      onChange={(e) => setPoNumber(e.target.value)}
                      className="bg-transparent border-none outline-none w-full text-xs font-semibold text-[#111113] font-mono"
                    />
                  </div>
                </div>

                {/* Bill to */}
                <div>
                  <label className="block text-[11px] font-medium text-neutral-600 mb-1">Bill to</label>
                  <div className="relative flex items-center bg-[#F5F2FF] border border-[#E0D7FE] rounded-xl px-3 py-2 text-xs">
                    <FileText className="w-3.5 h-3.5 text-[#6C3BFF] mr-2 shrink-0" />
                    <input
                      type="text"
                      value={billTo}
                      onChange={(e) => setBillTo(e.target.value)}
                      className="bg-transparent border-none outline-none w-full text-xs font-semibold text-[#111113]"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* SECTION 02: Pickup and delivery */}
            <div className="bg-[#F9FAFB] rounded-2xl p-4 sm:p-5 border border-neutral-200/70 shadow-2xs">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <span className="w-5 h-5 rounded-full bg-[#111113] text-white font-mono text-[10px] font-bold flex items-center justify-center">
                    02
                  </span>
                  <div>
                    <h2 className="text-xs sm:text-[13px] font-bold text-[#111113]">Pickup and delivery</h2>
                    <p className="text-[10.5px] text-neutral-400">41 mi · about 55 min on I-880 S</p>
                  </div>
                </div>

                <button className="text-xs font-semibold text-[#6C3BFF] hover:underline cursor-pointer flex items-center gap-1">
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add a stop</span>
                </button>
              </div>

              {/* Side by side Pickup and Delivery Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {/* PICKUP Card */}
                <div className="bg-white rounded-xl p-3.5 border border-neutral-200/80 shadow-2xs flex flex-col gap-2.5">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-neutral-400 font-bold">
                    PICKUP
                  </span>
                  <div>
                    <label className="block text-[11px] font-medium text-neutral-600 mb-1">Location</label>
                    <div className="flex items-center bg-[#F5F2FF] border border-[#E0D7FE] rounded-xl px-3 py-2 text-xs">
                      <Building2 className="w-3.5 h-3.5 text-[#6C3BFF] mr-2 shrink-0" />
                      <input
                        type="text"
                        value={pickupLocation}
                        onChange={(e) => setPickupLocation(e.target.value)}
                        className="bg-transparent border-none outline-none w-full text-xs font-semibold text-[#111113]"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-medium text-neutral-600 mb-1">Date</label>
                      <div className="flex items-center bg-[#F5F2FF] border border-[#E0D7FE] rounded-xl px-2.5 py-1.5 text-xs">
                        <Calendar className="w-3 h-3 text-[#6C3BFF] mr-1.5 shrink-0" />
                        <input
                          type="text"
                          value={pickupDate}
                          onChange={(e) => setPickupDate(e.target.value)}
                          className="bg-transparent border-none outline-none w-full text-xs font-semibold text-[#111113]"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-neutral-600 mb-1">Window</label>
                      <div className="flex items-center bg-[#F5F2FF] border border-[#E0D7FE] rounded-xl px-2.5 py-1.5 text-xs">
                        <input
                          type="text"
                          value={pickupWindow}
                          onChange={(e) => setPickupWindow(e.target.value)}
                          className="bg-transparent border-none outline-none w-full text-xs font-semibold text-[#111113]"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* DELIVERY Card */}
                <div className="bg-white rounded-xl p-3.5 border border-neutral-200/80 shadow-2xs flex flex-col gap-2.5">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-neutral-400 font-bold">
                    DELIVERY
                  </span>
                  <div>
                    <label className="block text-[11px] font-medium text-neutral-600 mb-1">Location</label>
                    <div className="flex items-center bg-[#F5F2FF] border border-[#E0D7FE] rounded-xl px-3 py-2 text-xs">
                      <Building2 className="w-3.5 h-3.5 text-[#6C3BFF] mr-2 shrink-0" />
                      <input
                        type="text"
                        value={deliveryLocation}
                        onChange={(e) => setDeliveryLocation(e.target.value)}
                        className="bg-transparent border-none outline-none w-full text-xs font-semibold text-[#111113]"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-medium text-neutral-600 mb-1">Date</label>
                      <div className="flex items-center bg-[#F5F2FF] border border-[#E0D7FE] rounded-xl px-2.5 py-1.5 text-xs">
                        <Calendar className="w-3 h-3 text-[#6C3BFF] mr-1.5 shrink-0" />
                        <input
                          type="text"
                          value={deliveryDate}
                          onChange={(e) => setDeliveryDate(e.target.value)}
                          className="bg-transparent border-none outline-none w-full text-xs font-semibold text-[#111113]"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-neutral-600 mb-1">Window</label>
                      <div className="flex items-center bg-amber-50/60 border border-amber-300 rounded-xl px-2.5 py-1.5 text-xs">
                        <input
                          type="text"
                          value={deliveryWindow}
                          onChange={(e) => setDeliveryWindow(e.target.value)}
                          className="bg-transparent border-none outline-none w-full text-xs font-semibold text-amber-900"
                        />
                      </div>
                    </div>
                  </div>
                  {/* Contextual Warning */}
                  <div className="flex items-start gap-1.5 text-[10.5px] text-amber-800 leading-snug pt-0.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                    <span>Receiving closes at 2:30 PM on Mondays. Ask for 1:00 to 2:30 PM?</span>
                  </div>
                </div>
              </div>
            </div>

            {/* SECTION 03: Freight and equipment */}
            <div className="bg-[#F9FAFB] rounded-2xl p-4 sm:p-5 border border-neutral-200/70 shadow-2xs">
              <div className="flex items-center gap-2 mb-3">
                <span className="w-5 h-5 rounded-full bg-[#111113] text-white font-mono text-[10px] font-bold flex items-center justify-center">
                  03
                </span>
                <div>
                  <h2 className="text-xs sm:text-[13px] font-bold text-[#111113]">Freight and equipment</h2>
                  <p className="text-[10.5px] text-neutral-400">What is moving and what it needs</p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {/* Pallets */}
                <div>
                  <label className="block text-[11px] font-medium text-neutral-600 mb-1">Pallets</label>
                  <div className="flex items-center bg-[#F5F2FF] border border-[#E0D7FE] rounded-xl px-3 py-2 text-xs">
                    <input
                      type="text"
                      value={pallets}
                      onChange={(e) => setPallets(e.target.value)}
                      className="bg-transparent border-none outline-none w-full text-xs font-semibold text-[#111113]"
                    />
                  </div>
                </div>

                {/* Weight */}
                <div>
                  <label className="block text-[11px] font-medium text-neutral-600 mb-1">Weight</label>
                  <div className="flex items-center bg-[#F5F2FF] border border-[#E0D7FE] rounded-xl px-3 py-2 text-xs">
                    <input
                      type="text"
                      value={weight}
                      onChange={(e) => setWeight(e.target.value)}
                      className="bg-transparent border-none outline-none w-full text-xs font-semibold text-[#111113]"
                    />
                  </div>
                </div>

                {/* Commodity */}
                <div>
                  <label className="block text-[11px] font-medium text-neutral-600 mb-1">Commodity</label>
                  <div className="flex items-center bg-[#F5F2FF] border border-[#E0D7FE] rounded-xl px-3 py-2 text-xs">
                    <input
                      type="text"
                      value={commodity}
                      onChange={(e) => setCommodity(e.target.value)}
                      className="bg-transparent border-none outline-none w-full text-xs font-semibold text-[#111113]"
                    />
                  </div>
                </div>

                {/* Equipment */}
                <div>
                  <label className="block text-[11px] font-medium text-neutral-600 mb-1">Equipment</label>
                  <div className="flex items-center bg-[#F5F2FF] border border-[#E0D7FE] rounded-xl px-3 py-2 text-xs">
                    <Truck className="w-3.5 h-3.5 text-[#6C3BFF] mr-2 shrink-0" />
                    <input
                      type="text"
                      value={equipment}
                      onChange={(e) => setEquipment(e.target.value)}
                      className="bg-transparent border-none outline-none w-full text-xs font-semibold text-[#111113]"
                    />
                  </div>
                </div>
              </div>

              {/* Special instructions */}
              <div className="mt-3">
                <label className="block text-[11px] font-medium text-neutral-600 mb-1">Special instructions</label>
                <div className="flex items-center bg-[#F5F2FF] border border-[#E0D7FE] rounded-xl px-3 py-2 text-xs">
                  <input
                    type="text"
                    value={specialInstructions}
                    onChange={(e) => setSpecialInstructions(e.target.value)}
                    className="bg-transparent border-none outline-none w-full text-xs font-semibold text-[#111113]"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* -------------------------------------------------------------
              RIGHT COLUMN: PREVIEW & AI SUGGESTIONS (~32%)
             ------------------------------------------------------------- */}
          <div className="w-full lg:w-[32%] flex flex-col gap-3">
            {/* Shipment Summary Preview Card */}
            <div className="bg-white border border-neutral-200/90 rounded-2xl p-4 shadow-2xs flex flex-col gap-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#111113]">SF-49412</span>
                <span className="text-[10px] font-semibold text-neutral-600 bg-neutral-100 px-2 py-0.5 rounded-full">
                  Booked
                </span>
              </div>

              <div className="space-y-1.5 text-xs pt-1">
                <div className="flex items-start gap-2">
                  <span className="w-2 h-2 rounded-full bg-[#111113] mt-1 shrink-0" />
                  <div>
                    <div className="font-semibold text-[#111113]">{pickupLocation}</div>
                    <div className="text-[10.5px] text-neutral-400">Pickup Mon, Oct 5 · {pickupWindow}</div>
                  </div>
                </div>

                <div className="ml-1 w-[1px] h-3 bg-neutral-200" />

                <div className="flex items-start gap-2">
                  <span className="w-2 h-2 rounded-full border-2 border-[#6C3BFF] bg-white mt-1 shrink-0" />
                  <div>
                    <div className="font-semibold text-[#111113]">{deliveryLocation}</div>
                    <div className="text-[10.5px] text-neutral-400">Deliver by 2:30 PM · appointment needed</div>
                  </div>
                </div>
              </div>

              {/* Stats Bar */}
              <div className="pt-2 border-t border-neutral-100 flex items-center justify-between text-[11px] font-mono text-neutral-600">
                <span>41 mi</span>
                <span>•</span>
                <span>55 min</span>
                <span>•</span>
                <span>I-880 S</span>
                <span>•</span>
                <span>{pallets} pallets</span>
              </div>
            </div>

            {/* DISPATCH AGENT SUGGESTS Panel */}
            <div className="bg-[#F5F0FF] border border-[#E8E1FC] rounded-2xl p-4 shadow-xs flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-[#6C3BFF] font-bold">
                  <Sparkles className="w-3 h-3 fill-[#6C3BFF]" />
                  <span>DISPATCH AGENT SUGGESTS</span>
                </div>
                <span className="text-[10px] text-neutral-400">92% confidence</span>
              </div>

              {/* Suggested Rate */}
              <div>
                <span className="text-[9.5px] font-mono uppercase tracking-wider text-neutral-400 font-bold block">
                  SUGGESTED RATE
                </span>
                <div className="flex items-center justify-between mt-0.5">
                  <span className="text-2xl font-bold text-[#111113]">$612</span>
                  <button className="text-xs font-semibold text-[#6C3BFF] hover:underline cursor-pointer">
                    Use rate
                  </button>
                </div>
                <p className="text-[10.5px] text-neutral-500 mt-0.5">
                  Market $560 to $690 on this lane · last 30 days
                </p>
              </div>

              {/* Recommended Driver Card */}
              <div className="bg-white rounded-xl p-3 border border-[#E8E1FC] shadow-2xs flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <img
                      src="/avatar-luis.png"
                      alt="Michael Thompson"
                      className="w-7 h-7 rounded-full object-cover shrink-0"
                    />
                    <div>
                      <div className="text-xs font-bold text-[#111113]">Michael Thompson</div>
                      <div className="text-[10px] text-neutral-400">V-184 · Day cab · free 11:30 AM</div>
                    </div>
                  </div>
                  <span className="bg-[#E8F6EE] text-[#199B62] text-[10px] font-bold px-2 py-0.5 rounded-full">
                    98.9% on time
                  </span>
                </div>

                <label className="flex items-center gap-2 text-[11px] text-neutral-700 font-medium cursor-pointer pt-1 border-t border-neutral-100">
                  <input
                    type="checkbox"
                    checked={assignDriver}
                    onChange={(e) => setAssignDriver(e.target.checked)}
                    className="accent-[#6C3BFF] w-3.5 h-3.5 rounded-xs"
                  />
                  <span>Assign Michael when I create this shipment</span>
                </label>
              </div>

              {/* Operational Warning */}
              <div className="flex items-start gap-1.5 text-[10.5px] text-neutral-600 leading-snug">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                <span>I-880 S slows after 2 PM on Mondays. An 8:00 AM pickup keeps the window safe.</span>
              </div>
            </div>

            {/* Customer updates Card */}
            <div className="bg-white border border-neutral-200/90 rounded-2xl p-4 shadow-2xs flex flex-col gap-3">
              <h3 className="text-xs font-bold text-[#111113]">Customer updates</h3>

              {/* Toggle 1: Booking confirmation */}
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-xs font-semibold text-[#111113]">Booking confirmation</div>
                  <div className="text-[10.5px] text-neutral-400">Email to Rachel Adams with the PO and window</div>
                </div>
                <button
                  onClick={() => setBookingConfirmation(!bookingConfirmation)}
                  className={`w-9 h-5 flex items-center rounded-full p-0.5 transition-colors cursor-pointer ${
                    bookingConfirmation ? 'bg-[#6C3BFF]' : 'bg-neutral-200'
                  }`}
                >
                  <div
                    className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform ${
                      bookingConfirmation ? 'translate-x-4' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {/* Toggle 2: ETA updates by SMS */}
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-xs font-semibold text-[#111113]">ETA updates by SMS</div>
                  <div className="text-[10.5px] text-neutral-400">Sent by Customer Agent under policy C-2</div>
                </div>
                <button
                  onClick={() => setEtaUpdates(!etaUpdates)}
                  className={`w-9 h-5 flex items-center rounded-full p-0.5 transition-colors cursor-pointer ${
                    etaUpdates ? 'bg-[#6C3BFF]' : 'bg-neutral-200'
                  }`}
                >
                  <div
                    className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform ${
                      etaUpdates ? 'translate-x-4' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              <div className="flex items-center gap-1.5 text-[10px] text-neutral-400 pt-1 border-t border-neutral-100">
                <Lock className="w-3 h-3 text-neutral-400" />
                <span>Nothing is sent or assigned until you create the shipment.</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Toast Notification Floating at bottom */}
      {showToast && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 bg-[#111113] text-white px-4 py-2.5 rounded-full shadow-2xl flex items-center gap-2.5 text-xs font-medium z-50 animate-bounce">
          <div className="w-4.5 h-4.5 rounded-full bg-[#10B981] flex items-center justify-center text-white text-[10px] font-bold">
            ✓
          </div>
          <div>
            <span className="font-bold">SF-49412 created</span> · Michael Thompson assigned · Mon, Oct 5
          </div>
        </div>
      )}
    </main>
  );
};
