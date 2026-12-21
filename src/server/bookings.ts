import { parsePhoneNumberFromString } from "libphonenumber-js/min";
import "server-only";
import { TRPCError } from "@trpc/server";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { env } from "~/env";
import { renderEventTitle } from "~/lib/event-title";
import { addDays, DAY, HOUR, localDate, MIN, subtractInterval } from "~/lib/time";
import { bumpBusyVersion, CalendarUnavailable, getBusy } from "~/server/busy";
import { accessToken, deleteEvent, insertEvent, meetUrl, patchEventTimes } from "~/server/calendar/google";
import { bookingUid, randomToken, safeEqual, sha256 } from "~/server/crypto";
import { after, type DB, schema } from "~/server/db";
import type { BookingLocation, LocationOption } from "~/server/db/schema";
import { googleAddLink, icsEvent } from "~/server/email/ics";
import { sendEmail } from "~/server/email/send";
import { layout, whenText } from "~/server/email/templates";
import { holidaysBetween } from "~/server/holidays";
import { findOwner, type Owner } from "~/server/owner";
import { computeSlots, type DateOverride } from "~/server/slots/compute";

type EventType = typeof schema.eventType.$inferSelect;
type Booking = typeof schema.booking.$inferSelect;

export const manageUrl = (uid: string, token: string) => `${env.APP_URL}/booking/${uid}?t=${token}`;

export function locationLabel(l: BookingLocation | LocationOption | null | undefined): string {
  if (!l) return "To be decided";
  switch (l.kind) {
    case "google_meet":
      return "url" in l && l.url ? l.url : "Google Meet";
    case "link":
      return l.url;
    case "phone":
      return "number" in l ? `Phone: ${l.number}` : "Phone call";
    case "in_person":
      return l.address;
    case "slack_huddle": {
      const where = l.workspace ? ` (${l.workspace})` : "";
      return "username" in l ? `Slack Huddle with ${l.username}${where}` : `Slack Huddle${where}`;
    }
  }
}

export async function loadSchedule(db: DB, scheduleId: string | null, userId: string) {
  const s = scheduleId
    ? await db.query.schedule.findFirst({
        where: eq(schema.schedule.id, scheduleId),
        with: { rules: true, overrides: true },
      })
    : await db.query.schedule.findFirst({
        where: and(eq(schema.schedule.userId, userId), eq(schema.schedule.isDefault, true)),
        with: { rules: true, overrides: true },
      });
  if (!s) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "No availability set up yet" });
  return s;
}

export async function loadEventType(db: DB, slug: string) {
  const owner = await findOwner(db);
  if (!owner) return null;
  const et = await db.query.eventType.findFirst({
    where: and(eq(schema.eventType.userId, owner.user.id), eq(schema.eventType.slug, slug)),
  });
  if (!et || !et.enabled) return null;
  return { owner, et };
}

/** Bookable slot starts (UTC ms) for an event type in [from, to). */
export async function slotsFor(
  db: DB,
  o: {
    owner: Owner;
    et: EventType;
    duration: number;
    from: number;
    to: number;
    fresh?: boolean;
    reschedule?: Booking;
    now?: number;
  },
) {
  const { owner, et, duration } = o;
  const sched = await loadSchedule(db, et.scheduleId, owner.user.id);
  let busy = await getBusy(db, {
    userId: owner.user.id,
    from: o.from - DAY,
    to: o.to + DAY,
    tz: sched.timezone,
    fresh: o.fresh,
    excludeBookingId: o.reschedule?.id,
  });
  // When moving a booking, its own Google event must not block the new time.
  if (o.reschedule) busy = subtractInterval(busy, { start: o.reschedule.startAt, end: o.reschedule.endAt });

  const existing = et.dailyCap
    ? (
        await db
          .select({ start: schema.booking.startAt, id: schema.booking.id })
          .from(schema.booking)
          .where(and(eq(schema.booking.eventTypeId, et.id), inArray(schema.booking.status, ["pending", "confirmed"])))
      )
        .filter((b) => b.id !== o.reschedule?.id)
        .map((b) => b.start)
    : [];

  // Public holidays are days off, unless a date override for that day says otherwise.
  let overrides: DateOverride[] = sched.overrides;
  if (sched.holidayCountry) {
    const set = new Set(sched.overrides.map((x) => x.date));
    const days = await holidaysBetween(
      sched.holidayCountry,
      addDays(localDate(o.from, sched.timezone), -1),
      addDays(localDate(o.to, sched.timezone), 1),
    );
    overrides = [
      ...sched.overrides,
      ...days.filter((h) => !set.has(h.date)).map((h) => ({ date: h.date, startMin: null, endMin: null })),
    ];
  }

  return computeSlots({
    timezone: sched.timezone,
    rules: sched.rules,
    overrides,
    busy,
    durationMin: duration,
    intervalMin: et.slotIntervalMin,
    bufferBeforeMin: et.bufferBefore,
    bufferAfterMin: et.bufferAfter,
    minNoticeMin: et.minNoticeMin,
    windowDays: et.windowDays,
    dailyCap: et.dailyCap,
    existingStarts: existing,
    from: o.from,
    to: o.to,
    now: o.now ?? Date.now(),
  });
}

