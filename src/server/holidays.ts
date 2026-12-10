import { getKv } from "~/server/db";

/**
 * Public holidays from Nager.Date (https://date.nager.at, free, no key).
 * Only nationwide holidays count (`global: true`), so for the US that is the
 * federal list, not state-only days. Cached in KV; on a fetch failure we return
 * nothing rather than block bookings.
 */

export type Holiday = { date: string; name: string };
export type Country = { code: string; name: string };

const API = "https://date.nager.at/api/v3";
const DAY_S = 86_400;

type NagerHoliday = { date: string; localName: string; name: string; global: boolean; types?: string[] };

async function cached<T>(key: string, ttl: number, load: () => Promise<T>): Promise<T> {
  const kv = getKv();
  const hit = await kv.get(key, "json").catch(() => null);
  if (hit != null) return hit as T;
  const value = await load();
  await kv.put(key, JSON.stringify(value), { expirationTtl: ttl }).catch(() => {});
  return value;
}

async function yearHolidays(country: string, year: number): Promise<Holiday[]> {
  try {
    return await cached(`hol:${country}:${year}`, 14 * DAY_S, async () => {
      const res = await fetch(`${API}/PublicHolidays/${year}/${country}`, { headers: { accept: "application/json" } });
      if (res.status === 404) return [];
      if (!res.ok) throw new Error(`holidays ${res.status}`);
      const rows = (await res.json()) as NagerHoliday[];
      const out = new Map<string, Holiday>();
      for (const h of rows) {
        if (!h.global) continue;
        // Nager tags some federal days (US Columbus Day) as "Bank" only.
        if (h.types && !h.types.some((t) => t === "Public" || t === "Bank")) continue;
        if (!out.has(h.date)) out.set(h.date, { date: h.date, name: h.name });
      }
      return [...out.values()];
    });
  } catch (e) {
    console.warn("holiday fetch failed", country, year, e);
    return [];
  }
}

/** Holidays with `from <= date <= to` (YYYY-MM-DD strings). */
export async function holidaysBetween(country: string, from: string, to: string): Promise<Holiday[]> {
  const y0 = Number(from.slice(0, 4));
  const y1 = Number(to.slice(0, 4));
  const years: number[] = [];
  for (let y = y0; y <= y1; y++) years.push(y);
  const all = (await Promise.all(years.map((y) => yearHolidays(country, y)))).flat();
  return all.filter((h) => h.date >= from && h.date <= to).sort((a, b) => a.date.localeCompare(b.date));
}

export async function holidayCountries(): Promise<Country[]> {
  try {
    return await cached("hol:countries", 30 * DAY_S, async () => {
      const res = await fetch(`${API}/AvailableCountries`, { headers: { accept: "application/json" } });
      if (!res.ok) throw new Error(`countries ${res.status}`);
      const rows = (await res.json()) as { countryCode: string; name: string }[];
      return rows.map((r) => ({ code: r.countryCode, name: r.name })).sort((a, b) => a.name.localeCompare(b.name));
    });
  } catch {
    return [];
  }
}
