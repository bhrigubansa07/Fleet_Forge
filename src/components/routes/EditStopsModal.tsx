import React, { useState, useEffect } from 'react';
import {
  Sparkles,
  GripVertical,
  Plus,
  Wand2,
  Check,
  Building2,
  ArrowUp,
  ArrowDown,
  Pencil,
  Trash2,
  X,
  Loader2,
  AlertCircle,
  MapPin,
  Clock,
} from 'lucide-react';
import { Reorder, useDragControls } from 'framer-motion';
import { SharedAnimatedModal } from '../common/SharedAnimatedModal';

export interface RouteStop {
  id: string;
  order: number;
  customer: string;
  location: string;
  window: string;
  eta: string;
  lat?: number;
  lon?: number;
  isMovedUp?: boolean;
  isFixed?: boolean;
  statusNote?: string;
  isViolet?: boolean;
}

export const INITIAL_ROUTE_STOPS: RouteStop[] = [
  { id: 'stop-1', order: 1, customer: 'Acme', location: 'Emeryville', window: '7:00 to 9:00', eta: '7:24 AM', isMovedUp: true, statusNote: 'Moved up 1', isViolet: false },
  { id: 'stop-2', order: 2, customer: 'Vertex', location: 'Berkeley', window: '7:30 to 10:00', eta: '7:52 AM', isViolet: true },
  { id: 'stop-3', order: 3, customer: 'BluePeak', location: 'Richmond', window: '9:00 to 11:00', eta: '8:31 AM', isViolet: false },
  { id: 'stop-4', order: 4, customer: 'Golden State', location: 'Pinole', window: '9:00 to 11:00', eta: '9:05 AM', isMovedUp: true, statusNote: 'Moved up 1', isViolet: true },
  { id: 'stop-5', order: 5, customer: 'Atlas', location: 'Hercules', window: '9:30 to 12:00', eta: '9:34 AM', isViolet: false },
  { id: 'stop-6', order: 6, customer: 'Northstar', location: 'Vallejo', window: '10:00 to 12:00', eta: '10:12 AM', isViolet: false },
  { id: 'stop-7', order: 7, customer: 'Summit', location: 'Benicia', window: '10:30 to 12:30', eta: '10:48 AM', isViolet: false },
  { id: 'stop-8', order: 8, customer: 'Harbor', location: 'Martinez', window: '11:00 to 1:00', eta: '11:26 AM', isFixed: true, statusNote: 'Was late · fixed', isViolet: true },
  { id: 'stop-9', order: 9, customer: 'Acme', location: 'Concord', window: '12:00 to 2:00', eta: '12:05 PM', isViolet: false },
  { id: 'stop-10', order: 10, customer: 'Vertex', location: 'Walnut Creek', window: '12:30 to 2:30', eta: '12:44 PM', isViolet: false },
  { id: 'stop-11', order: 11, customer: 'Atlas', location: 'Lafayette', window: '1:00 to 3:00', eta: '1:18 PM', isViolet: false },
];

export const CORRIDOR_CITY_COORDS: Record<string, [number, number]> = {
  'Nelamangala': [13.0988, 77.3912],
  'Tumakuru': [13.3392, 77.1140],
  'Sira': [13.7412, 76.9042],
  'Hiriyur': [13.9438, 76.6163],
  'Chitradurga': [14.2251, 76.3980],
  'Devanahalli': [13.2473, 77.7118],
  'Chikkaballapur': [13.4355, 77.7315],
  'Bagepalli': [13.7844, 77.7924],
  'Penukonda': [14.0825, 77.5936],
  'Anantapur': [14.6819, 77.6006],
  'Gooty': [15.1186, 77.6382],
  'Dhone': [15.3958, 77.8726],
  'Kurnool': [15.8281, 78.0373],
  'Gadwal': [16.2335, 77.8046],
  'Jadcherla': [16.7623, 78.1419],
  'Shadnagar': [17.0715, 78.2096],
  'Shamshabad': [17.2403, 78.4294],
  'Medchal': [17.6297, 78.4812],
  'Hosur': [12.7409, 77.8253],
  'Krishnagiri': [12.5186, 78.2137],
  'Whitefield': [12.9698, 77.7500],
  'Electronic City': [12.8452, 77.6602],
};