/** The link's own calendar if it has one (and it's still writable), else the default. */
async function destinationCalendar(db: DB, userId: string, et: EventType | null) {
  if (et?.destinationCalendarId) {
    const own = await db.query.calendar.findFirst({
      where: and(eq(schema.calendar.id, et.destinationCalendarId), eq(schema.calendar.userId, userId)),
    });
    if (own?.canWrite) return own;
  }
  return db.query.calendar.findFirst({
    where: and(eq(schema.calendar.userId, userId), eq(schema.calendar.isDestination, true)),
  });
}

function eventDescription(b: Booking, et: EventType | null, manage: string | null) {
  const lines = [`Booked with Liber${et ? ` · ${et.title}` : ""}`];
  if (b.notes) lines.push("", `Notes from ${b.bookerName}:`, b.notes);
  const answers = Object.entries(b.answers ?? {});
  if (answers.length && et) {
    lines.push("");
    for (const [qid, v] of answers) {
      const q = et.questions.find((x) => x.id === qid);
      if (q) lines.push(`${q.label}: ${typeof v === "boolean" ? (v ? "Yes" : "No") : v}`);
    }
  }
  if (manage) lines.push("", `Need to change it? ${manage}`);
  return lines.join("\n");
}

/** Create the Google event for a booking. Returns event id + resolved location. */
async function pushToGoogle(db: DB, owner: Owner, b: Booking, et: EventType | null, manage: string | null) {
  const cal = await destinationCalendar(db, owner.user.id, et);
  if (!cal) return null;
  const token = await accessToken(cal.accountId, owner.user.id);
  const loc = b.location;
  const ev = await insertEvent(token, cal.externalId, {
    summary: renderEventTitle(et?.eventTitle, { name: b.bookerName, link: b.title, host: owner.profile.name }),
    description: eventDescription(b, et, manage),
    start: b.startAt,
    end: b.endAt,
    timeZone: owner.profile.timezone,
    attendees: [{ email: b.bookerEmail, displayName: b.bookerName }],
    location: loc && loc.kind !== "google_meet" ? locationLabel(loc) : undefined,
    meet: loc?.kind === "google_meet",
    requestId: b.uid,
  });
  const location: BookingLocation | null =
    loc?.kind === "google_meet" ? { kind: "google_meet", url: meetUrl(ev) } : loc;
  await db
    .update(schema.booking)
    .set({ googleEventId: ev.id, calendarId: cal.id, location })
    .where(eq(schema.booking.id, b.id));
  return { eventId: ev.id, location };
}

async function verifyTurnstile(token: string | undefined, ip: string | null) {
  // Enforced only when both halves are configured, so a missing key never blocks bookings.
  if (!env.TURNSTILE_SECRET_KEY || !env.TURNSTILE_SITE_KEY) return;
  if (!token) throw new TRPCError({ code: "BAD_REQUEST", message: "Please complete the check" });
  const form = new FormData();
  form.append("secret", env.TURNSTILE_SECRET_KEY);
  form.append("response", token);
  if (ip) form.append("remoteip", ip);
  const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    body: form,
  });
  const data = (await res.json()) as { success: boolean };
  if (!data.success) throw new TRPCError({ code: "BAD_REQUEST", message: "Verification failed, try again" });
}

