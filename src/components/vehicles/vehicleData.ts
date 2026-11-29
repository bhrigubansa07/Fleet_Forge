export interface VehicleDayHour {
  day: string;
  date: string;
  driving: number;
  idle: number;
  isOff?: boolean;
  isToday?: boolean;
}

export interface ServiceHistoryItem {
  id: string;
  title: string;
  date: string;
  details: string;
  isScheduled?: boolean;
  isPassed?: boolean;
  cost?: string;
}

export interface LiveHealthItem {
  id: string;
  label: string;
  value: string;
  status: 'healthy' | 'warning' | 'alert';
}

export interface ServiceWindowOption {
  id: string;
  dateDay: string;
  time: string;
  impact: string;
  isBest?: boolean;
  availabilityMessage: string;
  conflictWarning?: string;
}

export interface SameVisitAddon {
  id: string;
  name: string;
  desc: string;
  checkedDefault: boolean;
  durationMinutes: number;
}

export interface FleetVehicleDetail {
  id: string;
  name: string;
  title: string;
  image: string;
  status: 'in_service' | 'in_shop' | 'needs_check';
  statusLabel: string;
  lastUpdated: string;
  assignedDriver: {
    name: string;
    avatar: string;
    dutyStatus?: string;
  } | null;
  location: string;
  plate: string;
  vin: string;
  modelYear: string;
  vehicleClass: string;
  homeBase: string;
  fleetAgent: {
    recommendation: string;
    why: string;
    impact: string;
    serviceDueNotice: string;
  };
  kpis: {
    odometer: { value: string; diff: string };
    fuel: { value: string; range: string };
    utilization: { value: string; note: string; isGood: boolean };
    costPerMile: { value: string; note: string; isGood: boolean };
    nextService: { value: string; note: string; isBooked: boolean };
  };
  engineHours: {
    averageNote: string;
    days: VehicleDayHour[];
  };
  serviceHistory: ServiceHistoryItem[];
  lifetimeServiceCost: string;
  liveHealth: LiveHealthItem[];
  scheduleServiceData: {
    defaultService: string;
    services: string[];
    defaultShop: string;
    shops: string[];
    windows: ServiceWindowOption[];
    sameVisitAddons: SameVisitAddon[];
  };
}

