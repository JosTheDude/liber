import { TRPCError } from "@trpc/server";
import { and, asc, desc, eq, gte, inArray, lt, ne, or } from "drizzle-orm";
import { z } from "zod";
import { addDays, DAY, isValidTimeZone, localDate, MIN } from "~/lib/time";
import { createTRPCRouter, ownerProcedure } from "~/server/api/trpc";
import { cancelBooking, confirmBooking, rescheduleBooking, slotsFor } from "~/server/bookings";
import { bumpBusyVersion, CalendarUnavailable } from "~/server/busy";
import { syncCalendars } from "~/server/calendar/google";
import { randomToken } from "~/server/crypto";
import { schema } from "~/server/db";
import { holidayCountries, holidaysBetween } from "~/server/holidays";
import { findOwner } from "~/server/owner";

const tz = z.string().refine(isValidTimeZone, "Unknown time zone");
const slug = z
  .string()
  .trim()
  .toLowerCase()
  .min(1)
  .max(60)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use lowercase letters, numbers and dashes");
const RESERVED = new Set(["dashboard", "login", "api", "booking", "_next", "favicon.ico", "settings"]);

const location = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("google_meet") }),
  z.object({ kind: z.literal("link"), url: z.string().url(), label: z.string().max(60).optional() }),
  z.object({ kind: z.literal("phone") }),
  z.object({ kind: z.literal("in_person"), address: z.string().min(1).max(300) }),
  z.object({ kind: z.literal("slack_huddle"), workspace: z.string().trim().max(60).optional() }),
]);

const question = z.object({
  id: z.string().min(1).max(40),
  label: z.string().trim().min(1).max(200),
  type: z.enum(["text", "textarea", "select", "checkbox", "phone"]),
  required: z.boolean(),
  options: z.array(z.string().max(100)).max(30).optional(),
  placeholder: z.string().max(120).optional(),
});

