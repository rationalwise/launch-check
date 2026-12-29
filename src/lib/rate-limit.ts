const WINDOW_MS = 60_000;
const LIMIT = 10;
const visits = new Map<string, number[]>();

// Kept in memory, so each server instance counts on its own.
// Good enough to stop one person hammering it, not a full defence.
export function allow(who: string, now = Date.now()): boolean {
  for (const [key, times] of visits) if (now - times.at(-1)! >= WINDOW_MS) visits.delete(key);
  const recent = (visits.get(who) ?? []).filter((time) => now - time < WINDOW_MS);
  if (recent.length >= LIMIT) return false;
  visits.set(who, [...recent, now]);
  return true;
}
