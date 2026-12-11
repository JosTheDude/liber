import { relations, sql } from "drizzle-orm";
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());
const createdAt = () => integer("created_at", { mode: "timestamp_ms" }).notNull().default(sql`(unixepoch() * 1000)`);
const updatedAt = () =>
  integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .default(sql`(unixepoch() * 1000)`)
    .$onUpdate(() => new Date());

/* ───────────── Better Auth ───────────── */

export const user = sqliteTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: integer("email_verified", { mode: "boolean" }).notNull().default(false),
  image: text("image"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const session = sqliteTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    token: text("token").notNull().unique(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("session_user_idx").on(t.userId)],
);

export const account = sqliteTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: integer("access_token_expires_at", { mode: "timestamp_ms" }),
    refreshTokenExpiresAt: integer("refresh_token_expires_at", { mode: "timestamp_ms" }),
    scope: text("scope"),
    password: text("password"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("account_user_idx").on(t.userId)],
);

export const verification = sqliteTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/* ───────────── Liber ───────────── */

export const profile = sqliteTable("profile", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  bio: text("bio").notNull().default(""),
  avatarUrl: text("avatar_url"),
  timezone: text("timezone").notNull().default("UTC"),
  accent: text("accent").notNull().default("#5b5bd6"),
  timeFormat: text("time_format", { enum: ["12h", "24h"] })
    .notNull()
    .default("12h"),
  /** Links shown on the public page (website, GitHub, X, …). The icon is picked from the URL. */
  socials: text("socials", { mode: "json" }).$type<string[]>().notNull().default([]),
  /** First column of the booking calendar: Monday (weekend on the right) or Sunday (weekend on both sides). */
  weekStart: text("week_start", { enum: ["monday", "sunday"] })
    .notNull()
    .default("monday"),
  updatedAt: updatedAt(),
});

/** Extra info we keep per linked Google account (the token lives on `account`). */
export const googleAccount = sqliteTable("google_account", {
  accountId: text("account_id")
    .primaryKey()
    .references(() => account.id, { onDelete: "cascade" }),
  email: text("email").notNull(),
  lastSyncedAt: integer("last_synced_at", { mode: "timestamp_ms" }),
  lastError: text("last_error"),
});

export const calendar = sqliteTable(
  "calendar",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** Better Auth `account.id` that owns this Google calendar. */
    accountId: text("account_id")
      .notNull()
      .references(() => account.id, { onDelete: "cascade" }),
    externalId: text("external_id").notNull(),
    name: text("name").notNull(),
    color: text("color"),
    isPrimary: integer("is_primary", { mode: "boolean" }).notNull().default(false),
    canWrite: integer("can_write", { mode: "boolean" }).notNull().default(false),
    isConflict: integer("is_conflict", { mode: "boolean" }).notNull().default(false),
    isDestination: integer("is_destination", { mode: "boolean" }).notNull().default(false),
  },
  (t) => [uniqueIndex("calendar_account_ext_uq").on(t.accountId, t.externalId)],
);

