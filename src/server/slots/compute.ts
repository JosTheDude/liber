import { addDays, DAY, type Interval, localDate, MIN, mergeIntervals, wallToUtc, weekdayOf } from "~/lib/time";

export type WeeklyRule = { weekday: number; startMin: number; endMin: number };
export type DateOverride = { date: string; startMin: number | null; endMin: number | null };

export type SlotInput = {
  timezone: string;
  rules: WeeklyRule[];
  overrides: DateOverride[];
  /** Busy time from calendars and existing bookings (already including their own buffers). */
  busy: Interval[];
  durationMin: number;
  /** Step between slot starts. Defaults to the duration. */
  intervalMin?: number | null;
  bufferBeforeMin?: number;
  bufferAfterMin?: number;
  minNoticeMin?: number;
  windowDays?: number;
  dailyCap?: number | null;
  /** Starts of existing bookings of this event type, for the daily cap. */
  existingStarts?: number[];
  /** Only return slots starting in [from, to). */
  from: number;
  to: number;
  now: number;
};

/** Expand weekly rules + overrides into concrete UTC availability over [from, to). */
export function availability(input: Pick<SlotInput, "timezone" | "rules" | "overrides" | "from" | "to">): Interval[] {
  const { timezone: tz, rules, overrides, from, to } = input;
  const byDate = new Map<string, DateOverride[]>();
  for (const o of overrides) {
    const list = byDate.get(o.date) ?? [];
    list.push(o);
    byDate.set(o.date, list);
  }
  const out: Interval[] = [];
  // Pad a day each side so ranges that cross midnight in other zones are covered.
  const last = addDays(localDate(to, tz), 1);
  for (let date = addDays(localDate(from, tz), -1); date <= last; date = addDays(date, 1)) {
    const ov = byDate.get(date);
    const ranges = ov
      ? ov.flatMap((o) => (o.startMin == null || o.endMin == null ? [] : [{ startMin: o.startMin, endMin: o.endMin }]))
      : rules.filter((r) => r.weekday === weekdayOf(date));
    for (const r of ranges) {
      if (r.endMin <= r.startMin) continue;
      out.push({ start: wallToUtc(date, r.startMin, tz), end: wallToUtc(date, r.endMin, tz) });
    }
  }
  return mergeIntervals(out);
}

export function computeSlots(input: SlotInput): number[] {
  const dur = input.durationMin * MIN;
  const step = Math.max(5, input.intervalMin ?? input.durationMin) * MIN;
  const bb = (input.bufferBeforeMin ?? 0) * MIN;
  const ba = (input.bufferAfterMin ?? 0) * MIN;
  const earliest = input.now + (input.minNoticeMin ?? 0) * MIN;
  const latest = input.now + (input.windowDays ?? 60) * DAY;
  const from = Math.max(input.from, earliest);
  const to = Math.min(input.to, latest);
  if (to <= from || dur <= 0) return [];

  const busy = mergeIntervals(input.busy);
  const avail = availability({ ...input, from: from - DAY, to: to + DAY });

  const perDay = new Map<string, number>();
  if (input.dailyCap) {
    for (const s of input.existingStarts ?? []) {
      const k = localDate(s, input.timezone);
      perDay.set(k, (perDay.get(k) ?? 0) + 1);
    }
  }

  const out: number[] = [];
  let bi = 0;
  for (const a of avail) {
    for (let s = a.start; s + dur <= a.end; s += step) {
      if (s < from) continue;
      if (s >= to) break;
      const blockStart = s - bb;
      const blockEnd = s + dur + ba;
      // Busy is sorted; skip entries that end before this block.
      while (bi < busy.length && (busy[bi] as Interval).end <= blockStart - DAY) bi++;
      let clash = false;
      for (let j = bi; j < busy.length; j++) {
        const b = busy[j] as Interval;
        if (b.start >= blockEnd) break;
        if (b.end > blockStart) {
          clash = true;
          break;
        }
      }
      if (clash) continue;
      if (input.dailyCap) {
        const k = localDate(s, input.timezone);
        if ((perDay.get(k) ?? 0) >= input.dailyCap) continue;
      }
      out.push(s);
    }
  }
  return [...new Set(out)].sort((x, y) => x - y);
}