export const AVAILABLE_BAY_LOCATIONS = Object.keys(CORRIDOR_CITY_COORDS);

interface ReorderStopRowProps {
  stop: RouteStop;
  index: number;
  totalStops: number;
  isEditing: boolean;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onStartEdit: () => void;
  onRemove: () => void;
  editCustomer: string;
  setEditCustomer: (v: string) => void;
  editLocation: string;
  setEditLocation: (v: string) => void;
  editWindow: string;
  setEditWindow: (v: string) => void;
  editEta: string;
  setEditEta: (v: string) => void;
  onSaveInlineEdit: () => void;
  onCancelInlineEdit: () => void;
}

const ReorderStopRow: React.FC<ReorderStopRowProps> = ({
  stop,
  index,
  totalStops,
  isEditing,
  onMoveUp,
  onMoveDown,
  onStartEdit,
  onRemove,
  editCustomer,
  setEditCustomer,
  editLocation,
  setEditLocation,
  editWindow,
  setEditWindow,
  editEta,
  setEditEta,
  onSaveInlineEdit,
  onCancelInlineEdit,
}) => {
  const dragControls = useDragControls();
  const isViolet = stop.order === 2 || stop.order === 4 || stop.order === 8;

  return (
    <Reorder.Item
      value={stop}
      id={stop.id}
      dragListener={!isEditing}
      dragControls={dragControls}
      whileDrag={{
        scale: 1.018,
        boxShadow: '0 12px 28px -4px rgba(108, 59, 255, 0.16), 0 6px 12px -2px rgba(0, 0, 0, 0.08)',
        zIndex: 50,
        backgroundColor: '#FAF7FE',
        borderColor: '#6C3BFF',
      }}
      transition={{ type: 'spring', stiffness: 450, damping: 35 }}
      className={`group flex flex-col px-3.5 py-2.5 text-xs rounded-xl border select-none transition-colors ${
        isEditing
          ? 'bg-[#FAF7FE] border-[#6C3BFF]/60 shadow-xs'
          : 'bg-white border-neutral-200/60 hover:border-neutral-300 hover:bg-neutral-50/70 shadow-2xs'
      }`}
    >
      {!isEditing ? (
        /* Normal Stop Row View */
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            {/* Drag Handle & Up/Down helpers */}
            <div className="flex items-center gap-1 shrink-0">
              <div
                className="touch-none cursor-grab active:cursor-grabbing p-1 text-neutral-300 hover:text-[#6C3BFF] group-hover:text-neutral-500 transition-colors"
                onPointerDown={(e) => {
                  if (!isEditing) dragControls.start(e);
                }}
                title="Drag to reorder"
              >
                <GripVertical className="w-3.5 h-3.5" />
              </div>

              <div className="flex flex-col opacity-0 group-hover:opacity-100 transition-opacity -space-y-1">
                <button
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onMoveUp();
                  }}
                  disabled={index === 0}
                  className="hover:text-[#6C3BFF] disabled:opacity-20 cursor-pointer p-0.5"
                  title="Move stop up"
                >
                  <ArrowUp className="w-2.5 h-2.5" />
                </button>
                <button
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onMoveDown();
                  }}
                  disabled={index === totalStops - 1}
                  className="hover:text-[#6C3BFF] disabled:opacity-20 cursor-pointer p-0.5"
                  title="Move stop down"
                >
                  <ArrowDown className="w-2.5 h-2.5" />
                </button>
              </div>
            </div>

            {/* Stop Number Badge */}
            <span
              className={`w-5 h-5 rounded-full ${
                isViolet ? 'bg-[#6C3BFF]' : 'bg-[#111113]'
              } text-white font-mono text-[10px] font-bold flex items-center justify-center shrink-0`}
            >
              {stop.order}
            </span>

            {/* Customer & Location */}
            <div className="truncate">
              <span className="font-bold text-[#111113] text-[12px]">{stop.customer}</span>
              <span className="text-neutral-500 font-normal"> · {stop.location}</span>
              {stop.statusNote && (
                <span className="text-[#6C3BFF] font-semibold text-[10px] ml-1.5">
                  · {stop.statusNote}
                </span>
              )}
            </div>
          </div>

          {/* Window, ETA & Action Buttons */}
          <div className="flex items-center gap-3 shrink-0 text-right">
            <span className="text-[11px] text-neutral-400 font-normal">{stop.window}</span>
            <span className="text-[11.5px] font-bold text-[#111113] font-mono min-w-[55px]">
              {stop.eta}
            </span>

            {/* Action Icons: Edit & Remove */}
            <div className="flex items-center gap-1 pl-1">
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  onStartEdit();
                }}
                className="w-6 h-6 rounded-md hover:bg-neutral-200/80 text-neutral-400 hover:text-neutral-700 flex items-center justify-center transition-colors cursor-pointer"
                title="Edit stop details"
              >
                <Pencil className="w-3 h-3" />
              </button>
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  onRemove();
                }}
                className="w-6 h-6 rounded-md hover:bg-red-50 text-neutral-400 hover:text-red-600 flex items-center justify-center transition-colors cursor-pointer"
                title="Remove stop"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          </div>
        </div>
      ) : (
        /* Inline Edit Mode */
        <div className="py-1 space-y-2">
          <div className="flex items-center justify-between text-[11px] font-semibold text-[#6C3BFF]">
            <span>Editing Stop #{stop.order}</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onSaveInlineEdit}
                className="px-2.5 py-1 rounded-md bg-[#6C3BFF] text-white text-[11px] font-semibold flex items-center gap-1 hover:bg-[#5828E8] cursor-pointer"
              >
                <Check className="w-3 h-3 stroke-[2.5]" />
                <span>Done</span>
              </button>
              <button
                type="button"
                onClick={onCancelInlineEdit}
                className="px-2 py-1 rounded-md bg-neutral-100 text-neutral-600 hover:bg-neutral-200 text-[11px] cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <div>
              <label className="text-[10px] text-neutral-500 font-semibold block mb-0.5">Customer</label>
              <input
                type="text"
                value={editCustomer}
                onChange={(e) => setEditCustomer(e.target.value)}
                placeholder="Customer name"
                className="w-full px-2 py-1 border border-neutral-200 rounded-md text-xs font-semibold focus:outline-none focus:border-[#6C3BFF]"
              />
            </div>
            <div>
              <label className="text-[10px] text-neutral-500 font-semibold block mb-0.5">Location</label>
              <select
                value={editLocation}
                onChange={(e) => setEditLocation(e.target.value)}
                className="w-full px-2 py-1 border border-neutral-200 rounded-md text-xs bg-white focus:outline-none focus:border-[#6C3BFF]"
              >
                {AVAILABLE_BAY_LOCATIONS.map((loc) => (
                  <option key={loc} value={loc}>
                    {loc}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[10px] text-neutral-500 font-semibold block mb-0.5">Window</label>
              <input
                type="text"
                value={editWindow}
                onChange={(e) => setEditWindow(e.target.value)}
                placeholder="e.g. 9:00 to 11:00"
                className="w-full px-2 py-1 border border-neutral-200 rounded-md text-xs focus:outline-none focus:border-[#6C3BFF]"
              />
            </div>
            <div>
              <label className="text-[10px] text-neutral-500 font-semibold block mb-0.5">ETA</label>
              <input
                type="text"
                value={editEta}
                onChange={(e) => setEditEta(e.target.value)}
                placeholder="e.g. 9:15 AM"
                className="w-full px-2 py-1 border border-neutral-200 rounded-md text-xs font-mono font-bold focus:outline-none focus:border-[#6C3BFF]"
              />
            </div>
          </div>
        </div>
      )}
    </Reorder.Item>
  );
};

