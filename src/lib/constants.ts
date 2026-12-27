export const GAME_TYPES = ['6 Ball', '10 Ball', 'Full Frame', 'Century'] as const;
export type GameType = typeof GAME_TYPES[number];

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
