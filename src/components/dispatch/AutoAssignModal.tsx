import React, { useState } from 'react';
import {
  Sparkles,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Check,
} from 'lucide-react';
import { SharedAnimatedModal } from '../common/SharedAnimatedModal';

export interface AutoAssignRow {
  id: string;
  loadId: string;
  lane: string;
  driverName: string;
  driverAvatar: string;
  whyMatch: string;
  fitPercentage: number;
  isEligible: boolean;
  ineligibleReason?: string;
  actionLabel?: string;
}

export const INITIAL_ASSIGNMENTS: AutoAssignRow[] = [
  {
    id: 'assign-1',
    loadId: 'SF-49305',
    lane: 'Stockton → Fremont',
    driverName: 'Luis Hernandez',
    driverAvatar: '/avatar-luis.png',
    whyMatch: '4.2 mi to pickup · 7h 40m left',
    fitPercentage: 96,
    isEligible: true,
  },
  {
    id: 'assign-2',
    loadId: 'SF-49412',
    lane: 'Oakland → San Jose',
    driverName: 'Michael Thompson',
    driverAvatar: '/avatar-marcus.png',
    whyMatch: 'Free at 11:30 AM in Oakland',
    fitPercentage: 94,
    isEligible: true,
  },
  {
    id: 'assign-3',
    loadId: 'SF-49318',
    lane: 'Tracy → Modesto',
    driverName: 'Emily Rodriguez',
    driverAvatar: '/avatar-emily.png',
    whyMatch: 'Already at Tracy DC · 5h 10m left',
    fitPercentage: 91,
    isEligible: true,
  },
  {
    id: 'assign-4',
    loadId: 'SF-49322',
    lane: 'Oakland → Hayward',
    driverName: 'Andre Williams',
    driverAvatar: '/avatar-marcus.png',
    whyMatch: 'Back in Oakland at 1:10 PM',
    fitPercentage: 88,
    isEligible: true,
  },
  {
    id: 'assign-5',
    loadId: 'SF-49311',
    lane: 'Oakland → San Jose',
    driverName: 'Darnell Price',
    driverAvatar: '/avatar-luis.png',
    whyMatch: 'Vertex needs a dock slot first',
    fitPercentage: 74,
    isEligible: false,
    ineligibleReason: 'Vertex needs a dock slot first',
    actionLabel: 'Book',
  },
];

export const EXTRA_ASSIGNMENTS: AutoAssignRow[] = [
  { id: 'assign-6', loadId: 'SF-49340', lane: 'Richmond → Sacramento', driverName: 'Marcus Johnson', driverAvatar: '/avatar-marcus.png', whyMatch: 'Nearest reefer unit available', fitPercentage: 95, isEligible: true },
  { id: 'assign-7', loadId: 'SF-49344', lane: 'Benicia → Fairfield', driverName: 'Carlos Vega', driverAvatar: '/avatar-luis.png', whyMatch: 'Ending previous drop at 12:45 PM', fitPercentage: 92, isEligible: true },
  { id: 'assign-8', loadId: 'SF-49350', lane: 'Martinez → Concord', driverName: 'Chloe Bennett', driverAvatar: '/avatar-emily.png', whyMatch: 'Within 2.1 mi radius', fitPercentage: 90, isEligible: true },
  { id: 'assign-9', loadId: 'SF-49355', lane: 'Oakland → Stockton', driverName: 'Daniel Carter', driverAvatar: '/avatar-marcus.png', whyMatch: 'Has 8h 15m drive time', fitPercentage: 89, isEligible: true },
  { id: 'assign-10', loadId: 'SF-49360', lane: 'Hayward → Fremont', driverName: 'Sarah Jenkins', driverAvatar: '/avatar-emily.png', whyMatch: 'Direct return loop', fitPercentage: 87, isEligible: true },
  { id: 'assign-11', loadId: 'SF-49365', lane: 'San Jose → Salinas', driverName: 'Robert Vance', driverAvatar: '/avatar-luis.png', whyMatch: 'Matches dry van spec', fitPercentage: 85, isEligible: true },
  { id: 'assign-12', loadId: 'SF-49370', lane: 'Vallejo → Napa', driverName: 'Trevor Hayes', driverAvatar: '/avatar-marcus.png', whyMatch: 'Pre-inspected vehicle ready', fitPercentage: 84, isEligible: true },
];

