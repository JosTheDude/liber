import { TRPCError } from "@trpc/server";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { DAY, isValidTimeZone } from "~/lib/time";
import { createTRPCRouter, publicProcedure } from "~/server/api/trpc";
import {
  bookingByToken,
  cancelBooking,
  createBooking,
  loadEventType,
  locationLabel,
  rescheduleBooking,
  slotsFor,
} from "~/server/bookings";
import { CalendarUnavailable } from "~/server/busy";
import { schema } from "~/server/db";
import { findOwner } from "~/server/owner";

const tz = z.string().refine(isValidTimeZone, "Unknown time zone");

/** What a booker may see about an event type. */
function publicEventType(et: typeof schema.eventType.$inferSelect) {
  return {
    id: et.id,
    slug: et.slug,
    title: et.title,
    description: et.description,
    durations: et.durations,
    defaultDuration: et.defaultDuration,
    locations: et.locations.map((l) => ({
      kind: l.kind,
      label: l.kind === "link" ? (l.label ?? "Video call") : locationLabel(l),
      workspace: l.kind === "slack_huddle" ? l.workspace : undefined,
      // Short name + optional detail, for the "Where" picker.
      title:
        l.kind === "link"
          ? (l.label ?? "Video call")
          : { google_meet: "Google Meet", phone: "Phone call", in_person: "In person", slack_huddle: "Slack Huddle" }[
              l.kind
            ],
      detail: l.kind === "slack_huddle" ? l.workspace || undefined : l.kind === "in_person" ? l.address : undefined,
    })),
    questions: et.questions,
    color: et.color,
    requiresConfirmation: et.requiresConfirmation,
    askNotes: et.askNotes,
    visibility: et.visibility,
  };
}

export const publicRouter = createTRPCRouter({
  profile: publicProcedure.query(async ({ ctx }) => {
    const owner = await findOwner(ctx.db);
    if (!owner) return null;
    const types = await ctx.db.query.eventType.findMany({
      where: and(
        eq(schema.eventType.userId, owner.user.id),
        eq(schema.eventType.enabled, true),
        eq(schema.eventType.visibility, "public"),
      ),
      orderBy: [asc(schema.eventType.position), asc(schema.eventType.createdAt)],
    });
    return {
      name: owner.profile.name,
      bio: owner.profile.bio,
      avatarUrl: owner.profile.avatarUrl,
      accent: owner.profile.accent,
      timeFormat: owner.profile.timeFormat,
      timezone: owner.profile.timezone,
      socials: owner.profile.socials,
      eventTypes: types.map(publicEventType),
    };
  }),

  eventType: publicProcedure
    .input(z.object({ slug: z.string(), token: z.string().optional() }))
    .query(async ({ ctx, input }) => {
      const found = await loadEventType(ctx.db, input.slug);
      if (!found) return null;
      const { owner, et } = found;
      let inviteValid: boolean | null = null;
      if (et.visibility === "single_use") {
        const link = input.token
          ? await ctx.db.query.singleUseLink.findFirst({
              where: and(eq(schema.singleUseLink.token, input.token), eq(schema.singleUseLink.eventTypeId, et.id)),
            })
          : undefined;
        inviteValid = !!link && !link.usedAt;
      }
      return {
        owner: {
          name: owner.profile.name,
          avatarUrl: owner.profile.avatarUrl,
          accent: owner.profile.accent,
          timeFormat: owner.profile.timeFormat,
          timezone: owner.profile.timezone,
          socials: owner.profile.socials,
          weekStart: owner.profile.weekStart,
        },
        eventType: publicEventType(et),
        inviteValid,
      };
    }),

  slots: publicProcedure
    .input(
      z.object({
        slug: z.string(),
        duration: z.number().int().positive(),
        from: z.number(),
        to: z.number(),
        reschedule: z.object({ uid: z.string(), token: z.string() }).optional(),
      }),
    )
    .query(async ({ ctx, input }) => {
      if (input.to - input.from > 45 * DAY || input.to <= input.from)
        throw new TRPCError({ code: "BAD_REQUEST", message: "Bad range" });
      const found = await loadEventType(ctx.db, input.slug);
      if (!found) throw new TRPCError({ code: "NOT_FOUND" });
      if (!found.et.durations.includes(input.duration)) throw new TRPCError({ code: "BAD_REQUEST" });
      const reschedule = input.reschedule
        ? ((await bookingByToken(ctx.db, input.reschedule.uid, input.reschedule.token)) ?? undefined)
        : undefined;
      try {
        const slots = await slotsFor(ctx.db, {
          ...found,
          duration: input.duration,
          from: input.from,
          to: input.to,
          reschedule,
        });
        return { slots, error: null as string | null };
      } catch (e) {
        if (e instanceof CalendarUnavailable) return { slots: [] as number[], error: e.message };
        throw e;
      }
    }),

  book: publicProcedure
    .input(
      z.object({
        slug: z.string(),
        duration: z.number().int().positive(),
        start: z.number(),
        name: z.string().trim().min(1, "Add your name").max(120),
        email: z.string().trim().email("Check your email address").max(200),
        timeZone: tz,
        notes: z.string().max(4000).optional(),
        answers: z.record(z.string(), z.union([z.string().max(2000), z.boolean()])).default({}),
        locationIndex: z.number().int().min(0).default(0),
        phone: z.string().max(40).optional(),
        slack: z.string().max(80).optional(),
        singleUseToken: z.string().optional(),
        turnstileToken: z.string().optional(),
      }),
    )
    .mutation(({ ctx, input }) => createBooking(ctx.db, ctx.kv, input, ctx.ip)),

  manage: publicProcedure.input(z.object({ uid: z.string(), token: z.string() })).query(async ({ ctx, input }) => {
    const b = await bookingByToken(ctx.db, input.uid, input.token);
    if (!b) return null;
    const owner = await findOwner(ctx.db);
    return {
      uid: b.uid,
      title: b.title,
      status: b.status,
      startAt: b.startAt,
      endAt: b.endAt,
      bookerName: b.bookerName,
      bookerEmail: b.bookerEmail,
      bookerTz: b.bookerTz,
      location: b.location,
      locationLabel: locationLabel(b.location),
      slug: b.eventType?.slug ?? null,
      cancelReason: b.cancelReason,
      cancelledBy: b.cancelledBy,
      owner: owner
        ? { name: owner.profile.name, avatarUrl: owner.profile.avatarUrl, accent: owner.profile.accent }
        : null,
    };
  }),

  cancel: publicProcedure
    .input(z.object({ uid: z.string(), token: z.string(), reason: z.string().max(1000).optional() }))
    .mutation(async ({ ctx, input }) => {
      const b = await bookingByToken(ctx.db, input.uid, input.token);
      if (!b) throw new TRPCError({ code: "NOT_FOUND" });
      await cancelBooking(ctx.db, b, "booker", input.reason);
      return { ok: true };
    }),

  reschedule: publicProcedure
    .input(z.object({ uid: z.string(), token: z.string(), start: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const b = await bookingByToken(ctx.db, input.uid, input.token);
      if (!b) throw new TRPCError({ code: "NOT_FOUND" });
      const u = await rescheduleBooking(ctx.db, b, input.start, { kind: "booker", token: input.token });
      return { uid: u.uid, start: u.startAt, end: u.endAt };
    }),
});
