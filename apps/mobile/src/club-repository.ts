import { GAME_DURATIONS, GAME_TYPES, INITIAL_TABLES, type GameType } from '../../../src/lib/constants';

export interface ClubTable { id: string; name: string; rates: Record<string, number> }
export interface ClubSession { startedBy?:{id:string;name:string}; id: string; tableId: string; gameType: GameType; startedAt: string; rate: number; duration: number }
export interface ClubLog { loggedBy?:{id:string;name:string}; id: string; sessionId: string; tableId: string; tableName: string; gameType: GameType; gamesCount: number; cashAmount: number; timestamp: string }
export interface ClubSnapshot { tables: ClubTable[]; sessions: ClubSession[]; logs: ClubLog[]; durations: Record<string, number> }
/** Implement with transactional SQLite before using real club data. Never import server SDKs here. */
export interface ClubRepository {
  read(): ClubSnapshot;
  start(tableId: string, gameType: GameType): Promise<ClubSession>;
  stop(sessionId: string): Promise<void>;
  log(sessionId: string, gamesCount: number): Promise<ClubLog>;
  saveSettings(tables: ClubTable[], durations: Record<string, number>): Promise<void>;
}

/** Explicit demo adapter: no network, localStorage, authentication or durable writes. */
export class DemoClubRepository implements ClubRepository {
  private state: ClubSnapshot = {
    tables: INITIAL_TABLES.map(({ id, name, rates }) => ({ id, name, rates: { ...rates } })),
    sessions: [], logs: [], durations: { ...GAME_DURATIONS },
  };
  read() { return structuredClone(this.state); }
  async start(tableId: string, gameType: GameType) {
    const table = this.state.tables.find(t => t.id === tableId);
    if (!table || !GAME_TYPES.includes(gameType)) throw new Error('Select an available table and game type.');
    if (this.state.sessions.some(s => s.tableId === tableId)) throw new Error('This table is already running.');
    const session: ClubSession = { id: crypto.randomUUID(), tableId, gameType, startedAt: new Date().toISOString(), rate: table.rates[gameType], duration: this.state.durations[gameType] };
    this.state.sessions.push(session);
    return structuredClone(session);
  }
  async stop(sessionId: string) {
    if (!this.state.sessions.some(s => s.id === sessionId)) throw new Error('Session no longer active.');
    this.state.sessions = this.state.sessions.filter(s => s.id !== sessionId);
  }
  async log(sessionId: string, gamesCount: number) {
    const session = this.state.sessions.find(s => s.id === sessionId);
    if (!session || !Number.isSafeInteger(gamesCount) || gamesCount < 1 || gamesCount > 1000) throw new Error('Select between 1 and 1000 games for an active session.');
    const table = this.state.tables.find(t => t.id === session.tableId)!;
    const log: ClubLog = { id: crypto.randomUUID(), sessionId, tableId: table.id, tableName: table.name, gameType: session.gameType, gamesCount, cashAmount: session.rate * gamesCount, timestamp: new Date().toISOString() };
    this.state.logs.unshift(log);
    await this.stop(sessionId);
    return structuredClone(log);
  }
  async saveSettings(tables: ClubTable[], durations: Record<string, number>) {
    if (this.state.sessions.length) throw new Error('Stop all demo sessions before changing settings.');
    if (new Set(tables.map(t => t.id)).size !== tables.length || tables.some(t => !t.name.trim() || GAME_TYPES.some(g => !Number.isSafeInteger(t.rates[g]) || t.rates[g] < 0 || t.rates[g] > 1000000))) throw new Error('Use a table name and whole PKR rates from 0 to 1,000,000.');
    if (GAME_TYPES.some(g => !Number.isSafeInteger(durations[g]) || durations[g] < 60 || durations[g] > 86400)) throw new Error('Durations must be between 1 minute and 24 hours.');
    this.state.tables = structuredClone(tables);
    this.state.durations = { ...durations };
  }
}