interface AutoAssignModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm?: (assignedCount: number) => void;
}

export const AutoAssignModal: React.FC<AutoAssignModalProps> = ({
  isOpen,
  onClose,
  onConfirm,
}) => {
  // Initial selected are all eligible rows
  const [selectedIds, setSelectedIds] = useState<string[]>([
    'assign-1',
    'assign-2',
    'assign-3',
    'assign-4',
    'assign-6',
    'assign-7',
    'assign-8',
    'assign-9',
    'assign-10',
    'assign-11',
    'assign-12',
  ]);
  const [showMore, setShowMore] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);

  const toggleSelect = (id: string, isEligible: boolean) => {
    if (!isEligible) return;
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleConfirm = () => {
    setIsSuccess(true);
    onConfirm?.(selectedIds.length);
    setTimeout(() => {
      setIsSuccess(false);
      onClose();
    }, 800);
  };

  const allRows = showMore ? [...INITIAL_ASSIGNMENTS, ...EXTRA_ASSIGNMENTS] : INITIAL_ASSIGNMENTS;

  return (
    <SharedAnimatedModal isOpen={isOpen} onClose={onClose} maxWidth="max-w-2xl">
      <div className="p-5 sm:p-6 flex flex-col gap-4">
        {/* Header */}
        <div>
          <div className="flex items-center gap-1.5 text-[10.5px] font-mono uppercase tracking-wider text-[#6C3BFF] font-semibold mb-1">
            <Sparkles className="w-3.5 h-3.5 fill-[#6C3BFF] text-[#6C3BFF]" />
            <span>Dispatch Agent</span>
          </div>
          <h2 className="text-xl sm:text-[23px] font-bold text-[#111113] tracking-tight">
            Auto-assign 12 loads?
          </h2>
          <p className="text-[12px] text-neutral-500 mt-0.5">
            Matched by hours left, distance to pickup and on-time history. Nothing reaches drivers until you confirm.
          </p>
        </div>

        {/* 3 Metric Cards */}
        <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
          <div className="bg-[#F9FAFB] rounded-2xl p-3 sm:p-3.5 border border-neutral-200/70">
            <span className="text-[10px] font-mono uppercase tracking-wider text-neutral-400 font-bold block">
              LOADS
            </span>
            <div className="text-2xl font-bold text-[#111113] mt-0.5">12</div>
            <div className="text-[11px] text-neutral-400 mt-0.5">11 ready · 1 needs a dock slot</div>
          </div>

          <div className="bg-[#F9FAFB] rounded-2xl p-3 sm:p-3.5 border border-neutral-200/70">
            <span className="text-[10px] font-mono uppercase tracking-wider text-neutral-400 font-bold block">
              DRIVERS
            </span>
            <div className="text-2xl font-bold text-[#111113] mt-0.5">9</div>
            <div className="text-[11px] text-neutral-400 mt-0.5">All within hours of service</div>
          </div>

          <div className="bg-[#F9FAFB] rounded-2xl p-3 sm:p-3.5 border border-neutral-200/70">
            <span className="text-[10px] font-mono uppercase tracking-wider text-neutral-400 font-bold block">
              EMPTY MILES
            </span>
            <div className="text-2xl font-bold text-[#111113] mt-0.5">−85 mi</div>
            <div className="text-[11px] text-neutral-400 mt-0.5">Fewer than the manual plan</div>
          </div>
        </div>

        {/* Assignment Table */}
        <div className="bg-white border border-neutral-200/90 rounded-2xl overflow-hidden shadow-2xs divide-y divide-neutral-100 max-h-[340px] overflow-y-auto">
          {/* Table Header */}
          <div className="grid grid-cols-12 text-[10px] font-mono uppercase tracking-wider text-neutral-400 font-bold bg-[#F9FAFB]/70 px-4 py-2">
            <div className="col-span-4">LOAD</div>
            <div className="col-span-3">DRIVER</div>
            <div className="col-span-4">WHY THIS MATCH</div>
            <div className="col-span-1 text-right">FIT</div>
          </div>

          {/* Table Rows */}
          {allRows.map((row) => {
            const isChecked = selectedIds.includes(row.id);

            return (
              <div
                key={row.id}
                onClick={() => toggleSelect(row.id, row.isEligible)}
                className={`grid grid-cols-12 items-center px-4 py-2.5 text-xs transition-colors ${
                  !row.isEligible
                    ? 'bg-neutral-50/50 cursor-default opacity-85'
                    : 'hover:bg-neutral-50 cursor-pointer'
                }`}
              >
                {/* Column 1: Load */}
                <div className="col-span-4 flex items-center gap-2.5 min-w-0 pr-2">
                  <input
                    type="checkbox"
                    checked={isChecked}
                    disabled={!row.isEligible}
                    onChange={() => {}}
                    className="accent-[#6C3BFF] w-4 h-4 rounded-xs cursor-pointer shrink-0"
                  />
                  <div className="truncate">
                    <div className="font-bold text-[#111113] text-[12px]">{row.loadId}</div>
                    <div className="text-[10.5px] text-neutral-400 truncate">{row.lane}</div>
                  </div>
                </div>

                {/* Column 2: Driver */}
                <div className="col-span-3 flex items-center gap-2 min-w-0 pr-2">
                  <img
                    src={row.driverAvatar}
                    alt={row.driverName}
                    className="w-5 h-5 rounded-full object-cover shrink-0"
                  />
                  <span className="font-medium text-[#111113] text-[12px] truncate">
                    {row.driverName}
                  </span>
                </div>

                {/* Column 3: Why This Match */}
                <div className="col-span-4 pr-2 text-[11px] truncate">
                  {!row.isEligible ? (
                    <div className="flex items-center gap-1.5 text-amber-700 font-medium">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                      <span className="truncate">{row.ineligibleReason}</span>
                    </div>
                  ) : (
                    <span className="text-neutral-600 truncate">{row.whyMatch}</span>
                  )}
                </div>

                {/* Column 4: Fit / Action */}
                <div className="col-span-1 text-right">
                  {!row.isEligible ? (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                      }}
                      className="text-[#6C3BFF] hover:underline font-semibold text-[11px]"
                    >
                      {row.actionLabel || 'Fix'}
                    </button>
                  ) : (
                    <span className="font-bold text-[#10B981] text-[12px] font-mono">
                      {row.fitPercentage}%
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Expandable Button */}
        <div>
          <button
            onClick={() => setShowMore(!showMore)}
            className="flex items-center gap-1.5 text-xs font-semibold text-[#6C3BFF] hover:underline cursor-pointer"
          >
            <span>{showMore ? 'Show fewer matches' : 'Show 7 more matches'}</span>
            {showMore ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between pt-3 border-t border-neutral-100 mt-1">
          <div className="flex items-center gap-2 text-[11.5px] text-neutral-400">
            <div className="w-4 h-4 rounded-full bg-neutral-100 flex items-center justify-center text-neutral-500 text-[10px]">
              ✓
            </div>
            <span>Logged to the audit trail with your name</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-neutral-600 hover:text-neutral-800 rounded-full hover:bg-neutral-100 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              onClick={handleConfirm}
              className="px-5 py-2.5 text-xs font-semibold bg-[#6C3BFF] hover:bg-[#5828E8] text-white rounded-full shadow-xs shadow-[#6C3BFF]/25 transition-all flex items-center gap-1.5 cursor-pointer"
            >
              {isSuccess ? <Check className="w-3.5 h-3.5 stroke-[3]" /> : null}
              <span>{isSuccess ? 'Dispatched!' : `Assign ${selectedIds.length} loads`}</span>
            </button>
          </div>
        </div>
      </div>
    </SharedAnimatedModal>
  );
};