async function rateLimit(kv: KVNamespace, key: string, max: number, windowSec: number) {
  const k = `rl:${key}:${Math.floor(Date.now() / 1000 / windowSec)}`;
  const n = Number((await kv.get(k)) ?? 0);
  if (n >= max) throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Too many bookings, try later" });
  await kv.put(k, String(n + 1), { expirationTtl: Math.max(60, windowSec) });
}

export type CreateBookingInput = {
  slug: string;
  duration: number;
  start: number;
  name: string;
  email: string;
  timeZone: string;
  notes?: string;
  answers: Record<string, string | boolean>;
  locationIndex: number;
  phone?: string;
  slack?: string;
  singleUseToken?: string;
  turnstileToken?: string;
};

export async function createBooking(db: DB, kv: KVNamespace, input: CreateBookingInput, ip: string | null) {
  const found = await loadEventType(db, input.slug);
  if (!found) throw new TRPCError({ code: "NOT_FOUND", message: "This link doesn't exist" });
  const { owner, et } = found;

  await verifyTurnstile(input.turnstileToken, ip);
  await rateLimit(kv, `ip:${ip ?? "unknown"}`, 8, 3600);
  await rateLimit(kv, `email:${input.email.toLowerCase()}`, 5, 86400);

  if (!et.durations.includes(input.duration))
    throw new TRPCError({ code: "BAD_REQUEST", message: "That length isn't offered" });

  // Required questions.
  for (const q of et.questions) {
    const v = input.answers[q.id];
    if (q.required && (v === undefined || v === "" || v === false))
      throw new TRPCError({ code: "BAD_REQUEST", message: `"${q.label}" is required` });
  }

  // Single-use links.
  let singleUse: typeof schema.singleUseLink.$inferSelect | undefined;
  if (et.visibility === "single_use") {
    if (!input.singleUseToken) throw new TRPCError({ code: "FORBIDDEN", message: "This link needs an invite" });
    singleUse = await db.query.singleUseLink.findFirst({
      where: and(eq(schema.singleUseLink.token, input.singleUseToken), eq(schema.singleUseLink.eventTypeId, et.id)),
    });
    if (!singleUse || singleUse.usedAt)
      throw new TRPCError({ code: "FORBIDDEN", message: "This invite link was already used" });
  }

  // Location.
  const opt = et.locations[input.locationIndex] ?? et.locations[0];
  let location: BookingLocation | null = null;
  if (opt) {
    if (opt.kind === "phone") {
      if (!input.phone?.trim()) throw new TRPCError({ code: "BAD_REQUEST", message: "Add a phone number" });
      const n = parsePhoneNumberFromString(input.phone.trim());
      if (!n?.isValid()) throw new TRPCError({ code: "BAD_REQUEST", message: "Check the phone number" });
      location = { kind: "phone", number: n.formatInternational() };
    } else if (opt.kind === "slack_huddle") {
      const u = input.slack?.trim().replace(/^@?/, "@");
      if (!u || u === "@") throw new TRPCError({ code: "BAD_REQUEST", message: "Add your Slack username" });
      location = { kind: "slack_huddle", username: u, workspace: opt.workspace || undefined };
    } else location = opt;
  }

  // Re-check against live calendars (no cache).
  const end = input.start + input.duration * MIN;
  let ok: number[];
  try {
    ok = await slotsFor(db, {
      owner,
      et,
      duration: input.duration,
      from: input.start,
      to: input.start + 1,
      fresh: true,
    });
  } catch (e) {
    if (e instanceof CalendarUnavailable)
      throw new TRPCError({
        code: "SERVICE_UNAVAILABLE",
        message: "Couldn't check the calendar right now. Try again in a minute.",
      });
    throw e;
  }
  if (!ok.includes(input.start)) throw new TRPCError({ code: "CONFLICT", message: "That time was just taken" });

  const token = randomToken();
  const uid = bookingUid();
  const blockStart = input.start - et.bufferBefore * MIN;
  const blockEnd = end + et.bufferAfter * MIN;
  const status = et.requiresConfirmation ? "pending" : "confirmed";
  const id = crypto.randomUUID();
  const now = Date.now();

  // Atomic insert: only succeeds if nothing overlaps (D1 is single-writer).
  const res = await db.run(sql`
    INSERT INTO booking (id, uid, user_id, event_type_id, title, start_at, end_at, block_start, block_end,
      status, booker_name, booker_email, booker_tz, notes, answers, location, manage_token_hash,
      single_use_link_id, reschedule_count, created_at, updated_at)
    SELECT ${id}, ${uid}, ${owner.user.id}, ${et.id}, ${et.title}, ${input.start}, ${end}, ${blockStart}, ${blockEnd},
      ${status}, ${input.name.trim()}, ${input.email.trim().toLowerCase()}, ${input.timeZone}, ${(et.askNotes && input.notes?.trim()) || null},
      ${JSON.stringify(input.answers)}, ${location ? JSON.stringify(location) : null}, ${await sha256(token)},
      ${singleUse?.id ?? null}, 0, ${now}, ${now}
    WHERE NOT EXISTS (
      SELECT 1 FROM booking WHERE user_id = ${owner.user.id} AND status IN ('pending','confirmed')
        AND block_start < ${blockEnd} AND block_end > ${blockStart}
    )`);
  if (!res.meta.changes) throw new TRPCError({ code: "CONFLICT", message: "That time was just taken" });

  if (singleUse) {
    const used = await db
      .update(schema.singleUseLink)
      .set({ usedAt: new Date() })
      .where(and(eq(schema.singleUseLink.id, singleUse.id), isNull(schema.singleUseLink.usedAt)))
      .returning();
    if (!used.length) {
      await db.delete(schema.booking).where(eq(schema.booking.id, id));
      throw new TRPCError({ code: "FORBIDDEN", message: "This invite link was already used" });
    }
  }

  let b = (await db.query.booking.findFirst({ where: eq(schema.booking.id, id) }))!;
  const manage = manageUrl(uid, token);

  if (status === "confirmed") {
    try {
      const g = await pushToGoogle(db, owner, b, et, manage);
      if (g) b = { ...b, googleEventId: g.eventId, location: g.location };
    } catch (e) {
      console.error("[booking] google insert failed", e);
      await db.delete(schema.booking).where(eq(schema.booking.id, id));
      if (singleUse)
        await db.update(schema.singleUseLink).set({ usedAt: null }).where(eq(schema.singleUseLink.id, singleUse.id));
      throw new TRPCError({
        code: "SERVICE_UNAVAILABLE",
        message: "Couldn't add it to the calendar. Nothing was booked, please try again.",
      });
    }
  }

  after(bumpBusyVersion(owner.user.id));
  after(status === "confirmed" ? notifyConfirmed(owner, b, et, manage) : notifyRequested(owner, b, et, manage));
  return { uid, token, status, location: b.location, start: b.startAt, end: b.endAt };
}

