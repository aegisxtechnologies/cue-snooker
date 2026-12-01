/** Pure session timing; no React, storage, network or platform dependencies. */
export function timerSnapshot(startedAt: string, durationSeconds: number, nowMs: number) {
  const startMs = Date.parse(startedAt);
  if (!Number.isFinite(startMs) || !Number.isFinite(nowMs)) {
    throw new RangeError('Timer timestamps must be valid');
  }
  if (!Number.isSafeInteger(durationSeconds) || durationSeconds <= 0) {
    throw new RangeError('Duration must be a positive integer number of seconds');
  }
  // Recompute from timestamps after background/resume rather than counting ticks.
  const elapsed = Math.max(0, Math.floor((nowMs - startMs) / 1000));
  const remaining = durationSeconds - elapsed;
  return { elapsed, remaining, isOvertime: remaining <= 0 };
}

export function formatTimer(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds)) throw new RangeError('Invalid timer value');
  const seconds = Math.floor(Math.abs(totalSeconds));
  const hours = Math.floor(seconds / 3600);
  const minutes = String(Math.floor((seconds % 3600) / 60)).padStart(2, '0');
  const rest = String(seconds % 60).padStart(2, '0');
  return hours > 0 ? `${hours}:${minutes}:${rest}` : `${minutes}:${rest}`;
}
