# Architecture

Liber is a single Next.js app deployed as one Cloudflare Worker through OpenNext. There's no separate API server and no queue. This page covers the parts that are easy to get wrong: computing slots, preventing double bookings, caching, and email.

## Request flow

```
browser ──> Worker (worker.ts)
              ├── OpenNext fetch handler ──> Next.js App Router
              │     ├── public pages   /, /[slug], /[slug]/[token], /booking/[uid]
              │     ├── dashboard      /dashboard/*  (owner only)
              │     ├── /api/trpc      tRPC: public router + owner router
              │     ├── /api/auth      Better Auth (Google sign-in, linked accounts)
              │     └── /api/cron      reminders (needs CRON_SECRET)
              └── scheduled() every 10 min ──> POST /api/cron
```

Bindings: `DB` (D1, source of truth), `CACHE` (KV, busy cache and rate limits), `ASSETS` (static files).

Environment values are read lazily per request (`src/env.ts`), because on Workers, vars and secrets only exist inside a request.

## Data model

Everything is in `src/server/db/schema.ts`. Timestamps are UTC epoch milliseconds, and time zones are applied only when computing slots and formatting output.

- Better Auth tables (`user`, `session`, `account`, `verification`). `account` holds Google OAuth tokens, encrypted with `BETTER_AUTH_SECRET`.
- `profile`: the owner's public name, bio, accent, time zone and time format.
- `google_account`, `calendar`, `ics_feed`: connected calendar sources. Each calendar has `isConflict` (blocks time) and `isDestination` (new bookings go here).
- `schedule`, `schedule_rule` (weekday + minute range), `schedule_override` (a date with different hours, or none).
- `event_type`: a booking link and its rules. `single_use_link`: invite tokens.
- `booking`: one row per booking. The guest's manage token is stored only as a SHA-256 hash.

Every table carries a `userId`, even though there's one owner. Multi-user would mean more rows, not a schema change.

## Slot engine

`src/server/slots/compute.ts` is a pure function with no I/O, covered by `compute.test.ts`:

1. Expand the weekly rules and date overrides into concrete UTC intervals over the requested range, in the schedule's time zone. This is where DST is handled.
2. Subtract busy intervals, each padded by the link's buffers.
3. Step through each free interval at the link's slot interval and keep every start where the full duration fits.
4. Drop starts inside the minimum notice or beyond the booking window, and apply the daily cap.

It returns slot starts as UTC milliseconds. The browser formats them in the guest's time zone.

## Holidays

If a schedule has public holidays turned on, `src/server/holidays.ts` fetches that country's nationwide holidays from [Nager.Date](https://date.nager.at) (free, no key), caches them in KV for two weeks, and the slot engine treats them as days off unless there's a date override. If Nager.Date can't be reached, no holidays are blocked, so bookings keep working.

## Busy data

`src/server/busy.ts` merges three sources:

- **Google free/busy**: one `freeBusy` call per connected Google account, covering all of that account's conflict calendars.
- **ICS feeds**: fetched and parsed (`src/server/calendar/ics.ts`), cached in KV for 5 minutes.
- **Liber's own bookings**: pending and confirmed rows from D1, including their buffers.

The Google and ICS part is cached in KV for 60 seconds. Liber's own bookings are always read fresh from D1, and the cache key includes a per-owner version number that's bumped after every booking change, so a new booking blocks its slot right away instead of after the TTL.

If Google can't be reached, Liber **fails closed**: the booking page shows an error instead of offering times it couldn't check.

## Preventing double bookings

When a guest submits (`createBooking` in `src/server/bookings.ts`):

1. Turnstile (if configured) and rate limits: 8 bookings per IP per hour and 5 per email per day, counted in KV.
2. Recompute slots for that exact time **without the cache**. If the time is gone, return a conflict.
3. Insert with one conditional statement:

   ```sql
   INSERT INTO booking (...) SELECT ...
   WHERE NOT EXISTS (
     SELECT 1 FROM booking
     WHERE user_id = ? AND status IN ('pending','confirmed')
       AND block_start < ? AND block_end > ?
   )
   ```

   D1 runs writes one at a time, so two guests racing for the same slot can't both succeed. Zero changed rows means the slot was just taken.
4. For confirmed bookings, create the Google event (with a Meet link if chosen). If Google rejects it, the row is deleted and the guest sees an error. A booking never exists in Liber without its calendar event.
5. Emails and cache invalidation run after the response (`after()`).

Rescheduling follows the same steps but ignores the booking's own interval while checking.

## Email

`src/server/email/` builds every message from one HTML layout with a plain-text version. When no Google event was created (no destination calendar), the confirmation carries an `.ics` invite instead. All interpolated values are HTML-escaped. Sending goes through Resend, or prints to the console when `RESEND_API_KEY` is unset.

The cron route sends reminders 24 hours and 1 hour before confirmed bookings, and records sent reminders on the booking row so none goes out twice.

## Auth

Google is the only sign-in method. A database hook rejects any new user whose email isn't `OWNER_EMAIL`, and every owner tRPC procedure checks the session email again (`ownerProcedure` in `src/server/api/trpc.ts`). Extra Google accounts are linked to the owner as calendar sources and can't sign in on their own.

Guests never sign in. Their manage page is authorized by an unguessable token in the link they received by email.

## Why these choices

- **Workers Paid, not Free**: OpenNext needs `nodejs_compat`, and the worker exceeds the Free plan's size and CPU limits.
- **No Google SDK**: `googleapis` pulls in Node-only code and bloats the worker, so the Calendar REST API is called with `fetch`.
- **Single-use links, approval and caps live in the app**, not in Google, so they work the same for every calendar source.
- **ICS feeds are read-only busy sources**, which covers calendars that can't be connected over OAuth (e.g. a locked-down Workspace account, iCloud, Outlook).
