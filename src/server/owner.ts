import "server-only";
import { asc, eq } from "drizzle-orm";
import { env } from "~/env";
import { isValidTimeZone } from "~/lib/time";
import { type DB, schema } from "~/server/db";

export type Owner = NonNullable<Awaited<ReturnType<typeof findOwner>>>;

/** The one person this Liber books time with. Null until they first sign in. */
export async function findOwner(db: DB) {
  const u = await db.query.user.findFirst({ where: eq(schema.user.email, env.OWNER_EMAIL.toLowerCase()) });
  if (!u) return null;
  let p = await db.query.profile.findFirst({ where: eq(schema.profile.userId, u.id) });
  if (!p) p = await bootstrapOwner(db, u.id, u.name, u.image);
  return { user: u, profile: p };
}

/** First sign-in: profile, a default schedule and two starter links. */
async function bootstrapOwner(db: DB, userId: string, name: string, image: string | null) {
  const timezone = isValidTimeZone(env.OWNER_TIMEZONE) ? env.OWNER_TIMEZONE : "UTC";
  const [p] = await db
    .insert(schema.profile)
    .values({ userId, name, avatarUrl: image, timezone })
    .onConflictDoNothing()
    .returning();
  // Only the request that actually created the profile seeds the rest (first loads race).
  const existing = !p || (await db.query.schedule.findFirst({ where: eq(schema.schedule.userId, userId) }));
  if (!existing) {
    const [s] = await db
      .insert(schema.schedule)
      .values({ userId, name: "Working hours", timezone, isDefault: true })
      .returning();
    if (s) {
      await db
        .insert(schema.scheduleRule)
        .values([1, 2, 3, 4, 5].map((weekday) => ({ scheduleId: s.id, weekday, startMin: 540, endMin: 1020 })));
      await db.insert(schema.eventType).values([
        {
          userId,
          slug: "intro",
          title: "Quick intro",
          description: "A short call to say hi.",
          durations: [15],
          defaultDuration: 15,
          locations: [{ kind: "google_meet" }],
          scheduleId: s.id,
          position: 0,
          color: "#5b5bd6",
        },
        {
          userId,
          slug: "chat",
          title: "Chat",
          description: "Talk through an idea, a project or anything else.",
          durations: [30, 60],
          defaultDuration: 30,
          locations: [{ kind: "google_meet" }],
          scheduleId: s.id,
          position: 1,
          color: "#0d9488",
        },
      ]);
    }
  }
  return p ?? (await db.query.profile.findFirst({ where: eq(schema.profile.userId, userId) }))!;
}

export async function defaultScheduleId(db: DB, userId: string) {
  const s = await db.query.schedule.findFirst({
    where: eq(schema.schedule.userId, userId),
    orderBy: [asc(schema.schedule.createdAt)],
  });
  return s?.id ?? null;
}
