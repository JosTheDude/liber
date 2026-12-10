import { TZDate } from "@date-fns/tz";

export const MIN = 60_000;
export const HOUR = 60 * MIN;
export const DAY = 24 * HOUR;

export type Interval = { start: number; end: number };

/** "YYYY-MM-DD" of an instant as seen in `tz`. */
export function localDate(ms: number, tz: string): string {
  const d = new TZDate(ms, tz);
  return ymd(d.getFullYear(), d.getMonth(), d.getDate());
}

export function ymd(y: number, m0: number, d: number): string {
  const dt = new Date(Date.UTC(y, m0, d));
  return dt.toISOString().slice(0, 10);
}

export function parseYmd(s: string): { y: number; m0: number; d: number } {
  const [y, m, d] = s.split("-").map(Number) as [number, number, number];
  return { y, m0: m - 1, d };
}

/** Add whole calendar days to a YYYY-MM-DD string (timezone independent). */
export function addDays(date: string, n: number): string {
  const { y, m0, d } = parseYmd(date);
  return ymd(y, m0, d + n);
}

export function weekdayOf(date: string): number {
  const { y, m0, d } = parseYmd(date);
  return new Date(Date.UTC(y, m0, d)).getUTCDay();
}

/** The UTC instant of a wall-clock time (minutes after local midnight) on `date` in `tz`. DST safe. */
export function wallToUtc(date: string, minutes: number, tz: string): number {
  const { y, m0, d } = parseYmd(date);
  return new TZDate(y, m0, d, Math.floor(minutes / 60), minutes % 60, tz).getTime();
}

/** Sort and merge overlapping or touching intervals. */
export function mergeIntervals(list: Interval[]): Interval[] {
  const sorted = list.filter((i) => i.end > i.start).sort((a, b) => a.start - b.start);
  const out: Interval[] = [];
  for (const i of sorted) {
    const last = out[out.length - 1];
    if (last && i.start <= last.end) last.end = Math.max(last.end, i.end);
    else out.push({ ...i });
  }
  return out;
}

export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Remove `cut` from every interval in `list`. */
export function subtractInterval(list: Interval[], cut: Interval): Interval[] {
  const out: Interval[] = [];
  for (const i of list) {
    if (i.end <= cut.start || i.start >= cut.end) {
      out.push(i);
      continue;
    }
    if (i.start < cut.start) out.push({ start: i.start, end: cut.start });
    if (i.end > cut.end) out.push({ start: cut.end, end: i.end });
  }
  return out;
}
