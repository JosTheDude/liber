import "server-only";
import { and, eq } from "drizzle-orm";
import type { Interval } from "~/lib/time";
import { getAuth } from "~/server/auth";
import { type DB, schema } from "~/server/db";

const API = "https://www.googleapis.com/calendar/v3";

export class GoogleError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

/** A fresh access token for a linked Google account (Better Auth refreshes it if needed). */
export async function accessToken(accountRowId: string, userId: string): Promise<string> {
  const res = await getAuth().api.getAccessToken({ body: { accountId: accountRowId, userId } });
  if (!res?.accessToken) throw new GoogleError(401, "No Google access token");
  return res.accessToken;
}

async function gfetch<T>(token: string, path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json", ...init.headers },
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new GoogleError(res.status, `Google ${res.status}: ${text.slice(0, 300)}`);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

type CalendarListEntry = {
  id: string;
  summary: string;
  summaryOverride?: string;
  backgroundColor?: string;
  primary?: boolean;
  accessRole: "freeBusyReader" | "reader" | "writer" | "owner";
  selected?: boolean;
};

/** Pull the calendar list for one account into the `calendar` table, keeping existing toggles. */
export async function syncCalendars(db: DB, userId: string, accountRowId: string) {
  const token = await accessToken(accountRowId, userId);
  const list = await gfetch<{ items: CalendarListEntry[] }>(token, "/users/me/calendarList?maxResults=250");
  const existing = await db.query.calendar.findMany({
    where: eq(schema.calendar.accountId, accountRowId),
  });
  const known = new Map(existing.map((c) => [c.externalId, c]));
  const anyDestination = (
    await db.query.calendar.findFirst({
      where: and(eq(schema.calendar.userId, userId), eq(schema.calendar.isDestination, true)),
    })
  )?.id;

  const primaryEmail = list.items.find((c) => c.primary)?.id;
  for (const c of list.items) {
    const canWrite = c.accessRole === "owner" || c.accessRole === "writer";
    const prev = known.get(c.id);
    const name = c.summaryOverride ?? c.summary;
    if (prev) {
      await db
        .update(schema.calendar)
        .set({ name, color: c.backgroundColor ?? null, canWrite, isPrimary: !!c.primary })
        .where(eq(schema.calendar.id, prev.id));
      known.delete(c.id);
    } else {
      await db.insert(schema.calendar).values({
        userId,
        accountId: accountRowId,
        externalId: c.id,
        name,
        color: c.backgroundColor ?? null,
        isPrimary: !!c.primary,
        canWrite,
        // Sensible defaults: primary calendars block time; the first primary receives bookings.
        isConflict: !!c.primary,
        isDestination: !!c.primary && !anyDestination && canWrite,
      });
    }
  }
  // Calendars removed from the Google account.
  for (const gone of known.values()) {
    await db.delete(schema.calendar).where(eq(schema.calendar.id, gone.id));
  }
  if (primaryEmail) {
    await db
      .insert(schema.googleAccount)
      .values({ accountId: accountRowId, email: primaryEmail, lastSyncedAt: new Date(), lastError: null })
      .onConflictDoUpdate({
        target: schema.googleAccount.accountId,
        set: { email: primaryEmail, lastSyncedAt: new Date(), lastError: null },
      });
  }
}

export async function freeBusy(token: string, calendarIds: string[], from: number, to: number): Promise<Interval[]> {
  if (calendarIds.length === 0) return [];
  const res = await gfetch<{
    calendars: Record<string, { busy: { start: string; end: string }[]; errors?: unknown[] }>;
  }>(token, "/freeBusy", {
    method: "POST",
    body: JSON.stringify({
      timeMin: new Date(from).toISOString(),
      timeMax: new Date(to).toISOString(),
      items: calendarIds.map((id) => ({ id })),
    }),
  });
  return Object.values(res.calendars).flatMap((c) =>
    c.busy.map((b) => ({ start: Date.parse(b.start), end: Date.parse(b.end) })),
  );
}

export type GoogleEventInput = {
  summary: string;
  description: string;
  start: number;
  end: number;
  timeZone: string;
  attendees: { email: string; displayName?: string }[];
  location?: string;
  meet?: boolean;
  requestId?: string;
};

type GoogleEvent = {
  id: string;
  hangoutLink?: string;
  conferenceData?: { entryPoints?: { entryPointType: string; uri: string }[] };
};

function eventBody(e: GoogleEventInput) {
  return {
    summary: e.summary,
    description: e.description,
    location: e.location,
    start: { dateTime: new Date(e.start).toISOString(), timeZone: e.timeZone },
    end: { dateTime: new Date(e.end).toISOString(), timeZone: e.timeZone },
    attendees: e.attendees,
    reminders: { useDefault: true },
    guestsCanModify: false,
    ...(e.meet
      ? {
          conferenceData: {
            createRequest: {
              requestId: e.requestId ?? crypto.randomUUID(),
              conferenceSolutionKey: { type: "hangoutsMeet" },
            },
          },
        }
      : {}),
  };
}

export function meetUrl(ev: GoogleEvent): string | undefined {
  return ev.hangoutLink ?? ev.conferenceData?.entryPoints?.find((p) => p.entryPointType === "video")?.uri;
}

export async function insertEvent(token: string, calendarId: string, e: GoogleEventInput) {
  return gfetch<GoogleEvent>(
    token,
    `/calendars/${encodeURIComponent(calendarId)}/events?sendUpdates=all&conferenceDataVersion=1`,
    { method: "POST", body: JSON.stringify(eventBody(e)) },
  );
}

export async function patchEventTimes(
  token: string,
  calendarId: string,
  eventId: string,
  start: number,
  end: number,
  timeZone: string,
  description?: string,
) {
  return gfetch<GoogleEvent>(
    token,
    `/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}?sendUpdates=all`,
    {
      method: "PATCH",
      body: JSON.stringify({
        start: { dateTime: new Date(start).toISOString(), timeZone },
        end: { dateTime: new Date(end).toISOString(), timeZone },
        ...(description === undefined ? {} : { description }),
      }),
    },
  );
}

export async function deleteEvent(token: string, calendarId: string, eventId: string) {
  try {
    await gfetch<void>(
      token,
      `/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}?sendUpdates=all`,
      { method: "DELETE" },
    );
  } catch (e) {
    if (e instanceof GoogleError && (e.status === 404 || e.status === 410)) return;
    throw e;
  }
}
