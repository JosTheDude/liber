import { and, eq, notInArray } from "drizzle-orm";
import { redirect } from "next/navigation";
import { DashboardShell } from "~/components/dashboard/shell";
import { getOwnerSession } from "~/server/auth";
import { syncCalendars } from "~/server/calendar/google";
import { getDb, schema } from "~/server/db";
import { findOwner } from "~/server/owner";

export const dynamic = "force-dynamic";
export const metadata = { title: { default: "Dashboard", template: "%s · Liber" }, robots: { index: false } };

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const session = await getOwnerSession();
  if (!session) redirect("/login");
  const db = getDb();
  const owner = await findOwner(db);
  if (!owner) redirect("/login");

  // Newly linked Google accounts: pull their calendar lists once.
  const known = (await db.query.googleAccount.findMany({ columns: { accountId: true } })).map((g) => g.accountId);
  const fresh = await db.query.account.findMany({
    where: and(
      eq(schema.account.userId, owner.user.id),
      eq(schema.account.providerId, "google"),
      known.length ? notInArray(schema.account.id, known) : undefined,
    ),
    columns: { id: true },
  });
  await Promise.all(fresh.map((a) => syncCalendars(db, owner.user.id, a.id).catch((e) => console.error("sync", e))));

  return (
    <DashboardShell
      owner={{
        name: owner.profile.name,
        email: owner.user.email,
        avatarUrl: owner.profile.avatarUrl,
        accent: owner.profile.accent,
      }}
    >
      {children}
    </DashboardShell>
  );
}