/** Load a booking via its manage token. */
export async function bookingByToken(db: DB, uid: string, token: string) {
  const b = await db.query.booking.findFirst({ where: eq(schema.booking.uid, uid), with: { eventType: true } });
  if (!b || !safeEqual(b.manageTokenHash, await sha256(token))) return null;
  return b;
}

export async function cancelBooking(db: DB, b: Booking, by: "owner" | "booker", reason: string | undefined) {
  if (b.status === "cancelled" || b.status === "declined")
    throw new TRPCError({ code: "BAD_REQUEST", message: "Already cancelled" });
  const owner = await findOwner(db);
  if (!owner) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
  await db
    .update(schema.booking)
    .set({
      status: by === "owner" && b.status === "pending" ? "declined" : "cancelled",
      cancelReason: reason ?? null,
      cancelledBy: by,
    })
    .where(eq(schema.booking.id, b.id));
  if (b.googleEventId && b.calendarId) {
    const cal = await db.query.calendar.findFirst({ where: eq(schema.calendar.id, b.calendarId) });
    if (cal) {
      try {
        await deleteEvent(await accessToken(cal.accountId, owner.user.id), cal.externalId, b.googleEventId);
      } catch (e) {
        console.error("[booking] google delete failed", e);
      }
    }
  }
  const et = b.eventTypeId
    ? ((await db.query.eventType.findFirst({ where: eq(schema.eventType.id, b.eventTypeId) })) ?? null)
    : null;
  after(bumpBusyVersion(owner.user.id));
  after(notifyCancelled(owner, b, et, by, reason));
}