const eventTypeInput = z
  .object({
    slug,
    title: z.string().trim().min(1).max(120),
    description: z.string().max(4000).default(""),
    durations: z.array(z.number().int().min(5).max(720)).min(1).max(8),
    defaultDuration: z.number().int(),
    locations: z.array(location).max(5),
    scheduleId: z.string().nullable(),
    bufferBefore: z.number().int().min(0).max(240),
    bufferAfter: z.number().int().min(0).max(240),
    minNoticeMin: z
      .number()
      .int()
      .min(0)
      .max(60 * 24 * 60),
    windowDays: z.number().int().min(1).max(365),
    slotIntervalMin: z.number().int().min(5).max(720).nullable(),
    dailyCap: z.number().int().min(1).max(100).nullable(),
    visibility: z.enum(["public", "unlisted", "single_use"]),
    requiresConfirmation: z.boolean(),
    askNotes: z.boolean().default(true),
    eventTitle: z
      .string()
      .trim()
      .max(120)
      .nullish()
      .transform((v) => v || null),
    questions: z.array(question).max(20),
    color: z.string().regex(/^#[0-9a-f]{6}$/i),
    enabled: z.boolean(),
    destinationCalendarId: z.string().nullable().default(null),
  })
  .refine((v) => v.durations.includes(v.defaultDuration), {
    message: "Default length must be one of the lengths",
    path: ["defaultDuration"],
  })
  .refine((v) => !RESERVED.has(v.slug), { message: "That URL is reserved", path: ["slug"] });

/** A profile link: https URL or email. Bare "github.com/x" gets https://, bare emails get mailto:. */
const social = z
  .string()
  .trim()
  .min(1)
  .max(300)
  .transform((v) =>
    /^[a-z][a-z0-9+.-]*:/i.test(v) ? v : v.includes("@") && !v.includes("/") ? `mailto:${v}` : `https://${v}`,
  )
  .pipe(
    z
      .string()
      .url("Not a valid link")
      .refine((v) => /^(https?:|mailto:)/i.test(v), "Use a web link or an email address"),
  );

const range = z
  .object({ startMin: z.number().int().min(0).max(1440), endMin: z.number().int().min(0).max(1440) })
  .refine((r) => r.endMin > r.startMin, "End must be after start");

export const ownerRouter = createTRPCRouter({
  me: ownerProcedure.query(async ({ ctx }) => {
    const owner = await findOwner(ctx.db);
    if (!owner) throw new TRPCError({ code: "NOT_FOUND" });
    return { email: owner.user.email, ...owner.profile };
  }),

  updateProfile: ownerProcedure
    .input(
      z.object({
        name: z.string().trim().min(1).max(80),
        bio: z.string().max(500),
        timezone: tz,
        accent: z.string().regex(/^#[0-9a-f]{6}$/i),
        timeFormat: z.enum(["12h", "24h"]),
        avatarUrl: z.string().url().nullable(),
        socials: z.array(social).max(12).default([]),
        weekStart: z.enum(["monday", "sunday"]).default("monday"),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      await ctx.db.update(schema.profile).set(input).where(eq(schema.profile.userId, ctx.userId));
      return { ok: true };
    }),

  /* ── event types ── */

  eventTypes: ownerProcedure.query(async ({ ctx }) => {
    const rows = await ctx.db.query.eventType.findMany({
      where: eq(schema.eventType.userId, ctx.userId),
      orderBy: [asc(schema.eventType.position), asc(schema.eventType.createdAt)],
    });
    return rows;
  }),

  eventType: ownerProcedure.input(z.object({ id: z.string() })).query(async ({ ctx, input }) => {
    const et = await ctx.db.query.eventType.findFirst({
      where: and(eq(schema.eventType.id, input.id), eq(schema.eventType.userId, ctx.userId)),
    });
    if (!et) throw new TRPCError({ code: "NOT_FOUND" });
    const links = await ctx.db.query.singleUseLink.findMany({
      where: eq(schema.singleUseLink.eventTypeId, et.id),
      orderBy: [desc(schema.singleUseLink.createdAt)],
    });
    return { ...et, singleUseLinks: links };
  }),

  saveEventType: ownerProcedure
    .input(z.object({ id: z.string().nullable(), data: eventTypeInput }))
    .mutation(async ({ ctx, input }) => {
      const clash = await ctx.db.query.eventType.findFirst({
        where: and(
          eq(schema.eventType.userId, ctx.userId),
          eq(schema.eventType.slug, input.data.slug),
          input.id ? ne(schema.eventType.id, input.id) : undefined,
        ),
      });
      if (clash) throw new TRPCError({ code: "CONFLICT", message: "Another link already uses that URL" });
      if (input.data.destinationCalendarId) {
        const cal = await ctx.db.query.calendar.findFirst({
          where: and(eq(schema.calendar.id, input.data.destinationCalendarId), eq(schema.calendar.userId, ctx.userId)),
        });
        if (!cal?.canWrite)
          throw new TRPCError({ code: "BAD_REQUEST", message: "Bookings can't be added to that calendar" });
      }
      if (input.id) {
        await ctx.db
          .update(schema.eventType)
          .set(input.data)
          .where(and(eq(schema.eventType.id, input.id), eq(schema.eventType.userId, ctx.userId)));
        return { id: input.id };
      }
      const count = (
        await ctx.db.query.eventType.findMany({ where: eq(schema.eventType.userId, ctx.userId), columns: { id: true } })
      ).length;
      const [row] = await ctx.db
        .insert(schema.eventType)
        .values({ ...input.data, userId: ctx.userId, position: count })
        .returning({ id: schema.eventType.id });
      return { id: row!.id };
    }),

  toggleEventType: ownerProcedure
    .input(z.object({ id: z.string(), enabled: z.boolean() }))
    .mutation(async ({ ctx, input }) => {
      await ctx.db
        .update(schema.eventType)
        .set({ enabled: input.enabled })
        .where(and(eq(schema.eventType.id, input.id), eq(schema.eventType.userId, ctx.userId)));
    }),

  duplicateEventType: ownerProcedure.input(z.object({ id: z.string() })).mutation(async ({ ctx, input }) => {
    const et = await ctx.db.query.eventType.findFirst({
      where: and(eq(schema.eventType.id, input.id), eq(schema.eventType.userId, ctx.userId)),
    });
    if (!et) throw new TRPCError({ code: "NOT_FOUND" });
    const { id: _id, createdAt: _c, updatedAt: _u, ...rest } = et;
    let n = 2;
    let s = `${et.slug}-${n}`;
    while (
      await ctx.db.query.eventType.findFirst({
        where: and(eq(schema.eventType.userId, ctx.userId), eq(schema.eventType.slug, s)),
      })
    )
      s = `${et.slug}-${++n}`;
    const [row] = await ctx.db
      .insert(schema.eventType)
      .values({ ...rest, slug: s, title: `${et.title} (copy)`, enabled: false, position: et.position + 1 })
      .returning({ id: schema.eventType.id });
    return { id: row!.id };
  }),

  deleteEventType: ownerProcedure.input(z.object({ id: z.string() })).mutation(async ({ ctx, input }) => {
    await ctx.db
      .delete(schema.eventType)
      .where(and(eq(schema.eventType.id, input.id), eq(schema.eventType.userId, ctx.userId)));
  }),

  reorderEventTypes: ownerProcedure.input(z.object({ ids: z.array(z.string()) })).mutation(async ({ ctx, input }) => {
    await Promise.all(
      input.ids.map((id, position) =>
        ctx.db
          .update(schema.eventType)
          .set({ position })
          .where(and(eq(schema.eventType.id, id), eq(schema.eventType.userId, ctx.userId))),
      ),
    );
  }),

  createSingleUseLink: ownerProcedure
    .input(z.object({ eventTypeId: z.string(), note: z.string().max(120).optional() }))
    .mutation(async ({ ctx, input }) => {
      const et = await ctx.db.query.eventType.findFirst({
        where: and(eq(schema.eventType.id, input.eventTypeId), eq(schema.eventType.userId, ctx.userId)),
      });
      if (!et) throw new TRPCError({ code: "NOT_FOUND" });
      const token = randomToken(9);
      await ctx.db.insert(schema.singleUseLink).values({ eventTypeId: et.id, token, note: input.note ?? null });
      return { token, slug: et.slug };
    }),

  revokeSingleUseLink: ownerProcedure.input(z.object({ id: z.string() })).mutation(async ({ ctx, input }) => {
    const link = await ctx.db.query.singleUseLink.findFirst({ where: eq(schema.singleUseLink.id, input.id) });
    if (!link) return;
    const et = await ctx.db.query.eventType.findFirst({
      where: and(eq(schema.eventType.id, link.eventTypeId), eq(schema.eventType.userId, ctx.userId)),
    });
    if (et) await ctx.db.delete(schema.singleUseLink).where(eq(schema.singleUseLink.id, link.id));
  }),

  /* ── availability ── */

  schedules: ownerProcedure.query(async ({ ctx }) =>
    ctx.db.query.schedule.findMany({
      where: eq(schema.schedule.userId, ctx.userId),
      with: { rules: true, overrides: true },
      orderBy: [asc(schema.schedule.createdAt)],
    }),
  ),

  saveSchedule: ownerProcedure
    .input(
      z.object({
        id: z.string().nullable(),
        name: z.string().trim().min(1).max(60),
        timezone: tz,
        isDefault: z.boolean(),
        holidayCountry: z
          .string()
          .regex(/^[A-Z]{2}$/)
          .nullable()
          .default(null),
        rules: z.array(z.object({ weekday: z.number().int().min(0).max(6) }).and(range)).max(100),
        overrides: z
          .array(
            z.object({
              date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
              startMin: z.number().int().min(0).max(1440).nullable(),
              endMin: z.number().int().min(0).max(1440).nullable(),
            }),
          )
          .max(400),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      let id = input.id;
      if (id) {
        const s = await ctx.db.query.schedule.findFirst({
          where: and(eq(schema.schedule.id, id), eq(schema.schedule.userId, ctx.userId)),
        });
        if (!s) throw new TRPCError({ code: "NOT_FOUND" });
        await ctx.db
          .update(schema.schedule)
          .set({ name: input.name, timezone: input.timezone, holidayCountry: input.holidayCountry })
          .where(eq(schema.schedule.id, id));
      } else {
        const [row] = await ctx.db
          .insert(schema.schedule)
          .values({
            userId: ctx.userId,
            name: input.name,
            timezone: input.timezone,
            holidayCountry: input.holidayCountry,
          })
          .returning({ id: schema.schedule.id });
        id = row!.id;
      }
      if (input.isDefault) {
        await ctx.db.update(schema.schedule).set({ isDefault: false }).where(eq(schema.schedule.userId, ctx.userId));
        await ctx.db.update(schema.schedule).set({ isDefault: true }).where(eq(schema.schedule.id, id));
      }
      const sid = id;
      await ctx.db.batch([
        ctx.db.delete(schema.scheduleRule).where(eq(schema.scheduleRule.scheduleId, sid)),
        ctx.db.delete(schema.scheduleOverride).where(eq(schema.scheduleOverride.scheduleId, sid)),
        ...(input.rules.length
          ? [ctx.db.insert(schema.scheduleRule).values(input.rules.map((r) => ({ ...r, scheduleId: sid })))]
          : []),
        ...(input.overrides.length
          ? [ctx.db.insert(schema.scheduleOverride).values(input.overrides.map((o) => ({ ...o, scheduleId: sid })))]
          : []),
      ]);
      await bumpBusyVersion(ctx.userId);
      return { id: sid };
    }),

  holidayCountries: ownerProcedure.query(() => holidayCountries()),

  /** Upcoming holidays for a country, to preview what gets blocked. */
  holidays: ownerProcedure
    .input(z.object({ country: z.string().regex(/^[A-Z]{2}$/), timezone: tz }))
    .query(async ({ input }) => {
      const today = localDate(Date.now(), input.timezone);
      return holidaysBetween(input.country, today, addDays(today, 365));
    }),

  deleteSchedule: ownerProcedure.input(z.object({ id: z.string() })).mutation(async ({ ctx, input }) => {
    const all = await ctx.db.query.schedule.findMany({ where: eq(schema.schedule.userId, ctx.userId) });
    if (all.length <= 1) throw new TRPCError({ code: "BAD_REQUEST", message: "Keep at least one schedule" });
    const s = all.find((x) => x.id === input.id);
    if (!s) throw new TRPCError({ code: "NOT_FOUND" });
    await ctx.db.delete(schema.schedule).where(eq(schema.schedule.id, s.id));
    if (s.isDefault) {
      const next = all.find((x) => x.id !== s.id)!;
      await ctx.db.update(schema.schedule).set({ isDefault: true }).where(eq(schema.schedule.id, next.id));
    }
  }),

  /* ── calendars ── */

  calendars: ownerProcedure.query(async ({ ctx }) => {
    const accounts = await ctx.db.query.account.findMany({
      where: and(eq(schema.account.userId, ctx.userId), eq(schema.account.providerId, "google")),
      columns: { id: true, accountId: true, scope: true, createdAt: true },
    });
    const meta = accounts.length
      ? await ctx.db.query.googleAccount.findMany({
          where: inArray(
            schema.googleAccount.accountId,
            accounts.map((a) => a.id),
          ),
        })
      : [];
    const cals = await ctx.db.query.calendar.findMany({
      where: eq(schema.calendar.userId, ctx.userId),
      orderBy: [desc(schema.calendar.isPrimary), asc(schema.calendar.name)],
    });
    const feeds = await ctx.db.query.icsFeed.findMany({ where: eq(schema.icsFeed.userId, ctx.userId) });
    return {
      accounts: accounts.map((a) => {
        const m = meta.find((x) => x.accountId === a.id);
        return {
          id: a.id,
          email: m?.email ?? null,
          lastSyncedAt: m?.lastSyncedAt ?? null,
          lastError: m?.lastError ?? null,
          hasCalendarScope: (a.scope ?? "").includes("calendar"),
          calendars: cals.filter((c) => c.accountId === a.id),
        };
      }),
      feeds,
    };
  }),

  syncCalendars: ownerProcedure
    .input(z.object({ accountId: z.string().optional() }))
    .mutation(async ({ ctx, input }) => {
      const accounts = await ctx.db.query.account.findMany({
        where: and(eq(schema.account.userId, ctx.userId), eq(schema.account.providerId, "google")),
        columns: { id: true },
      });
      const errors: string[] = [];
      for (const a of accounts.filter((x) => !input.accountId || x.id === input.accountId)) {
        try {
          await syncCalendars(ctx.db, ctx.userId, a.id);
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          errors.push(msg);
          await ctx.db
            .insert(schema.googleAccount)
            .values({ accountId: a.id, email: "unknown", lastError: msg.slice(0, 500) })
            .onConflictDoUpdate({ target: schema.googleAccount.accountId, set: { lastError: msg.slice(0, 500) } });
        }
      }
      await bumpBusyVersion(ctx.userId);
      return { errors };
    }),

  setCalendar: ownerProcedure
    .input(z.object({ id: z.string(), isConflict: z.boolean().optional(), isDestination: z.boolean().optional() }))
    .mutation(async ({ ctx, input }) => {
      const cal = await ctx.db.query.calendar.findFirst({
        where: and(eq(schema.calendar.id, input.id), eq(schema.calendar.userId, ctx.userId)),
      });
      if (!cal) throw new TRPCError({ code: "NOT_FOUND" });
      if (input.isDestination) {
        if (!cal.canWrite)
          throw new TRPCError({ code: "BAD_REQUEST", message: "You can't add events to that calendar" });
        await ctx.db
          .update(schema.calendar)
          .set({ isDestination: false })
          .where(eq(schema.calendar.userId, ctx.userId));
      }
      await ctx.db
        .update(schema.calendar)
        .set({
          ...(input.isConflict !== undefined ? { isConflict: input.isConflict } : {}),
          ...(input.isDestination !== undefined ? { isDestination: input.isDestination } : {}),
        })
        .where(eq(schema.calendar.id, cal.id));
      await bumpBusyVersion(ctx.userId);
    }),

  unlinkAccount: ownerProcedure.input(z.object({ id: z.string() })).mutation(async ({ ctx, input }) => {
    const accounts = await ctx.db.query.account.findMany({ where: eq(schema.account.userId, ctx.userId) });
    if (accounts.length <= 1)
      throw new TRPCError({ code: "BAD_REQUEST", message: "You can't remove the account you sign in with" });
    const target = accounts.find((a) => a.id === input.id);
    if (!target) throw new TRPCError({ code: "NOT_FOUND" });
    const owner = await findOwner(ctx.db);
    const meta = await ctx.db.query.googleAccount.findFirst({ where: eq(schema.googleAccount.accountId, target.id) });
    if (owner && meta?.email?.toLowerCase() === owner.user.email.toLowerCase())
      throw new TRPCError({ code: "BAD_REQUEST", message: "You can't remove the account you sign in with" });
    await ctx.db.delete(schema.account).where(eq(schema.account.id, target.id));
    await bumpBusyVersion(ctx.userId);
  }),

  addFeed: ownerProcedure
    .input(
      z.object({
        name: z.string().trim().min(1).max(60),
        url: z
          .string()
          .trim()
          .regex(/^(https?|webcal):\/\//, "Use an https:// or webcal:// URL"),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      await ctx.db.insert(schema.icsFeed).values({ userId: ctx.userId, ...input });
      await bumpBusyVersion(ctx.userId);
    }),

  removeFeed: ownerProcedure.input(z.object({ id: z.string() })).mutation(async ({ ctx, input }) => {
    await ctx.db
      .delete(schema.icsFeed)
      .where(and(eq(schema.icsFeed.id, input.id), eq(schema.icsFeed.userId, ctx.userId)));
    await bumpBusyVersion(ctx.userId);
  }),

  /* ── bookings ── */

  bookings: ownerProcedure
    .input(z.object({ view: z.enum(["upcoming", "pending", "past", "cancelled"]) }))
    .query(async ({ ctx, input }) => {
      const now = Date.now();
      const base = eq(schema.booking.userId, ctx.userId);
      const where =
        input.view === "upcoming"
          ? and(base, eq(schema.booking.status, "confirmed"), gte(schema.booking.endAt, now))
          : input.view === "pending"
            ? and(base, eq(schema.booking.status, "pending"), gte(schema.booking.endAt, now))
            : input.view === "past"
              ? and(base, eq(schema.booking.status, "confirmed"), lt(schema.booking.endAt, now))
              : and(base, or(eq(schema.booking.status, "cancelled"), eq(schema.booking.status, "declined")));
      const rows = await ctx.db.query.booking.findMany({
        where,
        orderBy:
          input.view === "upcoming" || input.view === "pending"
            ? [asc(schema.booking.startAt)]
            : [desc(schema.booking.startAt)],
        limit: 200,
        with: { eventType: { columns: { title: true, color: true, slug: true, questions: true } } },
      });
      return rows.map(({ manageTokenHash: _m, ...b }) => b);
    }),

  counts: ownerProcedure.query(async ({ ctx }) => {
    const now = Date.now();
    const rows = await ctx.db
      .select({ status: schema.booking.status, endAt: schema.booking.endAt })
      .from(schema.booking)
      .where(and(eq(schema.booking.userId, ctx.userId), gte(schema.booking.endAt, now)));
    return {
      upcoming: rows.filter((r) => r.status === "confirmed").length,
      pending: rows.filter((r) => r.status === "pending").length,
    };
  }),

  cancelBooking: ownerProcedure
    .input(z.object({ id: z.string(), reason: z.string().max(1000).optional() }))
    .mutation(async ({ ctx, input }) => {
      const b = await ctx.db.query.booking.findFirst({
        where: and(eq(schema.booking.id, input.id), eq(schema.booking.userId, ctx.userId)),
      });
      if (!b) throw new TRPCError({ code: "NOT_FOUND" });
      await cancelBooking(ctx.db, b, "owner", input.reason);
    }),

  confirmBooking: ownerProcedure.input(z.object({ id: z.string() })).mutation(async ({ ctx, input }) => {
    const b = await ctx.db.query.booking.findFirst({
      where: and(eq(schema.booking.id, input.id), eq(schema.booking.userId, ctx.userId)),
    });
    if (!b) throw new TRPCError({ code: "NOT_FOUND" });
    await confirmBooking(ctx.db, b);
  }),

  /** Free times a booking could move to, using its link's rules and ignoring the booking itself. */
  rescheduleSlots: ownerProcedure
    .input(z.object({ id: z.string(), from: z.number(), to: z.number() }))
    .query(async ({ ctx, input }) => {
      if (input.to - input.from > 45 * DAY || input.to <= input.from)
        throw new TRPCError({ code: "BAD_REQUEST", message: "Bad range" });
      const b = await ctx.db.query.booking.findFirst({
        where: and(eq(schema.booking.id, input.id), eq(schema.booking.userId, ctx.userId)),
        with: { eventType: true },
      });
      if (!b) throw new TRPCError({ code: "NOT_FOUND" });
      const owner = await findOwner(ctx.db);
      if (!owner || !b.eventType)
        return { slots: [] as number[], error: "The link for this booking no longer exists" as string | null };
      try {
        const slots = await slotsFor(ctx.db, {
          owner,
          et: b.eventType,
          duration: (b.endAt - b.startAt) / MIN,
          from: input.from,
          to: input.to,
          reschedule: b,
        });
        return { slots, error: null as string | null };
      } catch (e) {
        if (e instanceof CalendarUnavailable) return { slots: [] as number[], error: e.message };
        throw e;
      }
    }),

  rescheduleBooking: ownerProcedure
    .input(z.object({ id: z.string(), start: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const b = await ctx.db.query.booking.findFirst({
        where: and(eq(schema.booking.id, input.id), eq(schema.booking.userId, ctx.userId)),
      });
      if (!b) throw new TRPCError({ code: "NOT_FOUND" });
      const u = await rescheduleBooking(ctx.db, b, input.start, { kind: "owner" });
      return { start: u.startAt, end: u.endAt };
    }),
});
