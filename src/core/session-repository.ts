import { timerSnapshot } from './timer';

export interface TimerSession {
  id: string;
  startedAt: string;
  durationSeconds: number;
}

/** Local timer port. Durable club operations will need a separate transactional port. */
export interface SessionRepository {
  readonly persistence: 'temporary' | 'durable';
  getActive(): Promise<TimerSession | null>;
  start(session: TimerSession): Promise<void>;
  stop(id: string): Promise<void>;
}

/** Sandbox only. This adapter deliberately loses state when the app reloads. */
export class MemorySessionRepository implements SessionRepository {
  readonly persistence = 'temporary' as const;
  private active: TimerSession | null = null;

  async getActive() {
    return this.active ? { ...this.active } : null;
  }

  async start(session: TimerSession) {
    if (!session.id.trim()) throw new Error('Session ID is required');
    timerSnapshot(session.startedAt, session.durationSeconds, Date.parse(session.startedAt));
    if (this.active) throw new Error('A timer is already running');
    this.active = { ...session };
  }

  async stop(id: string) {
    if (!this.active || this.active.id !== id) throw new Error('Active session not found');
    this.active = null;
  }
}