/**
 * Move a booking. The guest moves it with their manage token, to a time the link allows. The owner moves it
 * from the dashboard to any future time that doesn't overlap another booking, which issues the guest a fresh
 * manage link (only hashes are stored, so the old one can't be resent).
 */
export async function rescheduleBooking(
  db: DB,
  b: Booking,
  newStart: number,
  by: { kind: "booker"; token: string } | { kind: "owner" },
) {
  if (b.status !== "confirmed" && b.status !== "pending")
    throw new TRPCError({ code: "BAD_REQUEST", message: "This booking can't be moved" });
  if (b.startAt < Date.now()) throw new TRPCError({ code: "BAD_REQUEST", message: "This meeting already started" });
  const owner = await findOwner(db);
  const et = b.eventTypeId
    ? await db.query.eventType.findFirst({ where: eq(schema.eventType.id, b.eventTypeId) })
    : null;
  if (!owner || !et)
    throw new TRPCError({ code: "BAD_REQUEST", message: "The link for this booking no longer exists" });
  const duration = (b.endAt - b.startAt) / MIN;
  if (by.kind === "owner") {
    if (newStart % MIN || newStart <= Date.now())
      throw new TRPCError({ code: "BAD_REQUEST", message: "Pick a time in the future" });
  } else {
    const ok = await slotsFor(db, {
      owner,
      et,
      duration,
      from: newStart,
      to: newStart + 1,
      fresh: true,
      reschedule: b,
    });
    if (!ok.includes(newStart)) throw new TRPCError({ code: "CONFLICT", message: "That time isn't available" });
  }

  const end = newStart + duration * MIN;
  const blockStart = newStart - et.bufferBefore * MIN;
  const blockEnd = end + et.bufferAfter * MIN;
  const token = by.kind === "booker" ? by.token : randomToken();
  const tokenHash = by.kind === "booker" ? b.manageTokenHash : await sha256(token);
  const manage = manageUrl(b.uid, token);
  const res = await db.run(sql`
    UPDATE booking SET start_at = ${newStart}, end_at = ${end}, block_start = ${blockStart}, block_end = ${blockEnd},
      reschedule_count = reschedule_count + 1, reminder24_sent_at = NULL, reminder1_sent_at = NULL,
      manage_token_hash = ${tokenHash}, updated_at = ${Date.now()}
    WHERE id = ${b.id} AND NOT EXISTS (
      SELECT 1 FROM booking WHERE user_id = ${b.userId} AND id != ${b.id} AND status IN ('pending','confirmed')
        AND block_start < ${blockEnd} AND block_end > ${blockStart}
    )`);
  if (!res.meta.changes)
    throw new TRPCError({
      code: "CONFLICT",
      message: by.kind === "owner" ? "That overlaps another booking" : "That time was just taken",
    });

  if (b.googleEventId && b.calendarId) {
    const cal = await db.query.calendar.findFirst({ where: eq(schema.calendar.id, b.calendarId) });
    if (cal) {
      try {
        await patchEventTimes(
          await accessToken(cal.accountId, owner.user.id),
          cal.externalId,
          b.googleEventId,
          newStart,
          end,
          owner.profile.timezone,
          // A new manage link means the invite's "Need to change it?" line must change too.
          by.kind === "owner" ? eventDescription(b, et, manage) : undefined,
        );
      } catch (e) {
        // Roll back so Liber and Google agree.
        await db
          .update(schema.booking)
          .set({
            startAt: b.startAt,
            endAt: b.endAt,
            blockStart: b.blockStart,
            blockEnd: b.blockEnd,
            rescheduleCount: b.rescheduleCount,
            manageTokenHash: b.manageTokenHash,
          })
          .where(eq(schema.booking.id, b.id));
        console.error("[booking] google patch failed", e);
        throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Couldn't update the calendar. Nothing changed." });
      }
    }
  }
  const updated = {
    ...b,
    startAt: newStart,
    endAt: end,
    blockStart,
    blockEnd,
    rescheduleCount: b.rescheduleCount + 1,
    manageTokenHash: tokenHash,
  };
  after(bumpBusyVersion(owner.user.id));
  after(notifyRescheduled(owner, updated, et, b.startAt, manage, by.kind));
  return updated;
}

