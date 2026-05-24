export const GAME_TYPES = ['6 Ball', '10 Ball', 'Full Frame', 'Century'] as const;
export type GameType = typeof GAME_TYPES[number];

export const TYPE_COLORS: Record<GameType, 'green' | 'blue' | 'purple' | 'amber' | 'slate' | 'red'> = {
  '6 Ball': 'green',
  '10 Ball': 'blue',
  'Full Frame': 'purple',
  'Century': 'amber'
};

export const TYPE_BADGES = [
  { label: '6Ball', value: 'PKR 4,200', color: 'green' as const },
  { label: '10Ball', value: 'PKR 3,840', color: 'blue' as const },
  { label: 'Full Frame', value: 'PKR 6,600', color: 'purple' as const },
  { label: 'Century', value: 'PKR 3,560', color: 'amber' as const }
];

export type SnookerTable = { 
  id: string; 
  name: string; 
  type: string | null; 
  state: 'idle' | 'running' | 'overtime';
  rem: number;
  ot: number;
  games: number;
  rates: Record<string, number>;
};

export const GAME_DURATIONS: Record<string, number> = {
  '6 Ball': 420,
  '10 Ball': 600,
  'Full Frame': 1200,
  'Century': 1800
};

export const INITIAL_TABLES: SnookerTable[] = [
  { id: '1', name: 'VIP Table', type: null, state: 'idle', rem: 0, ot: 0, games: 0, rates: { '6 Ball': 120, '10 Ball': 160, 'Full Frame': 300, 'Century': 500 } },
  { id: '2', name: 'Table A', type: null, state: 'idle', rem: 0, ot: 0, games: 0, rates: { '6 Ball': 100, '10 Ball': 140, 'Full Frame': 250, 'Century': 450 } },
  { id: '3', name: 'Table B', type: null, state: 'idle', rem: 0, ot: 0, games: 0, rates: { '6 Ball': 100, '10 Ball': 140, 'Full Frame': 250, 'Century': 450 } },
  { id: '4', name: 'Back Room', type: null, state: 'idle', rem: 0, ot: 0, games: 0, rates: { '6 Ball': 80, '10 Ball': 120, 'Full Frame': 200, 'Century': 400 } },
];

export const DASHBOARD_CONFIGS = {
  daily: {
    lbl: 'Revenue today',
    total: 'PKR 18,200',
    cash: '18,200', vs: '↑ 12% vs yesterday',
    games: '96', avg: 'Avg 24 per table',
    top: 'VIP Table', tsub: '31 games',
    peak: '8 PM – 9 PM',
    peakIndex: 5,
    data: [
      { name: '10 AM', value: 1200 },
      { name: '12 PM', value: 2500 },
      { name: '2 PM', value: 1800 },
      { name: '4 PM', value: 3200 },
      { name: '6 PM', value: 4500 },
      { name: '8 PM', value: 6100 },
      { name: '10 PM', value: 5200 },
    ]
  },
  weekly: {
    lbl: 'Revenue this week',
    total: 'PKR 1,12,400',
    cash: '1,12,400', vs: '↓ 3% vs last week',
    games: '640', avg: 'Avg 91 per day',
    top: 'Friday', tsub: '142 games',
    peak: 'Saturday',
    peakIndex: 5,
    data: [
      { name: 'Mon', value: 14200 },
      { name: 'Tue', value: 12500 },
      { name: 'Wed', value: 15800 },
      { name: 'Thu', value: 13200 },
      { name: 'Fri', value: 18500 },
      { name: 'Sat', value: 22100 },
      { name: 'Sun', value: 19200 },
    ]
  },
  monthly: {
    lbl: 'Revenue this month',
    total: 'PKR 4,80,000',
    cash: '4,80,000', vs: '↑ 8% vs last month',
    games: '2,800', avg: 'Avg 93 per day',
    top: 'Week 2', tsub: '750 games',
    peak: 'Saturday',
    peakIndex: 1,
    data: [
      { name: 'Wk 1', value: 110000 },
      { name: 'Wk 2', value: 135000 },
      { name: 'Wk 3', value: 120000 },
      { name: 'Wk 4', value: 115000 },
    ]
  }
};
export type DashboardTab = keyof typeof DASHBOARD_CONFIGS;

export const REPORT_CHART_DATA = [
  { name: 'Mon', value: 14200 },
  { name: 'Tue', value: 12500 },
  { name: 'Wed', value: 15800 },
  { name: 'Thu', value: 13200 },
  { name: 'Fri', value: 18500 },
  { name: 'Sat', value: 22100 },
  { name: 'Sun', value: 19200 },
];

export const GAME_TYPE_REVENUE = [
  { label: 'Full Frame', percent: 42 },
  { label: '6 Ball', percent: 28 },
  { label: '10 Ball', percent: 18 },
  { label: 'Century', percent: 12 },
];

export const LOG_ENTRIES = [
  { table: 'VIP Table', type: 'Full Frame', typeColor: 'purple' as const, time: '8:42 PM — 9:02 PM', games: 1, cash: 'PKR 300' },
  { table: 'Table B', type: '6 Ball', typeColor: 'green' as const, time: '8:15 PM — 8:36 PM', games: 3, cash: 'PKR 300' },
  { table: 'Table A', type: '10 Ball', typeColor: 'blue' as const, time: '7:50 PM — 8:20 PM', games: 3, cash: 'PKR 420' },
  { table: 'Back Room', type: 'Century', typeColor: 'amber' as const, time: '7:30 PM — 8:15 PM', games: 1, cash: 'PKR 400' },
  { table: 'VIP Table', type: 'Full Frame', typeColor: 'purple' as const, time: '7:15 PM — 8:00 PM', games: 2, cash: 'PKR 600' },
  { table: 'Table B', type: '6 Ball', typeColor: 'green' as const, time: '6:50 PM — 7:10 PM', games: 3, cash: 'PKR 300' },
  { table: 'Table A', type: '10 Ball', typeColor: 'blue' as const, time: '6:30 PM — 7:15 PM', games: 4, cash: 'PKR 560' },
  { table: 'Back Room', type: 'Full Frame', typeColor: 'purple' as const, time: '6:00 PM — 6:45 PM', games: 2, cash: 'PKR 500' },
  { table: 'VIP Table', type: '10 Ball', typeColor: 'blue' as const, time: '5:30 PM — 6:15 PM', games: 4, cash: 'PKR 640' },
  { table: 'Table B', type: '6 Ball', typeColor: 'green' as const, time: '5:15 PM — 5:45 PM', games: 5, cash: 'PKR 500' },
];
