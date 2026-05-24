import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { SnookerTable, INITIAL_TABLES, GameType, GAME_DURATIONS } from '@/lib/constants';

export interface GameLog {
  id: string;
  tableId: string;
  tableName: string;
  gameType: GameType;
  gamesCount: number;
  cashAmount: number;
  timestamp: string; // ISO string
}

interface TableStore {
  tables: SnookerTable[];
  logs: GameLog[];
  durations: Record<GameType, number>;
  startTimer: (id: string, type: GameType) => void;
  stopTable: (id: string) => void;
  saveLog: (id: string, gamesCount: number) => void;
  tickTime: () => void;
  addTable: () => void;
  removeTable: (id: string) => void;
  updateTable: (id: string, data: Partial<SnookerTable>) => void;
  updateDuration: (type: GameType, seconds: number) => void;
  eraseAllData: () => void;
  loadMockupData: () => void;
}

export const useTableStore = create<TableStore>()(
  persist(
    (set) => ({
      tables: INITIAL_TABLES,
      logs: [],
      durations: {
        '6 Ball': 420,
        '10 Ball': 600,
        'Full Frame': 1200,
        'Century': 1800
      },

      startTimer: (id, type) => set((state) => ({
        tables: state.tables.map(t => {
          if (t.id === id) {
            return {
              ...t,
              state: 'running' as const,
              type,
              rem: state.durations[type] || GAME_DURATIONS[type] || 600,
              ot: 0,
            };
          }
          return t;
        })
      })),

      stopTable: (id) => set((state) => ({
        tables: state.tables.map(t => {
          if (t.id === id) {
            return { ...t, state: 'idle' as const, rem: 0, ot: 0, type: null };
          }
          return t;
        })
      })),

      saveLog: (id, gamesCount) => set((state) => {
        const table = state.tables.find(t => t.id === id);
        if (!table) return {};

        const gameType = (table.type || '6 Ball') as GameType;
        const rate = table.rates[gameType] || 100;
        const cashAmount = Math.round(rate * gamesCount);

        const newLog: GameLog = {
          id: `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
          tableId: id,
          tableName: table.name,
          gameType,
          gamesCount,
          cashAmount,
          timestamp: new Date().toISOString(),
        };

        return {
          logs: [newLog, ...state.logs],
          tables: state.tables.map(t => {
            if (t.id === id) {
              return { 
                ...t, 
                games: t.games + gamesCount,
                state: 'idle' as const, 
                rem: 0, 
                ot: 0, 
                type: null 
              };
            }
            return t;
          })
        };
      }),

      tickTime: () => set((state) => {
        let needsUpdate = false;
        const newTables = state.tables.map(t => {
          if (t.state === 'running') {
            needsUpdate = true;
            const newRem = t.rem - 1;
            if (newRem <= 0) {
              return { ...t, state: 'overtime' as const, rem: 0, ot: 1 };
            }
            return { ...t, rem: newRem };
          } else if (t.state === 'overtime') {
            needsUpdate = true;
            return { ...t, ot: t.ot + 1 };
          }
          return t;
        });

        return needsUpdate ? { tables: newTables } : {};
      }),

      addTable: () => set((state) => {
        const newId = Date.now().toString();
        const newTable: SnookerTable = {
          id: newId,
          name: `Table ${String.fromCharCode(65 + state.tables.length)}`,
          type: null,
          state: 'idle',
          rem: 0,
          ot: 0,
          games: 0,
          rates: { '6 Ball': 100, '10 Ball': 140, 'Full Frame': 250, 'Century': 450 }
        };
        return { tables: [...state.tables, newTable] };
      }),

      removeTable: (id) => set((state) => ({
        tables: state.tables.filter(t => t.id !== id)
      })),

      updateTable: (id, data) => set((state) => ({
        tables: state.tables.map(t => t.id === id ? { ...t, ...data } : t)
      })),

      updateDuration: (type, seconds) => set((state) => ({
        durations: {
          ...state.durations,
          [type]: seconds
        }
      })),

      eraseAllData: () => set((state) => ({
        logs: [],
        tables: state.tables.map(t => ({
          ...t,
          games: 0,
          state: 'idle' as const,
          rem: 0,
          ot: 0,
          type: null
        }))
      })),

      loadMockupData: () => {
        const baseTime = Date.now();
        const parseTime = (daysAgo: number, hour: number, minute: number) => {
          const d = new Date(baseTime);
          d.setDate(d.getDate() - daysAgo);
          d.setHours(hour, minute, 0, 0);
          return d.toISOString();
        };

        // Create standard mock logs spanning the last 7 days to generate amazing graphs
        const mockLogs: GameLog[] = [];
        
        // Today's logs (matching details on standard dashboard today)
        const todayLogsData = [
          { tableId: '1', tableName: 'VIP Table', gameType: 'Full Frame' as GameType, count: 1, hour: 20, min: 42 },
          { tableId: '3', tableName: 'Table B', gameType: '6 Ball' as GameType, count: 3, hour: 20, min: 15 },
          { tableId: '2', tableName: 'Table A', gameType: '10 Ball' as GameType, count: 3, hour: 19, min: 50 },
          { tableId: '4', tableName: 'Back Room', gameType: 'Century' as GameType, count: 1, hour: 19, min: 30 },
          { tableId: '1', tableName: 'VIP Table', gameType: 'Full Frame' as GameType, count: 2, hour: 19, min: 15 },
          { tableId: '3', tableName: 'Table B', gameType: '6 Ball' as GameType, count: 3, hour: 18, min: 50 },
          { tableId: '2', tableName: 'Table A', gameType: '10 Ball' as GameType, count: 4, hour: 18, min: 30 },
          { tableId: '4', tableName: 'Back Room', gameType: 'Full Frame' as GameType, count: 2, hour: 18, min: 0 },
          { tableId: '1', tableName: 'VIP Table', gameType: '10 Ball' as GameType, count: 4, hour: 17, min: 30 },
          { tableId: '3', tableName: 'Table B', gameType: '6 Ball' as GameType, count: 5, hour: 17, min: 15 },
          // A few earlier today
          { tableId: '1', tableName: 'VIP Table', gameType: 'Century' as GameType, count: 2, hour: 14, min: 10 },
          { tableId: '4', tableName: 'Back Room', gameType: '6 Ball' as GameType, count: 4, hour: 12, min: 5 },
          { tableId: '2', tableName: 'Table A', gameType: 'Full Frame' as GameType, count: 1, hour: 10, min: 15 },
        ];

        const ratesMap: Record<string, Record<string, number>> = {
          '1': { '6 Ball': 120, '10 Ball': 160, 'Full Frame': 300, 'Century': 500 },
          '2': { '6 Ball': 100, '10 Ball': 140, 'Full Frame': 250, 'Century': 450 },
          '3': { '6 Ball': 100, '10 Ball': 140, 'Full Frame': 250, 'Century': 450 },
          '4': { '6 Ball': 80, '10 Ball': 120, 'Full Frame': 200, 'Century': 400 },
        };

        todayLogsData.forEach((ld, idx) => {
          const rates = ratesMap[ld.tableId] || { '6 Ball': 100, '10 Ball': 140, 'Full Frame': 250, 'Century': 450 };
          const r = rates[ld.gameType] || 100;
          mockLogs.push({
            id: `mock-today-${idx}`,
            tableId: ld.tableId,
            tableName: ld.tableName,
            gameType: ld.gameType,
            gamesCount: ld.count,
            cashAmount: Math.round(r * ld.count),
            timestamp: parseTime(0, ld.hour, ld.min),
          });
        });

        // Add logs for yesterday (1 day ago) - total ~PKR 16,250
        const yesterdayLogs = [
          { tableId: '1', tableName: 'VIP Table', gameType: 'Full Frame' as GameType, count: 10, hour: 20, min: 0 },
          { tableId: '2', tableName: 'Table A', gameType: '10 Ball' as GameType, count: 12, hour: 18, min: 0 },
          { tableId: '3', tableName: 'Table B', gameType: '6 Ball' as GameType, count: 15, hour: 16, min: 0 },
          { tableId: '4', tableName: 'Back Room', gameType: 'Century' as GameType, count: 8, hour: 14, min: 0 },
        ];
        yesterdayLogs.forEach((ld, idx) => {
          const rates = ratesMap[ld.tableId] || { '6 Ball': 100, '10 Ball': 140, 'Full Frame': 250, 'Century': 450 };
          const r = rates[ld.gameType] || 100;
          mockLogs.push({
            id: `mock-yest-${idx}`,
            tableId: ld.tableId,
            tableName: ld.tableName,
            gameType: ld.gameType,
            gamesCount: ld.count,
            cashAmount: Math.round(r * ld.count),
            timestamp: parseTime(1, ld.hour, ld.min),
          });
        });

        // Spreading logs over previous 5 days (2 to 6 days ago)
        for (let day = 2; day <= 6; day++) {
          const dayData = [
            { tableId: '1', tableName: 'VIP Table', gameType: 'Full Frame' as GameType, count: 8 + day, hour: 20, min: 10 },
            { tableId: '2', tableName: 'Table A', gameType: '10 Ball' as GameType, count: 6 + day, hour: 18, min: 20 },
            { tableId: '3', tableName: 'Table B', gameType: '6 Ball' as GameType, count: 10 + day, hour: 15, min: 30 },
            { tableId: '4', tableName: 'Back Room', gameType: 'Century' as GameType, count: 4 + day, hour: 13, min: 45 },
          ];
          dayData.forEach((ld, idx) => {
            const rates = ratesMap[ld.tableId] || { '6 Ball': 100, '10 Ball': 140, 'Full Frame': 250, 'Century': 450 };
            const r = rates[ld.gameType] || 100;
            mockLogs.push({
              id: `mock-day${day}-${idx}`,
              tableId: ld.tableId,
              tableName: ld.tableName,
              gameType: ld.gameType,
              gamesCount: ld.count,
              cashAmount: Math.round(r * ld.count),
              timestamp: parseTime(day, ld.hour, ld.min),
            });
          });
        }

        // Sum game counts for each table today
        const tableGamesToday: Record<string, number> = {};
        mockLogs.forEach(l => {
          const lDate = new Date(l.timestamp).toDateString();
          const todayStr = new Date(baseTime).toDateString();
          if (lDate === todayStr) {
            tableGamesToday[l.tableId] = (tableGamesToday[l.tableId] || 0) + l.gamesCount;
          }
        });

        set((state) => ({
          logs: mockLogs,
          tables: state.tables.map(t => ({
            ...t,
            games: tableGamesToday[t.id] || 0,
            state: 'idle' as const,
            rem: 0,
            ot: 0,
            type: null
          }))
        }));
      }
    }),
    {
      name: 'cuecloud-store',
      storage: createJSONStorage(() => localStorage),
    }
  )
);
