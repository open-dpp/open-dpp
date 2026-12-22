/** Elapsed time in the Replay view: `m:ss`, or `h:mm:ss` from an hour on, rounded down to seconds. */
export function formatElapsed(ms: number): string {
  const seconds = Math.floor(Math.max(0, ms) / 1000);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const ss = String(seconds % 60).padStart(2, "0");
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, "0")}:${ss}` : `${minutes}:${ss}`;
}

/** A clock time with seconds, in the admin's UI language. */
export function formatClock(locale: string, date: Date): string {
  return date.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

/** A date in the admin's UI language. */
export function formatDate(locale: string, date: Date): string {
  return date.toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" });
}

/** A date with its time of day, in the admin's UI language. */
export function formatDateTime(locale: string, date: Date): string {
  return date.toLocaleString(locale, {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
