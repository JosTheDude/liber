import ICAL from "ical.js";
import { type Interval, wallToUtc } from "~/lib/time";

const MAX_OCCURRENCES = 2000;

/**
 * Busy intervals from an ICS feed overlapping [from, to). Recurrences and exceptions are expanded,
 * TRANSPARENT and CANCELLED events are skipped, and all-day events block the whole day in `tz`.
 */
export function icsBusy(body: string, from: number, to: number, tz: string): Interval[] {
  const root = new ICAL.Component(ICAL.parse(body));
  for (const vtz of root.getAllSubcomponents("vtimezone")) ICAL.TimezoneService.register(vtz);

  const masters = new Map<string, ICAL.Event>();
  const exceptions: ICAL.Event[] = [];
  for (const comp of root.getAllSubcomponents("vevent")) {
    const ev = new ICAL.Event(comp);
    if (ev.isRecurrenceException()) exceptions.push(ev);
    else masters.set(ev.uid, ev);
  }
  for (const ex of exceptions) masters.get(ex.uid)?.relateException(ex);

  const out: Interval[] = [];
  const push = (ev: ICAL.Event, start: ICAL.Time, end: ICAL.Time) => {
    const status = String(ev.component.getFirstPropertyValue("status") ?? "").toUpperCase();
    const transp = String(ev.component.getFirstPropertyValue("transp") ?? "").toUpperCase();
    if (status === "CANCELLED" || transp === "TRANSPARENT") return;
    let s: number;
    let e: number;
    if (start.isDate) {
      s = wallToUtc(start.toString(), 0, tz);
      e = wallToUtc(end.toString(), 0, tz);
    } else {
      s = start.toJSDate().getTime();
      e = end.toJSDate().getTime();
    }
    if (e <= from || s >= to) return;
    out.push({ start: s, end: e });
  };

  for (const ev of masters.values()) {
    if (!ev.startDate) continue;
    if (!ev.isRecurring()) {
      push(ev, ev.startDate, ev.endDate ?? ev.startDate);
      continue;
    }
    const it = ev.iterator();
    for (let i = 0, next = it.next(); next && i < MAX_OCCURRENCES * 20; i++, next = it.next()) {
      if (next.toJSDate().getTime() >= to) break;
      const occ = ev.getOccurrenceDetails(next);
      push(occ.item, occ.startDate, occ.endDate);
      if (out.length > MAX_OCCURRENCES) break;
    }
  }
  return out;
}
