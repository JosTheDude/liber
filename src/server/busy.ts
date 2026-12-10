import "server-only";
import { and, eq, gt, inArray, lt } from "drizzle-orm";
import { DAY, type Interval } from "~/lib/time";
import { accessToken, freeBusy, GoogleError } from "~/server/calendar/google";
import { icsBusy } from "~/server/calendar/ics";
import { type DB, getKv, schema } from "~/server/db";

export class CalendarUnavailable extends Error {}

const BUSY_TTL = 60; // seconds (KV minimum)
const ICS_TTL = 300;

async function busyVersion(userId: string): Promise<string> {
  return (await getKv().get(`busyv:${userId}`)) ?? "0";
}

/** Call after any booking change so cached busy data is ignored. */
export async function bumpBusyVersion(userId: string) {
  await getKv().put(`busyv:${userId}`, String(Date.now()));
}

async function googleBusy(db: DB, userId: string, from: number, to: number): Promise<Interval[]> {
  const cals = await db.query.calendar.findMany({
    where: and(eq(schema.calendar.userId, userId), eq(schema.calendar.isConflict, true)),
  });
  const byAccount = new Map<string, string[]>();
  for (const c of cals) byAccount.set(c.accountId, [...(byAccount.get(c.accountId) ?? []), c.externalId]);
  const results = await Promise.all(
    [...byAccount].map(async ([accountRowId, ids]) => {
      try {
        return await freeBusy(await accessToken(accountRowId, userId), ids, from, to);
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        await db
          .update(schema.googleAccount)
          .set({ lastError: msg.slice(0, 500) })
          .where(eq(schema.googleAccount.accountId, accountRowId));
        // Fail closed: never offer times we could not check.
        throw new CalendarUnavailable(
          e instanceof GoogleError ? `Calendar check failed (${e.status})` : "Calendar check failed",
        );
      }
    }),
  );
  return results.flat();
}

async function feedBusy(db: DB, userId: string, from: number, to: number, tz: string) {
  const feeds = await db.query.icsFeed.findMany({
    where: and(eq(schema.icsFeed.userId, userId), eq(schema.icsFeed.enabled, true)),
  });
  const kv = getKv();
  const lists = await Promise.all(
    feeds.map(async (f) => {
      const key = `ics:${f.id}`;
      let body = await kv.get(key);
      if (body == null) {
        try {
          const res = await fetch(f.url.replace(/^webcal:/, "https:"), {
            headers: { accept: "text/calendar" },
          });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          body = await res.text();
          await kv.put(key, body, { expirationTtl: ICS_TTL });
          if (f.lastError) await db.update(schema.icsFeed).set({ lastError: null }).where(eq(schema.icsFeed.id, f.id));
        } catch (e) {
          await db
            .update(schema.icsFeed)
            .set({ lastError: e instanceof Error ? e.message : "fetch failed" })
            .where(eq(schema.icsFeed.id, f.id));
          throw new CalendarUnavailable(`Couldn't read calendar feed "${f.name}"`);
        }
      }
      try {
        return icsBusy(body, from, to, tz);
      } catch {
        return [];
      }
    }),
  );
  return lists.flat();
}

export async function bookingBusy(
  db: DB,
  userId: string,
  from: number,
  to: number,
  excludeBookingId?: string,
): Promise<Interval[]> {
  const rows = await db
    .select({ id: schema.booking.id, start: schema.booking.blockStart, end: schema.booking.blockEnd })
    .from(schema.booking)
    .where(
      and(
        eq(schema.booking.userId, userId),
        inArray(schema.booking.status, ["pending", "confirmed"]),
        lt(schema.booking.blockStart, to),
        gt(schema.booking.blockEnd, from),
      ),
    );
  return rows.filter((r) => r.id !== excludeBookingId).map(({ start, end }) => ({ start, end }));
}

/**
 * Everything that blocks the owner's time in [from, to): Google free/busy, ICS feeds and
 * Liber's own pending/confirmed bookings. Cached ~60s unless `fresh`.
 */
export async function getBusy(
  db: DB,
  opts: { userId: string; from: number; to: number; tz: string; fresh?: boolean; excludeBookingId?: string },
): Promise<Interval[]> {
  const { userId, from, to, tz, fresh } = opts;
  if (to - from > 70 * DAY) throw new Error("Range too large");
  const own = await bookingBusy(db, userId, from, to, opts.excludeBookingId);

  const kv = getKv();
  const key = `busy:${userId}:${await busyVersion(userId)}:${from}:${to}`;
  if (!fresh) {
    const hit = await kv.get<Interval[]>(key, "json");
    if (hit) return [...hit, ...own];
  }
  const [g, f] = await Promise.all([googleBusy(db, userId, from, to), feedBusy(db, userId, from, to, tz)]);
  const external = [...g, ...f];
  await kv.put(key, JSON.stringify(external), { expirationTtl: BUSY_TTL });
  return [...external, ...own];
}