/** Owner approves a pending request. */
export async function confirmBooking(db: DB, b: Booking) {
  if (b.status !== "pending") throw new TRPCError({ code: "BAD_REQUEST", message: "Not pending" });
  const owner = await findOwner(db);
  if (!owner) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
  const et = b.eventTypeId
    ? ((await db.query.eventType.findFirst({ where: eq(schema.eventType.id, b.eventTypeId) })) ?? null)
    : null;
  // A fresh manage token, since we only store hashes.
  const token = randomToken();
  await db
    .update(schema.booking)
    .set({ manageTokenHash: await sha256(token) })
    .where(eq(schema.booking.id, b.id));
  const manage = manageUrl(b.uid, token);
  const g = await pushToGoogle(db, owner, b, et, manage);
  await db.update(schema.booking).set({ status: "confirmed" }).where(eq(schema.booking.id, b.id));
  const updated: Booking = {
    ...b,
    status: "confirmed",
    googleEventId: g?.eventId ?? null,
    location: g?.location ?? b.location,
  };
  after(notifyConfirmed(owner, updated, et, manage));
  return updated;
}

/* ───────────── notifications ───────────── */

function rowsFor(b: Booking, tz: string, h12: boolean) {
  const loc = b.location;
  const rows: [string, string, string?][] = [
    ["What", b.title],
    ["When", whenText(b.startAt, b.endAt, tz, h12)],
  ];
  if (loc) {
    const label = locationLabel(loc);
    const href = loc.kind === "google_meet" ? loc.url : loc.kind === "link" ? loc.url : undefined;
    rows.push(["Where", label, href]);
  }
  return rows;
}

async function notifyConfirmed(owner: Owner, b: Booking, et: EventType | null, manage: string) {
  const accent = owner.profile.accent;
  const h12 = owner.profile.timeFormat === "12h";
  const hasGoogle = !!b.googleEventId;
  const booker = layout({
    accent,
    preheader: `${b.title} with ${owner.profile.name} is booked`,
    heading: "You're booked",
    intro: hasGoogle
      ? `${owner.profile.name} has the meeting on their calendar, and a calendar invite is on its way to you.`
      : `${owner.profile.name} has the meeting on their calendar. The invite is attached.`,
    rows: [...rowsFor(b, b.bookerTz, true), ["With", owner.profile.name]],
    actions: [
      { label: "Reschedule or cancel", href: manage, primary: true },
      ...(hasGoogle
        ? []
        : [
            {
              label: "Add to Google Calendar",
              href: googleAddLink({
                title: `${b.title} with ${owner.profile.name}`,
                start: b.startAt,
                end: b.endAt,
                details: manage,
                location: locationLabel(b.location),
              }),
            },
          ]),
    ],
  });
  const ownerMail = layout({
    accent,
    preheader: `${b.bookerName} booked ${b.title}`,
    heading: `New booking: ${b.bookerName}`,
    intro: `${b.bookerName} (${b.bookerEmail}) booked ${b.title}.`,
    rows: [
      ...rowsFor(b, owner.profile.timezone, h12),
      ...(b.notes ? ([["Notes", b.notes]] as [string, string][]) : []),
      ...answerRows(b, et),
    ],
    actions: [{ label: "Open in Liber", href: `${env.APP_URL}/dashboard?b=${b.uid}`, primary: true }],
  });
  await Promise.all([
    sendEmail({
      to: b.bookerEmail,
      subject: `Booked: ${b.title} with ${owner.profile.name}`,
      replyTo: owner.user.email,
      ...booker,
      attachments: hasGoogle
        ? undefined
        : [
            {
              filename: "invite.ics",
              contentType: "text/calendar; method=REQUEST",
              content: icsEvent({
                uid: b.uid,
                title: `${b.title} with ${owner.profile.name}`,
                description: manage,
                start: b.startAt,
                end: b.endAt,
                location: locationLabel(b.location),
                organizer: { name: owner.profile.name, email: owner.user.email },
                attendee: { name: b.bookerName, email: b.bookerEmail },
                sequence: b.rescheduleCount,
              }),
            },
          ],
    }),
    sendEmail({
      to: owner.user.email,
      subject: `New: ${b.title} with ${b.bookerName}`,
      replyTo: b.bookerEmail,
      ...ownerMail,
    }),
  ]);
}

