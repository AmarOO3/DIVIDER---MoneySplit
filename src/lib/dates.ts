/**
 * Divider is INR-only, so "now" means India time. The server's own clock
 * zone can't be trusted for this: Vercel runs in UTC, 5½ hours behind.
 */
export const APP_TIME_ZONE = "Asia/Kolkata";

/** A date as YYYY-MM-DD in India time. */
export function isoDateInIndia(at: Date = new Date()): string {
  return at.toLocaleDateString("en-CA", { timeZone: APP_TIME_ZONE });
}

/** Today's date as YYYY-MM-DD in India time. */
export function todayISO(): string {
  return isoDateInIndia();
}

/** The date `n` days before today, as YYYY-MM-DD in India time. */
export function daysAgoISO(n: number, now: Date = new Date()): string {
  const [y, m, d] = isoDateInIndia(now).split("-").map(Number);
  const day = new Date(Date.UTC(y, m - 1, d - n));
  return day.toISOString().slice(0, 10);
}

/** The hour of the day (0–23) in India time. */
export function hourInIndia(at: Date = new Date()): number {
  const hour = new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: APP_TIME_ZONE }).format(at);
  return Number(hour);
}

/** A friendly greeting for the time of day in India. */
export function greetingFor(at: Date = new Date()): string {
  const h = hourInIndia(at);
  if (h < 5) return "Up late";
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
}