export const icsFeed = sqliteTable("ics_feed", {
  id: id(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  url: text("url").notNull(),
  enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
  lastError: text("last_error"),
  createdAt: createdAt(),
});

export const schedule = sqliteTable("schedule", {
  id: id(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  timezone: text("timezone").notNull(),
  isDefault: integer("is_default", { mode: "boolean" }).notNull().default(false),
  /** ISO 3166 country code; its nationwide public holidays count as days off. Null = off. */
  holidayCountry: text("holiday_country"),
  createdAt: createdAt(),
});

/** Weekly recurring hours. Minutes from local midnight in the schedule's timezone. */
export const scheduleRule = sqliteTable(
  "schedule_rule",
  {
    id: id(),
    scheduleId: text("schedule_id")
      .notNull()
      .references(() => schedule.id, { onDelete: "cascade" }),
    weekday: integer("weekday").notNull(), // 0 = Sunday
    startMin: integer("start_min").notNull(),
    endMin: integer("end_min").notNull(),
  },
  (t) => [index("rule_schedule_idx").on(t.scheduleId)],
);

/** A date override replaces that day's weekly hours. Null start/end = unavailable all day. */
export const scheduleOverride = sqliteTable(
  "schedule_override",
  {
    id: id(),
    scheduleId: text("schedule_id")
      .notNull()
      .references(() => schedule.id, { onDelete: "cascade" }),
    date: text("date").notNull(), // YYYY-MM-DD
    startMin: integer("start_min"),
    endMin: integer("end_min"),
  },
  (t) => [index("override_schedule_idx").on(t.scheduleId, t.date)],
);

export type LocationOption =
  | { kind: "google_meet" }
  | { kind: "link"; url: string; label?: string }
  | { kind: "phone" } // booker gives their number
  | { kind: "in_person"; address: string }
  /** Booker gives their Slack username; `workspace` (e.g. "Hack Club") says which Slack. */
  | { kind: "slack_huddle"; workspace?: string };

export type Question = {
  id: string;
  label: string;
  type: "text" | "textarea" | "select" | "checkbox" | "phone";
  required: boolean;
  options?: string[];
  placeholder?: string;
};

export const eventType = sqliteTable(
  "event_type",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    slug: text("slug").notNull(),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    durations: text("durations", { mode: "json" }).$type<number[]>().notNull(),
    defaultDuration: integer("default_duration").notNull(),
    locations: text("locations", { mode: "json" }).$type<LocationOption[]>().notNull(),
    scheduleId: text("schedule_id").references(() => schedule.id, { onDelete: "set null" }),
    /** Calendar new bookings of this link go into. Null = the default calendar. */
    destinationCalendarId: text("destination_calendar_id").references(() => calendar.id, { onDelete: "set null" }),
    bufferBefore: integer("buffer_before").notNull().default(0),
    bufferAfter: integer("buffer_after").notNull().default(0),
    minNoticeMin: integer("min_notice_min").notNull().default(240),
    windowDays: integer("window_days").notNull().default(30),
    slotIntervalMin: integer("slot_interval_min"),
    dailyCap: integer("daily_cap"),
    visibility: text("visibility", { enum: ["public", "unlisted", "single_use"] })
      .notNull()
      .default("public"),
    requiresConfirmation: integer("requires_confirmation", { mode: "boolean" }).notNull().default(false),
    /** Show the "Anything to prepare?" box on the booking form. */
    askNotes: integer("ask_notes", { mode: "boolean" }).notNull().default(true),
    /** Calendar event title template ("{first} <> {host}"). Null = DEFAULT_EVENT_TITLE. */
    eventTitle: text("event_title"),
    questions: text("questions", { mode: "json" }).$type<Question[]>().notNull().default([]),
    color: text("color").notNull().default("#5b5bd6"),
    position: integer("position").notNull().default(0),
    enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("event_type_slug_uq").on(t.userId, t.slug)],
);

export const singleUseLink = sqliteTable("single_use_link", {
  id: id(),
  eventTypeId: text("event_type_id")
    .notNull()
    .references(() => eventType.id, { onDelete: "cascade" }),
  token: text("token").notNull().unique(),
  note: text("note"),
  usedAt: integer("used_at", { mode: "timestamp_ms" }),
  createdAt: createdAt(),
});

export type BookingLocation =
  | { kind: "google_meet"; url?: string }
  | { kind: "link"; url: string; label?: string }
  | { kind: "phone"; number: string }
  | { kind: "in_person"; address: string }
  | { kind: "slack_huddle"; username: string; workspace?: string };

export const booking = sqliteTable(
  "booking",
  {
    id: id(),
    uid: text("uid").notNull().unique(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    eventTypeId: text("event_type_id").references(() => eventType.id, { onDelete: "set null" }),
    title: text("title").notNull(),
    startAt: integer("start_at").notNull(), // UTC epoch ms
    endAt: integer("end_at").notNull(),
    /** Busy window including buffers, used for the no-overlap check. */
    blockStart: integer("block_start").notNull(),
    blockEnd: integer("block_end").notNull(),
    status: text("status", { enum: ["pending", "confirmed", "cancelled", "declined"] }).notNull(),
    bookerName: text("booker_name").notNull(),
    bookerEmail: text("booker_email").notNull(),
    bookerTz: text("booker_tz").notNull(),
    notes: text("notes"),
    answers: text("answers", { mode: "json" }).$type<Record<string, string | boolean>>(),
    location: text("location", { mode: "json" }).$type<BookingLocation>(),
    calendarId: text("calendar_id").references(() => calendar.id, { onDelete: "set null" }),
    googleEventId: text("google_event_id"),
    manageTokenHash: text("manage_token_hash").notNull(),
    singleUseLinkId: text("single_use_link_id"),
    cancelReason: text("cancel_reason"),
    cancelledBy: text("cancelled_by", { enum: ["owner", "booker"] }),
    rescheduleCount: integer("reschedule_count").notNull().default(0),
    reminder24SentAt: integer("reminder24_sent_at"),
    reminder1SentAt: integer("reminder1_sent_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("booking_user_start_idx").on(t.userId, t.startAt),
    index("booking_status_start_idx").on(t.status, t.startAt),
  ],
);

export const eventTypeRelations = relations(eventType, ({ one, many }) => ({
  schedule: one(schedule, { fields: [eventType.scheduleId], references: [schedule.id] }),
  bookings: many(booking),
}));
export const bookingRelations = relations(booking, ({ one }) => ({
  eventType: one(eventType, { fields: [booking.eventTypeId], references: [eventType.id] }),
}));
export const scheduleRelations = relations(schedule, ({ many }) => ({
  rules: many(scheduleRule),
  overrides: many(scheduleOverride),
}));
export const scheduleRuleRelations = relations(scheduleRule, ({ one }) => ({
  schedule: one(schedule, { fields: [scheduleRule.scheduleId], references: [schedule.id] }),
}));
export const scheduleOverrideRelations = relations(scheduleOverride, ({ one }) => ({
  schedule: one(schedule, { fields: [scheduleOverride.scheduleId], references: [schedule.id] }),
}));