function answerRows(b: Booking, et: EventType | null): [string, string][] {
  if (!et) return [];
  return Object.entries(b.answers ?? {}).flatMap(([qid, v]) => {
    const q = et.questions.find((x) => x.id === qid);
    return q ? [[q.label, typeof v === "boolean" ? (v ? "Yes" : "No") : String(v)] as [string, string]] : [];
  });
}

async function notifyRequested(owner: Owner, b: Booking, et: EventType | null, manage: string) {
  const accent = owner.profile.accent;
  await Promise.all([
    sendEmail({
      to: b.bookerEmail,
      subject: `Requested: ${b.title} with ${owner.profile.name}`,
      replyTo: owner.user.email,
      ...layout({
        accent,
        preheader: "Your request was sent",
        heading: "Request sent",
        intro: `${owner.profile.name} will confirm soon. You'll get an email either way.`,
        rows: rowsFor(b, b.bookerTz, true),
        actions: [{ label: "Change or withdraw", href: manage }],
      }),
    }),
    sendEmail({
      to: owner.user.email,
      subject: `Request: ${b.title} from ${b.bookerName}`,
      replyTo: b.bookerEmail,
      ...layout({
        accent,
        preheader: `${b.bookerName} wants to meet`,
        heading: `${b.bookerName} wants to meet`,
        intro: `${b.bookerEmail} requested ${b.title}. It's held on your calendar until you decide.`,
        rows: [...rowsFor(b, owner.profile.timezone, owner.profile.timeFormat === "12h"), ...answerRows(b, et)],
        actions: [{ label: "Review request", href: `${env.APP_URL}/dashboard?b=${b.uid}`, primary: true }],
      }),
    }),
  ]);
}

/** Where a guest can book again: the same link if it still takes bookings, else the profile page. */
function rebookUrl(et: EventType | null) {
  return et?.enabled && et.visibility !== "single_use" ? `${env.APP_URL}/${et.slug}` : env.APP_URL;
}

async function notifyCancelled(
  owner: Owner,
  b: Booking,
  et: EventType | null,
  by: "owner" | "booker",
  reason?: string,
) {
  const accent = owner.profile.accent;
  const declined = by === "owner" && b.status === "pending";
  const reasonRows: [string, string][] = reason ? [["Reason", reason]] : [];
  const rebook = rebookUrl(et);
  await Promise.all([
    sendEmail({
      to: b.bookerEmail,
      subject: `${declined ? "Declined" : "Cancelled"}: ${b.title} with ${owner.profile.name}`,
      replyTo: owner.user.email,
      ...layout({
        accent,
        preheader: declined ? "Your request was declined" : "Your meeting was cancelled",
        heading: declined ? "Request declined" : "Meeting cancelled",
        intro:
          by === "booker"
            ? "You cancelled this meeting. Nothing else to do."
            : `${owner.profile.name} ${declined ? "can't make this one" : "cancelled this meeting"}.`,
        rows: [...rowsFor(b, b.bookerTz, true), ...reasonRows],
        actions: [{ label: "Pick another time", href: rebook }],
      }),
    }),
    sendEmail({
      to: owner.user.email,
      subject: `Cancelled: ${b.title} with ${b.bookerName}`,
      ...layout({
        accent,
        preheader: `${b.bookerName}'s meeting is off`,
        heading: by === "booker" ? `${b.bookerName} cancelled` : "You cancelled",
        intro: `${b.title} with ${b.bookerName} is off your calendar.`,
        rows: [...rowsFor(b, owner.profile.timezone, owner.profile.timeFormat === "12h"), ...reasonRows],
      }),
    }),
  ]);
}

