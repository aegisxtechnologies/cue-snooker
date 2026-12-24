/**
 * A table as the web board components draw it: the club's table plus the game running on it, if any.
 * The Live tables page builds these from /api/tables/live; the demo and the preview build them locally.
 */
export interface BoardTable {
  id: string;
  name: string;
  /** Rate per game for each game type. */
  rates?: Record<string, number> | null;
  /** The rate locked in when the running game started. It wins over `rates`. */
  rate?: number;
  state?: string;
  /** Game type of the running game; null or missing when the table is idle. */
  type?: string | null;
  startedAt?: string | null;
  sessionId?: string | null;
  startedBy?: string;
  /** Games logged on this table today. */
  games?: number;
}

/** A running game as /api/sessions and /api/tables/live send it. */
export interface BoardSession {
  id: string;
  tableId: string;
  gameType: string;
  startedAt: string;
  /** The rate locked in when the game started (a synced club). */
  rate?: number;
  /** Who started it, when the club knows (a synced club). */
  startedBy?: string;
}

/** A logged game as /api/game-logs and /api/tables/live send it. */
export interface BoardLog {
  sessionId: string;
  tableId: string;
  gamesCount: number;
  /** What the bill came to, in rupees. */
  cashAmount?: number;
}