export const FLEET_VEHICLES_DATABASE: Record<string, FleetVehicleDetail> = {
  'V-204': {
    id: 'V-204',
    name: 'Sleeper tractor · V-204',
    title: 'Sleeper tractor',
    image: '/vehicle-v204.jpg',
    status: 'in_service',
    statusLabel: 'In service',
    lastUpdated: 'Updated 1 min ago',
    assignedDriver: {
      name: 'Marcus Johnson',
      avatar: '/avatar-marcus.png',
      dutyStatus: 'CDL-A · 6h 12m on duty today',
    },
    location: 'I-80 E · Vallejo · 38 mph',
    plate: 'CA 8XKT214',
    vin: '1XPBD49X1PD823114',
    modelYear: '2023',
    vehicleClass: 'Class 8 tractor',
    homeBase: 'Oakland DC',
    fleetAgent: {
      recommendation: 'V-204 should get brake service within 12 days.',
      why: 'Mileage and service history. Pads last replaced 41,200 mi ago, and wear is trending 18% faster on the I-80 route.',
      impact: 'Avoids an estimated 9h roadside stop and keeps Marcus on the Sacramento lane.',
      serviceDueNotice: 'PM-B is due Oct 15. The Fleet Agent found the windows where V-204 has no loads.',
    },
    kpis: {
      odometer: { value: '82,420 mi', diff: '+1,940 this month' },
      fuel: { value: '64%', range: '412 mi range' },
      utilization: { value: '88%', note: 'fleet average 82%', isGood: true },
      costPerMile: { value: '$1.92', note: '-$0.08 vs Aug', isGood: true },
      nextService: { value: 'Tue 6 AM', note: 'Booked · Westbay', isBooked: true },
    },
    engineHours: {
      averageNote: 'Last 14 days · average 10h 15m on working days · 8% idle',
      days: [
        { day: 'Sun', date: 'Sep 20', driving: 0, idle: 0, isOff: true },
        { day: 'Mon', date: '21', driving: 9.2, idle: 0.8 },
        { day: 'Tue', date: '22', driving: 9.6, idle: 0.7 },
        { day: 'Wed', date: '23', driving: 10.1, idle: 0.9 },
        { day: 'Thu', date: '24', driving: 9.8, idle: 0.8 },
        { day: 'Fri', date: '25', driving: 8.4, idle: 0.7 },
        { day: 'Sat', date: '26', driving: 4.8, idle: 0.5 },
        { day: 'Sun', date: '27', driving: 0, idle: 0, isOff: true },
        { day: 'Mon', date: '28', driving: 10.0, idle: 0.8 },
        { day: 'Tue', date: '29', driving: 9.3, idle: 0.9 },
        { day: 'Wed', date: '30', driving: 10.2, idle: 1.0 },
        { day: 'Thu', date: '1', driving: 9.0, idle: 0.7 },
        { day: 'Fri', date: '2', driving: 10.5, idle: 0.9 },
        { day: 'Sat', date: 'Today', driving: 5.2, idle: 0, isToday: true },
      ],
    },
    serviceHistory: [
      {
        id: 'sh-1',
        title: 'PM-B service · brakes',
        date: 'Oct 15',
        details: 'Scheduled · Oakland shop',
        isScheduled: true,
      },
      {
        id: 'sh-2',
        title: 'Drive axle tires replaced',
        date: 'Aug 28',
        details: '$2,840 · 79,610 mi',
        isPassed: true,
      },
      {
        id: 'sh-3',
        title: 'PM-A oil and filters',
        date: 'Jul 2',
        details: '$612 · 76,980 mi',
        isPassed: true,
      },
      {
        id: 'sh-4',
        title: 'DOT annual inspection',
        date: 'May 19',
        details: 'Passed · no defects',
        isPassed: true,
      },
      {
        id: 'sh-5',
        title: 'Brake adjustment',
        date: 'Mar 4',
        details: '$340 · 70,120 mi',
        isPassed: true,
      },
    ],
    lifetimeServiceCost: '$18.6k',
    liveHealth: [
      { id: 'lh-1', label: 'Engine fault codes', value: 'None active', status: 'healthy' },
      { id: 'lh-2', label: 'Tire pressure', value: 'All 18 in range', status: 'healthy' },
      { id: 'lh-3', label: 'Reefer TR-5531', value: '34.1°F · set 34°F', status: 'healthy' },
      { id: 'lh-4', label: 'Pre-trip inspection', value: 'Passed · Marcus · 6:58 AM', status: 'healthy' },
      { id: 'lh-5', label: 'Brake pad wear', value: '68% · trending fast', status: 'warning' },
    ],
    scheduleServiceData: {
      defaultService: 'PM-B · oil, filters, lube',
      services: [
        'PM-B · oil, filters, lube',
        'PM-A · oil and inspection',
        'Brake inspection and replacement',
        'Tire replacement & alignment',
        'DOT Annual Inspection',
      ],
      defaultShop: 'Westbay shop · Oakland DC',
      shops: [
        'Westbay shop · Oakland DC',
        'Stockton Fleet Maintenance Hub',
        'Sacramento North Repair Center',
      ],
      windows: [
        {
          id: 'w-1',
          dateDay: 'Tue, Oct 6',
          time: '6:00 AM',
          impact: 'No loads until 11 AM',
          isBest: true,
          availabilityMessage: 'Marcus is off Tuesday morning. No loads need to move.',
        },
        {
          id: 'w-2',
          dateDay: 'Wed, Oct 7',
          time: '2:00 PM',
          impact: 'Moves SF-49452 to Andre',
          availabilityMessage: 'Requires transferring shipment SF-49452 to relief driver Andre Williams.',
          conflictWarning: 'Relief driver swap required',
        },
        {
          id: 'w-3',
          dateDay: 'Sat, Oct 10',
          time: '8:00 AM',
          impact: 'Shop has 1 bay left',
          availabilityMessage: 'Weekend shop capacity limited. 1 bay remaining at Oakland DC.',
        },
      ],
      sameVisitAddons: [
        {
          id: 'addon-1',
          name: 'Brake inspection',
          desc: 'Due in 600 mi · adds 40 min',
          checkedDefault: true,
          durationMinutes: 40,
        },
        {
          id: 'addon-2',
          name: 'Replace steer tires',
          desc: 'Tread at 5/32 in · legal minimum is 4/32 in',
          checkedDefault: false,
          durationMinutes: 45,
        },
      ],
    },
  },
  'V-077': {
    id: 'V-077',
    name: 'Freightliner Cascadia · V-077',
    title: 'Reefer 53\' Cascadia',
    image: '/vehicle-v077_large.jpg',
    status: 'needs_check',
    statusLabel: 'Needs check',
    lastUpdated: 'Updated 4 min ago',
    assignedDriver: {
      name: "Kevin O'Brien",
      avatar: '/avatar-marcus.png',
      dutyStatus: 'CDL-A · 4h 15m on duty',
    },
    location: 'I-80 W · Davis · 58 mph',
    plate: 'CA 7YLM812',
    vin: '1FUJGLDR8NL982141',
    modelYear: '2022',
    vehicleClass: 'Class 8 reefer tractor',
    homeBase: 'Oakland DC',
    fleetAgent: {
      recommendation: 'Service V-077 reefer unit compressor today.',
      why: 'Compressor duty cycle runs 38% longer than baseline. Temperature drift observed on SF-49033.',
      impact: 'Protects a $12.4k temperature-controlled perishable load from thermal damage.',
      serviceDueNotice: 'Reefer unit check due immediately. Optimal shop window found at Davis staging hub.',
    },
    kpis: {
      odometer: { value: '118,760 mi', diff: '+2,410 this month' },
      fuel: { value: '41%', range: '280 mi range' },
      utilization: { value: '92%', note: 'fleet average 82%', isGood: true },
      costPerMile: { value: '$2.08', note: '+$0.16 vs Aug', isGood: false },
      nextService: { value: 'Today 3 PM', note: 'Due today · Urgent', isBooked: false },
    },
    engineHours: {
      averageNote: 'Last 14 days · average 11h 20m on working days · 12% idle',
      days: [
        { day: 'Sun', date: 'Sep 20', driving: 0, idle: 0, isOff: true },
        { day: 'Mon', date: '21', driving: 10.4, idle: 1.2 },
        { day: 'Tue', date: '22', driving: 10.8, idle: 1.4 },
        { day: 'Wed', date: '23', driving: 9.8, idle: 1.1 },
        { day: 'Thu', date: '24', driving: 10.2, idle: 1.3 },
        { day: 'Fri', date: '25', driving: 11.0, idle: 1.5 },
        { day: 'Sat', date: '26', driving: 6.2, idle: 0.8 },
        { day: 'Sun', date: '27', driving: 0, idle: 0, isOff: true },
        { day: 'Mon', date: '28', driving: 10.5, idle: 1.1 },
        { day: 'Tue', date: '29', driving: 10.9, idle: 1.2 },
        { day: 'Wed', date: '30', driving: 10.1, idle: 1.0 },
        { day: 'Thu', date: '1', driving: 11.2, idle: 1.4 },
        { day: 'Fri', date: '2', driving: 9.8, idle: 1.2 },
        { day: 'Sat', date: 'Today', driving: 6.4, idle: 0, isToday: true },
      ],
    },
    serviceHistory: [
      {
        id: 'sh-077-1',
        title: 'Reefer compressor calibration',
        date: 'Today',
        details: 'Urgent check recommended',
        isScheduled: true,
      },
      {
        id: 'sh-077-2',
        title: 'PM-A engine oil and fuel filters',
        date: 'Aug 14',
        details: '$640 · 112,400 mi',
        isPassed: true,
      },
      {
        id: 'sh-077-3',
        title: 'DOT annual safety review',
        date: 'Jun 10',
        details: 'Passed · no violations',
        isPassed: true,
      },
    ],
    lifetimeServiceCost: '$24.2k',
    liveHealth: [
      { id: 'lh-077-1', label: 'Engine fault codes', value: 'None active', status: 'healthy' },
      { id: 'lh-077-2', label: 'Tire pressure', value: '17 of 18 in range', status: 'warning' },
      { id: 'lh-077-3', label: 'Reefer compressor', value: 'Drift +2.4°F · duty high', status: 'alert' },
      { id: 'lh-077-4', label: 'Pre-trip inspection', value: "Passed · Kevin · 7:15 AM", status: 'healthy' },
      { id: 'lh-077-5', label: 'Brake pad wear', value: '44% · normal wear', status: 'healthy' },
    ],
    scheduleServiceData: {
      defaultService: 'Reefer compressor service',
      services: [
        'Reefer compressor service',
        'PM-A oil and filters',
        'Tire pressure system sensor fix',
        'DOT Inspection',
      ],
      defaultShop: 'Davis Fleet Support Hub',
      shops: [
        'Davis Fleet Support Hub',
        'Westbay shop · Oakland DC',
        'Sacramento North Repair Center',
      ],
      windows: [
        {
          id: 'w-077-1',
          dateDay: 'Today, Oct 3',
          time: '3:00 PM',
          impact: '30 min turnaround at Davis',
          isBest: true,
          availabilityMessage: 'Davis staging bay is open. Kevin can dock during routine rest break.',
        },
        {
          id: 'w-077-2',
          dateDay: 'Mon, Oct 5',
          time: '7:00 AM',
          impact: 'Post-delivery inspection',
          availabilityMessage: 'Reefer load will complete delivery by 6:00 AM.',
        },
        {
          id: 'w-077-3',
          dateDay: 'Tue, Oct 6',
          time: '11:00 AM',
          impact: 'Oakland DC shop',
          availabilityMessage: 'Westbay bay 2 available upon return.',
        },
      ],
      sameVisitAddons: [
        {
          id: 'addon-077-1',
          name: 'Reefer sensor replacement',
          desc: 'Sensor drift calibration · adds 20 min',
          checkedDefault: true,
          durationMinutes: 20,
        },
        {
          id: 'addon-077-2',
          name: 'Calibrate right-steer tire sensor',
          desc: 'Tire 3 psi delta · adds 15 min',
          checkedDefault: false,
          durationMinutes: 15,
        },
      ],
    },
  },
  'V-231': {
    id: 'V-231',
    name: '2024 Volvo VNL 760 · V-231',
    title: 'Sleeper tractor',
    image: '/vehicle-v231.jpg',
    status: 'in_service',
    statusLabel: 'In service',
    lastUpdated: 'Updated 2 min ago',
    assignedDriver: {
      name: 'Andre Williams',
      avatar: '/avatar-marcus.png',
      dutyStatus: 'CDL-A · 5h 20m on duty',
    },
    location: 'I-80 W · Davis · 58 mph',
    plate: 'CA 9TBR410',
    vin: '4V4NC9EH5RN871239',
    modelYear: '2024',
    vehicleClass: 'Class 8 sleeper tractor',
    homeBase: 'Stockton DC',
    fleetAgent: {
      recommendation: 'Swap V-231 drive tires at Stockton center.',
      why: 'Tread at 4/32 in with two long hauls booked this week through high-mileage corridors.',
      impact: 'Avoids a 6h roadside blowout stop and prevents highway penalty points.',
      serviceDueNotice: 'Drive tires are at DOT warning threshold. Schedule before outbound long haul.',
    },
    kpis: {
      odometer: { value: '91,330 mi', diff: '+3,120 this month' },
      fuel: { value: '72%', range: '480 mi range' },
      utilization: { value: '94%', note: 'fleet average 82%', isGood: true },
      costPerMile: { value: '$1.86', note: '-$0.12 vs Aug', isGood: true },
      nextService: { value: 'Wed 9 AM', note: 'Pending Stockton', isBooked: false },
    },
    engineHours: {
      averageNote: 'Last 14 days · average 10h 45m on working days · 6% idle',
      days: [
        { day: 'Sun', date: 'Sep 20', driving: 0, idle: 0, isOff: true },
        { day: 'Mon', date: '21', driving: 10.1, idle: 0.6 },
        { day: 'Tue', date: '22', driving: 9.8, idle: 0.5 },
        { day: 'Wed', date: '23', driving: 10.4, idle: 0.7 },
        { day: 'Thu', date: '24', driving: 10.0, idle: 0.6 },
        { day: 'Fri', date: '25', driving: 9.6, idle: 0.5 },
        { day: 'Sat', date: '26', driving: 5.0, idle: 0.4 },
        { day: 'Sun', date: '27', driving: 0, idle: 0, isOff: true },
        { day: 'Mon', date: '28', driving: 10.5, idle: 0.6 },
        { day: 'Tue', date: '29', driving: 9.9, idle: 0.5 },
        { day: 'Wed', date: '30', driving: 10.8, idle: 0.7 },
        { day: 'Thu', date: '1', driving: 9.4, idle: 0.5 },
        { day: 'Fri', date: '2', driving: 10.2, idle: 0.6 },
        { day: 'Sat', date: 'Today', driving: 5.6, idle: 0, isToday: true },
      ],
    },
    serviceHistory: [
      {
        id: 'sh-231-1',
        title: 'Drive tires replacement',
        date: 'Oct 7',
        details: 'Scheduled · Stockton center',
        isScheduled: true,
      },
      {
        id: 'sh-231-2',
        title: 'PM-A lube & synthetic oil',
        date: 'Sep 2',
        details: '$580 · 86,100 mi',
        isPassed: true,
      },
      {
        id: 'sh-231-3',
        title: 'Alignment & balance',
        date: 'Jun 18',
        details: '$320 · 78,400 mi',
        isPassed: true,
      },
    ],
    lifetimeServiceCost: '$14.8k',
    liveHealth: [
      { id: 'lh-231-1', label: 'Engine fault codes', value: 'None active', status: 'healthy' },
      { id: 'lh-231-2', label: 'Drive tires tread', value: '4/32 in · Warning', status: 'warning' },
      { id: 'lh-231-3', label: 'Battery health', value: '13.8V · optimal', status: 'healthy' },
      { id: 'lh-231-4', label: 'Pre-trip inspection', value: 'Passed · Andre · 6:30 AM', status: 'healthy' },
      { id: 'lh-231-5', label: 'Brake pad wear', value: '38% · optimal', status: 'healthy' },
    ],
    scheduleServiceData: {
      defaultService: 'Drive tires replacement (set of 8)',
      services: [
        'Drive tires replacement (set of 8)',
        'Wheel alignment and rotation',
        'PM-A oil and filters',
        'DOT Inspection',
      ],
      defaultShop: 'Stockton Fleet Maintenance Hub',
      shops: [
        'Stockton Fleet Maintenance Hub',
        'Westbay shop · Oakland DC',
        'Sacramento North Repair Center',
      ],
      windows: [
        {
          id: 'w-231-1',
          dateDay: 'Wed, Oct 7',
          time: '9:00 AM',
          impact: 'No loads until 3 PM',
          isBest: true,
          availabilityMessage: 'Stockton bay 1 reserved. Drive tires in stock.',
        },
        {
          id: 'w-231-2',
          dateDay: 'Thu, Oct 8',
          time: '1:00 PM',
          impact: 'Shift handover window',
          availabilityMessage: 'Andre off duty; vehicle idle at Stockton DC.',
        },
        {
          id: 'w-231-3',
          dateDay: 'Fri, Oct 9',
          time: '7:30 AM',
          impact: 'Before Reno long haul',
          availabilityMessage: 'Pre-dispatch slot before interstate trip.',
        },
      ],
      sameVisitAddons: [
        {
          id: 'addon-231-1',
          name: 'Steer axle laser alignment',
          desc: 'Ensures even tread wear · adds 30 min',
          checkedDefault: true,
          durationMinutes: 30,
        },
        {
          id: 'addon-231-2',
          name: 'Hub oil inspection',
          desc: 'Seal check · adds 15 min',
          checkedDefault: false,
          durationMinutes: 15,
        },
      ],
    },
  },
  'V-118': {
    id: 'V-118',
    name: '2023 Freightliner Cascadia · V-118',
    title: 'Sleeper tractor',
    image: '/clean-truck.png',
    status: 'in_service',
    statusLabel: 'In service',
    lastUpdated: 'Updated 3 min ago',
    assignedDriver: {
      name: 'Emily Rodriguez',
      avatar: '/avatar-emily.png',
      dutyStatus: 'CDL-A · 4h 30m on duty',
    },
    location: 'I-5 S · Tracy · 52 mph',
    plate: 'CA 6KLP921',
    vin: '1FUJGLDR2PL339182',
    modelYear: '2023',
    vehicleClass: 'Class 8 sleeper tractor',
    homeBase: 'Tracy DC',
    fleetAgent: {
      recommendation: 'Move V-118 brake service to Tuesday morning.',
      why: 'Brake wear rising 22% faster since the Tracy mountain route change with heavy pallet payloads.',
      impact: 'Maintains 98% fleet availability and avoids downstream dock delays.',
      serviceDueNotice: 'Brake inspection threshold reached. Fleet Agent aligned slot with Emily’s off-duty window.',
    },
    kpis: {
      odometer: { value: '78,410 mi', diff: '+1,820 this month' },
      fuel: { value: '54%', range: '360 mi range' },
      utilization: { value: '86%', note: 'fleet average 82%', isGood: true },
      costPerMile: { value: '$1.89', note: '-$0.04 vs Aug', isGood: true },
      nextService: { value: 'Tue 8 AM', note: 'Pending approval', isBooked: false },
    },
    engineHours: {
      averageNote: 'Last 14 days · average 9h 50m on working days · 7% idle',
      days: [
        { day: 'Sun', date: 'Sep 20', driving: 0, idle: 0, isOff: true },
        { day: 'Mon', date: '21', driving: 9.0, idle: 0.7 },
        { day: 'Tue', date: '22', driving: 9.5, idle: 0.8 },
        { day: 'Wed', date: '23', driving: 9.9, idle: 0.7 },
        { day: 'Thu', date: '24', driving: 9.4, idle: 0.6 },
        { day: 'Fri', date: '25', driving: 9.8, idle: 0.8 },
        { day: 'Sat', date: '26', driving: 4.2, idle: 0.4 },
        { day: 'Sun', date: '27', driving: 0, idle: 0, isOff: true },
        { day: 'Mon', date: '28', driving: 9.8, idle: 0.7 },
        { day: 'Tue', date: '29', driving: 9.2, idle: 0.6 },
        { day: 'Wed', date: '30', driving: 10.0, idle: 0.8 },
        { day: 'Thu', date: '1', driving: 9.3, idle: 0.6 },
        { day: 'Fri', date: '2', driving: 9.7, idle: 0.7 },
        { day: 'Sat', date: 'Today', driving: 4.8, idle: 0, isToday: true },
      ],
    },
    serviceHistory: [
      {
        id: 'sh-118-1',
        title: 'Brake pads replacement',
        date: 'Tue, Oct 6',
        details: 'Scheduled · Tracy shop',
        isScheduled: true,
      },
      {
        id: 'sh-118-2',
        title: 'PM-A routine lubrication',
        date: 'Jul 24',
        details: '$540 · 72,100 mi',
        isPassed: true,
      },
      {
        id: 'sh-118-3',
        title: 'Coolant flush & radiator test',
        date: 'Apr 11',
        details: '$420 · 64,800 mi',
        isPassed: true,
      },
    ],
    lifetimeServiceCost: '$16.2k',
    liveHealth: [
      { id: 'lh-118-1', label: 'Engine fault codes', value: 'None active', status: 'healthy' },
      { id: 'lh-118-2', label: 'Tire pressure', value: 'All 18 in range', status: 'healthy' },
      { id: 'lh-118-3', label: 'Pre-trip inspection', value: 'Passed · Emily · 6:45 AM', status: 'healthy' },
      { id: 'lh-118-4', label: 'Brake pad wear', value: '72% · due soon', status: 'warning' },
    ],
    scheduleServiceData: {
      defaultService: 'Brake pad & rotor inspection',
      services: [
        'Brake pad & rotor inspection',
        'PM-B complete lubrication & oil',
        'Tire rotation and balance',
      ],
      defaultShop: 'Tracy Fleet Operations Hub',
      shops: [
        'Tracy Fleet Operations Hub',
        'Stockton Fleet Maintenance Hub',
        'Westbay shop · Oakland DC',
      ],
      windows: [
        {
          id: 'w-118-1',
          dateDay: 'Tue, Oct 6',
          time: '8:00 AM',
          impact: 'No loads until 1:00 PM',
          isBest: true,
          availabilityMessage: 'Emily has Tuesday morning off-duty. No shipments affected.',
        },
        {
          id: 'w-118-2',
          dateDay: 'Thu, Oct 8',
          time: '2:30 PM',
          impact: 'After Tracy DC unload',
          availabilityMessage: 'Bay open immediately after unloading at Tracy dock 4.',
        },
        {
          id: 'w-118-3',
          dateDay: 'Fri, Oct 9',
          time: '9:00 AM',
          impact: 'Relief driver required',
          availabilityMessage: 'Shift overlap window.',
        },
      ],
      sameVisitAddons: [
        {
          id: 'addon-118-1',
          name: 'Air brake line pressure test',
          desc: 'Inspect valves and seals · adds 25 min',
          checkedDefault: true,
          durationMinutes: 25,
        },
      ],
    },
  },
  'V-162': {
    id: 'V-162',
    name: '2021 Kenworth T680 · V-162',
    title: 'Sleeper tractor',
    image: '/vehicle-v162.jpg',
    status: 'in_service',
    statusLabel: 'In service',
    lastUpdated: 'Updated 5 min ago',
    assignedDriver: {
      name: 'Daniel Carter',
      avatar: '/avatar-emily.png',
      dutyStatus: 'CDL-A · 3h 40m on duty',
    },
    location: 'I-580 E · Livermore · 61 mph',
    plate: 'CA 5XMR718',
    vin: '1XKDDB9X1MD291884',
    modelYear: '2021',
    vehicleClass: 'Class 8 sleeper tractor',
    homeBase: 'Oakland DC',
    fleetAgent: {
      recommendation: 'Optimal engine health. PM-A due in 31 days.',
      why: 'Engine oil analysis clean, zero fault codes, low idle percentage.',
      impact: 'Operating at 99.2% mechanical reliability score across the bay route.',
      serviceDueNotice: 'Next preventive maintenance window scheduled for early November.',
    },
    kpis: {
      odometer: { value: '64,105 mi', diff: '+1,620 this month' },
      fuel: { value: '78%', range: '520 mi range' },
      utilization: { value: '95%', note: 'fleet average 82%', isGood: true },
      costPerMile: { value: '$1.81', note: '-$0.14 vs Aug', isGood: true },
      nextService: { value: 'Nov 4', note: 'PM-A in 31 days', isBooked: true },
    },
    engineHours: {
      averageNote: 'Last 14 days · average 10h 05m on working days · 5% idle',
      days: [
        { day: 'Sun', date: 'Sep 20', driving: 0, idle: 0, isOff: true },
        { day: 'Mon', date: '21', driving: 9.8, idle: 0.5 },
        { day: 'Tue', date: '22', driving: 10.2, idle: 0.6 },
        { day: 'Wed', date: '23', driving: 9.9, idle: 0.5 },
        { day: 'Thu', date: '24', driving: 10.1, idle: 0.6 },
        { day: 'Fri', date: '25', driving: 9.5, idle: 0.5 },
        { day: 'Sat', date: '26', driving: 4.5, idle: 0.3 },
        { day: 'Sun', date: '27', driving: 0, idle: 0, isOff: true },
        { day: 'Mon', date: '28', driving: 10.2, idle: 0.5 },
        { day: 'Tue', date: '29', driving: 9.8, idle: 0.6 },
        { day: 'Wed', date: '30', driving: 10.4, idle: 0.6 },
        { day: 'Thu', date: '1', driving: 9.6, idle: 0.5 },
        { day: 'Fri', date: '2', driving: 10.0, idle: 0.5 },
        { day: 'Sat', date: 'Today', driving: 5.0, idle: 0, isToday: true },
      ],
    },
    serviceHistory: [
      {
        id: 'sh-162-1',
        title: 'PM-A oil and filter service',
        date: 'Aug 1',
        details: '$590 · 58,200 mi',
        isPassed: true,
      },
      {
        id: 'sh-162-2',
        title: 'DOT annual inspection',
        date: 'May 3',
        details: 'Passed · clean report',
        isPassed: true,
      },
    ],
    lifetimeServiceCost: '$12.4k',
    liveHealth: [
      { id: 'lh-162-1', label: 'Engine fault codes', value: 'None active', status: 'healthy' },
      { id: 'lh-162-2', label: 'Tire pressure', value: 'All 18 in range', status: 'healthy' },
      { id: 'lh-162-3', label: 'Pre-trip inspection', value: 'Passed · Daniel · 7:00 AM', status: 'healthy' },
      { id: 'lh-162-4', label: 'Brake pad wear', value: '28% · like new', status: 'healthy' },
    ],
    scheduleServiceData: {
      defaultService: 'PM-A · oil and inspection',
      services: ['PM-A · oil and inspection', 'Brake system check', 'Tire rotation'],
      defaultShop: 'Westbay shop · Oakland DC',
      shops: ['Westbay shop · Oakland DC', 'Livermore Service Center'],
      windows: [
        {
          id: 'w-162-1',
          dateDay: 'Wed, Nov 4',
          time: '8:00 AM',
          impact: 'Scheduled maintenance',
          isBest: true,
          availabilityMessage: 'Daniel has scheduled 36-hour reset. Zero load conflicts.',
        },
      ],
      sameVisitAddons: [],
    },
  },
  'V-311': {
    id: 'V-311',
    name: '2022 Peterbilt 389 · V-311',
    title: 'Sleeper tractor',
    image: '/vehicle-v311.jpg',
    status: 'in_shop',
    statusLabel: 'In shop',
    lastUpdated: 'Updated 12 min ago',
    assignedDriver: null,
    location: 'Westbay shop · Oakland DC',
    plate: 'CA 4MNP619',
    vin: '1XP5DB9X6ND391084',
    modelYear: '2022',
    vehicleClass: 'Class 8 sleeper tractor',
    homeBase: 'Oakland DC',
    fleetAgent: {
      recommendation: 'In shop for scheduled differential overhaul. On schedule for Oct 4 release.',
      why: 'Scheduled preventative component renewal.',
      impact: 'Will return to active service with full warranty coverage.',
      serviceDueNotice: 'Work in progress: differential rebuild and fluid renewal.',
    },
    kpis: {
      odometer: { value: '102,215 mi', diff: '+840 this month' },
      fuel: { value: '90%', range: '610 mi range' },
      utilization: { value: '71%', note: 'in shop 2.5d', isGood: false },
      costPerMile: { value: '$2.15', note: '+$0.21 vs Aug', isGood: false },
      nextService: { value: 'Tomorrow', note: 'Est. completion 4 PM', isBooked: true },
    },
    engineHours: {
      averageNote: 'Last 14 days · in shop for maintenance',
      days: [
        { day: 'Sun', date: 'Sep 20', driving: 0, idle: 0, isOff: true },
        { day: 'Mon', date: '21', driving: 8.5, idle: 0.9 },
        { day: 'Tue', date: '22', driving: 9.0, idle: 0.8 },
        { day: 'Wed', date: '23', driving: 8.7, idle: 0.7 },
        { day: 'Thu', date: '24', driving: 9.2, idle: 0.8 },
        { day: 'Fri', date: '25', driving: 7.0, idle: 0.6 },
        { day: 'Sat', date: '26', driving: 0, idle: 0, isOff: true },
        { day: 'Sun', date: '27', driving: 0, idle: 0, isOff: true },
        { day: 'Mon', date: '28', driving: 6.0, idle: 0.5 },
        { day: 'Tue', date: '29', driving: 4.0, idle: 0.4 },
        { day: 'Wed', date: '30', driving: 0, idle: 0, isOff: true },
        { day: 'Thu', date: '1', driving: 0, idle: 0, isOff: true },
        { day: 'Fri', date: '2', driving: 0, idle: 0, isOff: true },
        { day: 'Sat', date: 'Today', driving: 0, idle: 0, isToday: true },
      ],
    },
    serviceHistory: [
      {
        id: 'sh-311-1',
        title: 'Rear differential rebuild',
        date: 'Oct 2–4',
        details: 'In progress · Oakland shop',
        isScheduled: true,
      },
      {
        id: 'sh-311-2',
        title: 'Clutch adjustment & transmission fluid',
        date: 'Jun 22',
        details: '$1,450 · 94,800 mi',
        isPassed: true,
      },
    ],
    lifetimeServiceCost: '$21.9k',
    liveHealth: [
      { id: 'lh-311-1', label: 'Engine fault codes', value: 'None active', status: 'healthy' },
      { id: 'lh-311-2', label: 'Differential rebuild', value: '85% complete', status: 'warning' },
      { id: 'lh-311-3', label: 'Fluids & pressure', value: 'Ready for test run', status: 'healthy' },
    ],
    scheduleServiceData: {
      defaultService: 'Differential check and release inspection',
      services: ['Differential check and release inspection', 'Road test certification'],
      defaultShop: 'Westbay shop · Oakland DC',
      shops: ['Westbay shop · Oakland DC'],
      windows: [
        {
          id: 'w-311-1',
          dateDay: 'Tomorrow, Oct 4',
          time: '4:00 PM',
          impact: 'Return to service release',
          isBest: true,
          availabilityMessage: 'Bay release inspection scheduled for Sunday 4 PM.',
        },
      ],
      sameVisitAddons: [],
    },
  },
  'V-212': {
    id: 'V-212',
    name: '2020 Freightliner Cascadia · V-212',
    title: 'Day cab tractor',
    image: '/vehicle-v212.jpg',
    status: 'in_service',
    statusLabel: 'In service',
    lastUpdated: 'Updated 8 min ago',
    assignedDriver: {
      name: 'Luis Hernandez',
      avatar: '/avatar-luis.png',
      dutyStatus: 'CDL-A · 7h 40m available',
    },
    location: 'Stockton DC · available now',
    plate: 'CA 3RTB810',
    vin: '1FUJGLCK8LL981142',
    modelYear: '2020',
    vehicleClass: 'Class 8 day cab',
    homeBase: 'Stockton DC',
    fleetAgent: {
      recommendation: 'Available for immediate dispatch. Next routine check in 45 days.',
      why: 'Full fuel tank, zero active fault codes, driver ready.',
      impact: 'Ideal tractor for regional shuttle runs between Stockton and Fremont.',
      serviceDueNotice: 'All systems green. PM-A due in 45 days.',
    },
    kpis: {
      odometer: { value: '58,940 mi', diff: '+1,240 this month' },
      fuel: { value: '71%', range: '420 mi range' },
      utilization: { value: '93%', note: 'fleet average 82%', isGood: true },
      costPerMile: { value: '$1.74', note: '-$0.06 vs Aug', isGood: true },
      nextService: { value: 'Nov 18', note: 'PM-A in 45 days', isBooked: false },
    },
    engineHours: {
      averageNote: 'Last 14 days · average 9h 15m on working days · 4% idle',
      days: [
        { day: 'Sun', date: 'Sep 20', driving: 0, idle: 0, isOff: true },
        { day: 'Mon', date: '21', driving: 8.8, idle: 0.4 },
        { day: 'Tue', date: '22', driving: 9.1, idle: 0.4 },
        { day: 'Wed', date: '23', driving: 9.4, idle: 0.5 },
        { day: 'Thu', date: '24', driving: 8.9, idle: 0.4 },
        { day: 'Fri', date: '25', driving: 9.2, idle: 0.4 },
        { day: 'Sat', date: '26', driving: 3.8, idle: 0.3 },
        { day: 'Sun', date: '27', driving: 0, idle: 0, isOff: true },
        { day: 'Mon', date: '28', driving: 9.0, idle: 0.4 },
        { day: 'Tue', date: '29', driving: 9.3, idle: 0.4 },
        { day: 'Wed', date: '30', driving: 9.5, idle: 0.4 },
        { day: 'Thu', date: '1', driving: 8.8, idle: 0.4 },
        { day: 'Fri', date: '2', driving: 9.1, idle: 0.4 },
        { day: 'Sat', date: 'Today', driving: 4.2, idle: 0, isToday: true },
      ],
    },
    serviceHistory: [
      {
        id: 'sh-212-1',
        title: 'PM-A oil change & lube',
        date: 'Jul 8',
        details: '$490 · 52,800 mi',
        isPassed: true,
      },
    ],
    lifetimeServiceCost: '$9.8k',
    liveHealth: [
      { id: 'lh-212-1', label: 'Engine fault codes', value: 'None active', status: 'healthy' },
      { id: 'lh-212-2', label: 'Tire pressure', value: 'All 10 in range', status: 'healthy' },
      { id: 'lh-212-3', label: 'Pre-trip inspection', value: 'Passed · Luis · 7:30 AM', status: 'healthy' },
      { id: 'lh-212-4', label: 'Brake pad wear', value: '22% · like new', status: 'healthy' },
    ],
    scheduleServiceData: {
      defaultService: 'PM-A · oil and inspection',
      services: ['PM-A · oil and inspection'],
      defaultShop: 'Stockton Fleet Maintenance Hub',
      shops: ['Stockton Fleet Maintenance Hub'],
      windows: [
        {
          id: 'w-212-1',
          dateDay: 'Wed, Nov 18',
          time: '8:00 AM',
          impact: 'Scheduled maintenance',
          isBest: true,
          availabilityMessage: 'Stockton DC local turnaround.',
        },
      ],
      sameVisitAddons: [],
    },
  },
};