async function notifyRescheduled(
  owner: Owner,
  b: Booking,
  et: EventType,
  oldStart: number,
  manage: string,
  by: "owner" | "booker",
) {
  const accent = owner.profile.accent;
  const oldRow = (tz: string, h12: boolean): [string, string] => [
    "Was",
    whenText(oldStart, oldStart + (b.endAt - b.startAt), tz, h12),
  ];
  await Promise.all([
    sendEmail({
      to: b.bookerEmail,
      subject: `Moved: ${b.title} with ${owner.profile.name}`,
      replyTo: owner.user.email,
      ...layout({
        accent,
        preheader: by === "owner" ? `${owner.profile.name} moved your meeting` : "New time confirmed",
        heading: by === "owner" ? `${owner.profile.name} moved your meeting` : "New time confirmed",
        intro:
          (b.googleEventId ? "Your calendar invite has been updated." : "Here are the new details.") +
          (by === "owner" ? " If the new time doesn't work, pick another or cancel below." : ""),
        rows: [...rowsFor(b, b.bookerTz, true), oldRow(b.bookerTz, true)],
        actions: [{ label: "Reschedule or cancel", href: manage }],
      }),
    }),
    sendEmail({
      to: owner.user.email,
      subject: `Moved: ${et.title} with ${b.bookerName}`,
      ...layout({
        accent,
        preheader: by === "owner" ? `You moved ${b.bookerName}'s meeting` : `${b.bookerName} picked a new time`,
        heading: by === "owner" ? `You moved ${b.bookerName}'s meeting` : `${b.bookerName} picked a new time`,
        intro: by === "owner" ? `${et.title} has moved. ${b.bookerName} has been told.` : `${et.title} has moved.`,
        rows: [
          ...rowsFor(b, owner.profile.timezone, owner.profile.timeFormat === "12h"),
          oldRow(owner.profile.timezone, owner.profile.timeFormat === "12h"),
        ],
      }),
    }),
  ]);
}

/** Cron: reminder emails 24h and 1h before. */
export async function sendReminders(db: DB) {
  const owner = await findOwner(db);
  if (!owner) return { sent: 0 };
  const now = Date.now();
  const rows = await db.query.booking.findMany({
    where: and(
      eq(schema.booking.status, "confirmed"),
      sql`${schema.booking.startAt} > ${now} AND ${schema.booking.startAt} < ${now + 25 * HOUR}`,
    ),
  });
  let sent = 0;
  for (const b of rows) {
    const until = b.startAt - now;
    const kind =
      until <= HOUR + 10 * MIN && !b.reminder1SentAt
        ? "1h"
        : until <= 24 * HOUR && !b.reminder24SentAt && until > 2 * HOUR
          ? "24h"
          : null;
    if (!kind) continue;
    await db
      .update(schema.booking)
      .set(
        kind === "1h"
          ? { reminder1SentAt: now, reminder24SentAt: b.reminder24SentAt ?? now }
          : { reminder24SentAt: now },
      )
      .where(eq(schema.booking.id, b.id));
    const when = kind === "1h" ? "in an hour" : "tomorrow";
    await sendEmail({
      to: b.bookerEmail,
      subject: `Reminder: ${b.title} with ${owner.profile.name} ${when}`,
      replyTo: owner.user.email,
      ...layout({
        accent: owner.profile.accent,
        preheader: `Starts ${when}`,
        heading: `See you ${when}`,
        intro: `A quick reminder about your meeting with ${owner.profile.name}.`,
        rows: rowsFor(b, b.bookerTz, true),
        footer: "Need to change it? Use the link in your confirmation email.",
      }),
    });
    sent++;
  }
  return { sent };
}