interface EditStopsModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentStops?: RouteStop[];
  routeId?: string;
  onSaveRoute?: (stops: RouteStop[]) => void;
}

export const EditStopsModal: React.FC<EditStopsModalProps> = ({
  isOpen,
  onClose,
  currentStops = INITIAL_ROUTE_STOPS,
  routeId = 'R-1042',
  onSaveRoute,
}) => {
  // Draft state (all edits remain local to draft until user clicks Save route)
  const [draftStops, setDraftStops] = useState<RouteStop[]>(currentStops);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Inline stop editing state
  const [editingStopId, setEditingStopId] = useState<string | null>(null);
  const [editCustomer, setEditCustomer] = useState('');
  const [editLocation, setEditLocation] = useState('');
  const [editWindow, setEditWindow] = useState('');
  const [editEta, setEditEta] = useState('');

  // Add a stop state
  const [isAddingStop, setIsAddingStop] = useState(false);
  const [newCustomer, setNewCustomer] = useState('');
  const [newLocation, setNewLocation] = useState('San Leandro');
  const [newWindow, setNewWindow] = useState('1:30 to 3:30');
  const [newEta, setNewEta] = useState('1:45 PM');

  // Synchronize draft when opening modal
  useEffect(() => {
    if (isOpen) {
      setDraftStops(currentStops);
      setEditingStopId(null);
      setIsAddingStop(false);
      setErrorMessage(null);
      setIsSaving(false);
    }
  }, [isOpen, currentStops]);

  // Recalculate order numbering
  const recomputeSequence = (stopsList: RouteStop[]): RouteStop[] => {
    return stopsList.map((stop, index) => ({
      ...stop,
      order: index + 1,
    }));
  };

  // Move stop up or down with arrow buttons
  const moveStop = (index: number, direction: 'up' | 'down') => {
    if (direction === 'up' && index === 0) return;
    if (direction === 'down' && index === draftStops.length - 1) return;

    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    const newStops = [...draftStops];
    const [moved] = newStops.splice(index, 1);
    newStops.splice(targetIndex, 0, moved);

    setDraftStops(recomputeSequence(newStops));
  };

  // Reorder callback from Framer Motion
  const handleReorder = (newOrder: RouteStop[]) => {
    setDraftStops(recomputeSequence(newOrder));
  };

  // Route Agent suggested optimal sequence
  const handleUseAgentOrder = () => {
    setDraftStops(recomputeSequence(INITIAL_ROUTE_STOPS));
  };

  // Start inline editing a stop
  const handleStartEdit = (stop: RouteStop) => {
    setEditingStopId(stop.id);
    setEditCustomer(stop.customer);
    setEditLocation(stop.location);
    setEditWindow(stop.window);
    setEditEta(stop.eta);
  };

  // Save inline edit into draft
  const handleSaveInlineEdit = () => {
    if (!editCustomer.trim() || !editLocation.trim()) {
      setErrorMessage('Customer and location are required.');
      return;
    }

    setDraftStops((prev) =>
      prev.map((s) =>
        s.id === editingStopId
          ? {
              ...s,
              customer: editCustomer.trim(),
              location: editLocation.trim(),
              window: editWindow.trim() || s.window,
              eta: editEta.trim() || s.eta,
            }
          : s
      )
    );

    setEditingStopId(null);
    setErrorMessage(null);
  };

  // Cancel inline editing
  const handleCancelInlineEdit = () => {
    setEditingStopId(null);
    setErrorMessage(null);
  };

  // Remove stop from draft
  const handleRemoveStop = (id: string) => {
    if (draftStops.length <= 1) {
      setErrorMessage('A route must contain at least one stop.');
      return;
    }
    const filtered = draftStops.filter((s) => s.id !== id);
    setDraftStops(recomputeSequence(filtered));
  };

  // Add stop to draft
  const handleConfirmAddStop = () => {
    if (!newCustomer.trim() || !newLocation.trim()) {
      setErrorMessage('Customer and location are required to add a stop.');
      return;
    }

    const newStop: RouteStop = {
      id: `stop-${Date.now()}`,
      order: draftStops.length + 1,
      customer: newCustomer.trim(),
      location: newLocation.trim(),
      window: newWindow.trim() || '1:30 to 3:30',
      eta: newEta.trim() || '1:45 PM',
      statusNote: 'Added',
      isViolet: false,
    };

    setDraftStops([...draftStops, newStop]);
    setNewCustomer('');
    setIsAddingStop(false);
    setErrorMessage(null);
  };

  // Save changes to route
  const handleSaveRoute = async () => {
    if (draftStops.length === 0) {
      setErrorMessage('Cannot save an empty route manifest.');
      return;
    }

    setIsSaving(true);
    setErrorMessage(null);

    try {
      // Simulate brief validation & route recalculation call
      await new Promise((resolve) => setTimeout(resolve, 600));

      // Persist draft stops to localStorage
      try {
        localStorage.setItem('fleetforge_r1042_stops', JSON.stringify(draftStops));
      } catch (storageErr) {
        console.warn('Could not persist stops to localStorage', storageErr);
      }

      // Notify parent component to update map and live route manifest
      if (onSaveRoute) {
        onSaveRoute(draftStops);
      }

      setIsSaving(false);
      onClose();
    } catch (err: any) {
      setIsSaving(false);
      setErrorMessage(err?.message || 'Failed to update route stops. Please try again.');
    }
  };

  return (
    <SharedAnimatedModal isOpen={isOpen} onClose={onClose} maxWidth="max-w-[680px]">
      <div className="p-6 text-[#111113]">
        {/* Header */}
        <div className="flex items-start justify-between mb-4">
          <div>
            <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-purple-50 text-[#6C3BFF] text-[11px] font-semibold mb-1.5 tracking-wide">
              <Sparkles className="w-3 h-3 text-[#6C3BFF]" />
              <span>ROUTE AGENT</span>
            </div>
            <h2 className="text-xl font-bold tracking-tight text-[#111113]">
              Edit stops on {routeId}
            </h2>
            <p className="text-xs text-neutral-500 mt-0.5">
              Drag to reorder. The Route Agent recalculates windows, hours and distances as you edit.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 rounded-full bg-neutral-100 hover:bg-neutral-200 text-neutral-500 flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Error notification banner */}
        {errorMessage && (
          <div className="mb-3.5 p-2.5 rounded-xl bg-red-50 border border-red-200/80 text-red-700 text-xs flex items-center justify-between">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-red-500 shrink-0" />
              <span>{errorMessage}</span>
            </div>
            <button
              type="button"
              onClick={() => setErrorMessage(null)}
              className="text-red-500 hover:text-red-800 text-[11px] font-bold cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Stops List Container with Framer Motion Reorder */}
        <div className="bg-neutral-50/70 border border-neutral-200/90 rounded-2xl overflow-hidden max-h-[440px] overflow-y-auto shadow-2xs p-2">
          <Reorder.Group
            axis="y"
            values={draftStops}
            onReorder={handleReorder}
            className="space-y-1.5"
          >
            {draftStops.map((stop, index) => (
              <ReorderStopRow
                key={stop.id}
                stop={stop}
                index={index}
                totalStops={draftStops.length}
                isEditing={editingStopId === stop.id}
                onMoveUp={() => moveStop(index, 'up')}
                onMoveDown={() => moveStop(index, 'down')}
                onStartEdit={() => handleStartEdit(stop)}
                onRemove={() => handleRemoveStop(stop.id)}
                editCustomer={editCustomer}
                setEditCustomer={setEditCustomer}
                editLocation={editLocation}
                setEditLocation={setEditLocation}
                editWindow={editWindow}
                setEditWindow={setEditWindow}
                editEta={editEta}
                setEditEta={setEditEta}
                onSaveInlineEdit={handleSaveInlineEdit}
                onCancelInlineEdit={handleCancelInlineEdit}
              />
            ))}
          </Reorder.Group>
        </div>

        {/* Add Stop Inline Form */}
        {isAddingStop ? (
          <div className="mt-3 p-3.5 rounded-xl bg-[#FAF7FE] border border-[#6C3BFF]/30 space-y-3">
            <div className="flex items-center justify-between text-xs font-bold text-[#6C3BFF]">
              <div className="flex items-center gap-1.5">
                <Plus className="w-3.5 h-3.5" />
                <span>Add new stop to route</span>
              </div>
              <button
                type="button"
                onClick={() => setIsAddingStop(false)}
                className="text-neutral-400 hover:text-neutral-600 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="text-[10px] uppercase font-bold text-neutral-500 tracking-wider block mb-1">
                  Customer
                </label>
                <input
                  type="text"
                  value={newCustomer}
                  onChange={(e) => setNewCustomer(e.target.value)}
                  placeholder="e.g. Pacific Logistics"
                  className="w-full px-2.5 py-1.5 bg-white border border-neutral-200 rounded-lg text-xs font-semibold focus:outline-none focus:border-[#6C3BFF]"
                />
              </div>

              <div>
                <label className="text-[10px] uppercase font-bold text-neutral-500 tracking-wider block mb-1">
                  Bay Area Location
                </label>
                <select
                  value={newLocation}
                  onChange={(e) => setNewLocation(e.target.value)}
                  className="w-full px-2.5 py-1.5 bg-white border border-neutral-200 rounded-lg text-xs font-semibold focus:outline-none focus:border-[#6C3BFF]"
                >
                  {AVAILABLE_BAY_LOCATIONS.map((loc) => (
                    <option key={loc} value={loc}>
                      {loc}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[10px] uppercase font-bold text-neutral-500 tracking-wider block mb-1">
                  Delivery Window
                </label>
                <input
                  type="text"
                  value={newWindow}
                  onChange={(e) => setNewWindow(e.target.value)}
                  placeholder="e.g. 1:30 to 3:30"
                  className="w-full px-2.5 py-1.5 bg-white border border-neutral-200 rounded-lg text-xs focus:outline-none focus:border-[#6C3BFF]"
                />
              </div>

              <div>
                <label className="text-[10px] uppercase font-bold text-neutral-500 tracking-wider block mb-1">
                  Arrival ETA
                </label>
                <input
                  type="text"
                  value={newEta}
                  onChange={(e) => setNewEta(e.target.value)}
                  placeholder="e.g. 1:45 PM"
                  className="w-full px-2.5 py-1.5 bg-white border border-neutral-200 rounded-lg text-xs font-mono font-bold focus:outline-none focus:border-[#6C3BFF]"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setIsAddingStop(false)}
                className="px-3 py-1.5 text-xs font-semibold text-neutral-600 hover:text-neutral-800 rounded-lg hover:bg-neutral-100"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmAddStop}
                className="px-3.5 py-1.5 rounded-lg bg-[#6C3BFF] text-white text-xs font-semibold hover:bg-[#5828E8] shadow-xs flex items-center gap-1.5 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                <span>Add to Route</span>
              </button>
            </div>
          </div>
        ) : null}

        {/* Action helper bar */}
        <div className="flex items-center justify-between mt-3 text-xs">
          <button
            type="button"
            onClick={() => setIsAddingStop(true)}
            className="flex items-center gap-1.5 text-neutral-600 hover:text-neutral-900 font-semibold cursor-pointer py-1 px-1.5 rounded-md hover:bg-neutral-100 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add a stop</span>
          </button>

          <button
            type="button"
            onClick={handleUseAgentOrder}
            className="flex items-center gap-1.5 text-[#6C3BFF] hover:text-[#5828E8] font-semibold cursor-pointer py-1 px-2 rounded-md hover:bg-purple-50 transition-colors"
          >
            <Wand2 className="w-3.5 h-3.5" />
            <span>Use the Route Agent order · 79.8 mi</span>
          </button>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between pt-4 mt-4 border-t border-neutral-100">
          <div className="flex items-center gap-1.5 text-[11px] text-neutral-400">
            <Check className="w-3.5 h-3.5 text-emerald-500 stroke-[2.5]" />
            <span>Emily gets the new order tonight</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="px-4 py-2 text-xs font-semibold text-neutral-600 hover:text-neutral-800 rounded-xl hover:bg-neutral-100 transition-colors cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSaveRoute}
              disabled={isSaving}
              className="px-5 py-2 text-xs font-semibold bg-[#6C3BFF] hover:bg-[#5828E8] text-white rounded-xl shadow-xs transition-colors cursor-pointer flex items-center gap-1.5 disabled:opacity-70"
            >
              {isSaving ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Saving route...</span>
                </>
              ) : (
                <>
                  <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                  <span>Save route</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </SharedAnimatedModal>
  );
};
