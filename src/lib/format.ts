import { TZDate } from "@date-fns/tz";
import { format } from "date-fns";

export function fmtTime(ms: number, tz: string, h12: boolean) {
  return format(new TZDate(ms, tz), h12 ? "h:mm a" : "HH:mm")
    .toLowerCase()
    .replace(" ", "");
}

export function fmtTimeParts(ms: number, tz: string, h12: boolean) {
  const d = new TZDate(ms, tz);
  return h12
    ? { time: format(d, "h:mm"), suffix: format(d, "a").toLowerCase() }
    : { time: format(d, "HH:mm"), suffix: "" };
}

export function fmtDay(ms: number, tz: string, pattern = "EEEE, MMMM d") {
  return format(new TZDate(ms, tz), pattern);
}

export function fmtDuration(min: number) {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** "GMT+1", "GMT-5:30"… for a zone at an instant. */
export function tzOffsetLabel(tz: string, at = Date.now()) {
  try {
    const part = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "shortOffset" })
      .formatToParts(at)
      .find((p) => p.type === "timeZoneName");
    // Node says "GMT+0" where browsers say "GMT"; normalise so SSR and hydration match.
    return part?.value.replace(/^GMT[+-]0(?::00)?$/, "GMT") ?? tz;
  } catch {
    return tz;
  }
}

/** UTC offset of a zone at an instant, in minutes (east positive). */
export function tzOffsetMinutes(tz: string, at = Date.now()) {
  const label = tzOffsetLabel(tz, at); // "GMT", "GMT+1", "GMT-5:30"
  const m = /^GMT([+-])(\d{1,2})(?::(\d{2}))?$/.exec(label);
  if (!m) return 0;
  return (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] ?? 0));
}

/** "6 h ahead", "5 h 30 min behind" — how far `tz` is from `base` at an instant. */
export function tzGap(tz: string, base: string, at = Date.now()) {
  const diff = tzOffsetMinutes(tz, at) - tzOffsetMinutes(base, at);
  if (diff === 0) return null;
  const abs = Math.abs(diff);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  const amount = h && m ? `${h} h ${m} min` : h ? `${h} h` : `${m} min`;
  return `${amount} ${diff > 0 ? "ahead" : "behind"}`;
}

export function tzCity(tz: string) {
  return tz.split("/").pop()?.replace(/_/g, " ") ?? tz;
}

export function allTimeZones(): string[] {
  try {
    return (Intl as unknown as { supportedValuesOf: (k: string) => string[] }).supportedValuesOf("timeZone");
  } catch {
    return ["UTC", "Europe/London", "Europe/Berlin", "America/New_York", "America/Los_Angeles", "Asia/Tokyo"];
  }
}

export function guessTimeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

export const minutesToHHMM = (m: number) =>
  `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
export const hhmmToMinutes = (s: string) => {
  const [h, m] = s.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};

/** "A", "A or B", "A, B, or C". */
export function orList(items: string[]) {
  if (items.length <= 1) return items[0] ?? "";
  if (items.length === 2) return `${items[0]} or ${items[1]}`;
  return `${items.slice(0, -1).join(", ")}, or ${items.at(-1)}`;
}
