# Liber

A self-hosted booking page for one person, in the spirit of cal.com. People open one of your links, see when you're actually free (read live from your Google calendars and any ICS feeds), pick a time, and both of you get an invite.

It runs on Cloudflare Workers with D1 and KV, so a personal instance costs the $5/month Workers Paid plan and nothing else.

[![CI](https://github.com/JosTheDude/liber/actions/workflows/ci.yml/badge.svg)](https://github.com/JosTheDude/liber/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

## Features

- **Links** (event types): one or several lengths, Google Meet / video link / phone / in person, breaks before and after, minimum notice, how far ahead people can book, start-time interval, a daily cap, custom questions, listed / unlisted / invite-only (single-use links), and optional approval.
- **Availability**: named schedules with weekly hours (several ranges a day) and date overrides, each in its own time zone. A schedule can also block a country's public holidays, with a one-click "work this day" override.
- **Calendars**: sign in with Google, then connect more Google accounts. For each calendar choose whether it blocks time, and pick a default for new bookings. Any link can send its bookings to a different calendar. ICS feeds count as busy too.
- **Booking page**: the guest's time zone is detected (and can be changed), 12h/24h, and only days with free slots are highlighted. It shows how far the guest is from your time zone, and your social links. Every guest gets a link to reschedule or cancel.
- **No double bookings**: free/busy is checked again live when the guest submits, and the insert only succeeds if nothing overlaps (one conditional statement in D1). If Google rejects the event, the booking is rolled back.
- **Email** through [Resend](https://resend.com): confirmation, request received, accepted, moved, cancelled, and reminders 24 h and 1 h before. Google also sends its own calendar invite.
- **Dashboard**: bookings (upcoming / requests / past / cancelled), each row expanding in place, plus a ⌘K menu.
- **Spam protection**: optional [Turnstile](https://www.cloudflare.com/products/turnstile/) check and per-IP / per-email rate limits.

Liber has exactly one owner. Only the Google account in `OWNER_EMAIL` can sign in; everyone else just books.

## Stack

[Next.js 16](https://nextjs.org) (App Router), [tRPC 11](https://trpc.io), [Drizzle](https://orm.drizzle.team), [Better Auth](https://better-auth.com) and [Tailwind 4](https://tailwindcss.com), deployed to Cloudflare Workers with [OpenNext](https://opennext.js.org/cloudflare). Data lives in D1, short-lived caches and rate limits in KV, and a Cron Trigger sends reminders. Google Calendar is called with plain `fetch`, no SDK.

## Quick start (local)

You need [Bun](https://bun.sh), Node 22+, and a Google OAuth client ([how to create one](docs/self-hosting.md#2-google-oauth-client)).

```sh
git clone https://github.com/JosTheDude/liber.git
cd liber
bun install
cp .dev.vars.example .dev.vars   # fill in GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, OWNER_EMAIL
bun run db:migrate:local
bun run dev                       # http://127.0.0.1:3000
```

Open `/login`, sign in with the owner account, and set up Calendars, Availability and Links from the dashboard. Your public page is `/`.

`next dev` gets local D1 and KV from `wrangler.toml` through OpenNext's dev shim, so there's nothing else to run. Without `RESEND_API_KEY`, emails are printed to the console instead of sent.

## Deploying

See **[docs/self-hosting.md](docs/self-hosting.md)** for the full walkthrough: Cloudflare resources, the Google OAuth client, Resend, Turnstile, secrets and the first deploy. The short version:

```sh
cp wrangler.toml wrangler.production.toml   # gitignored; add your account id, D1/KV ids and domain
bun run db:migrate:remote
bun run deploy
```

## Configuration

| Variable                                     | Required | What it does                                                                                                |
| -------------------------------------------- | -------- | ----------------------------------------------------------------------------------------------------------- |
| `APP_URL`                                    | yes      | Public URL of the app, e.g. `https://book.example.com`. Used for OAuth callbacks and links in emails.       |
| `OWNER_EMAIL`                                | yes      | The Google account that owns this Liber. Nobody else can sign in.                                           |
| `BETTER_AUTH_SECRET`                         | yes      | At least 16 random bytes (`openssl rand -base64 32`). Signs sessions and encrypts stored OAuth tokens.      |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`   | yes      | Google OAuth client with the Calendar API enabled.                                                          |
| `CRON_SECRET`                                | yes      | Shared secret between the Cron Trigger and `/api/cron`.                                                     |
| `RESEND_API_KEY`                             | no       | Sends email through Resend. Without it, emails are logged instead.                                          |
| `EMAIL_FROM`                                 | no       | Sender, e.g. `Liber <book@example.com>`. Defaults to Resend's test sender.                                  |
| `OWNER_TIMEZONE`                             | no       | Time zone for the schedule created on first sign-in. Defaults to `UTC`; you can change it in the dashboard. |
| `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | no       | Turns on the Turnstile check on the booking form. It only runs when both are set.                           |

Non-secret values (`APP_URL`, `EMAIL_FROM`, `OWNER_TIMEZONE`) go in `[vars]` in your wrangler config; the rest are Worker secrets. Locally, everything goes in `.dev.vars`.

## Scripts

| Command                                          |                                                              |
| ------------------------------------------------ | ------------------------------------------------------------ |
| `bun run dev`                                    | Next.js dev server with local D1/KV                          |
| `bun run preview`                                | Build with OpenNext and run it in `workerd` locally          |
| `bun run deploy`                                 | Build and deploy using `wrangler.production.toml`            |
| `bun run test`                                   | Vitest (slot engine)                                         |
| `bun run typecheck`                              | `tsc --noEmit`                                               |
| `bun run check` / `check:write`                  | Biome lint and format                                        |
| `bun run db:generate`                            | Generate a migration after editing `src/server/db/schema.ts` |
| `bun run db:migrate:local` / `db:migrate:remote` | Apply migrations to local / production D1                    |
| `bun run cf-typegen`                             | Regenerate `cloudflare-env.d.ts` after changing bindings     |

## Project layout

```
src/app/                      routes: public pages, /dashboard, /login, API handlers
src/server/slots/compute.ts   pure slot engine (DST-safe), unit tested
src/server/busy.ts            Google free/busy + ICS + own bookings, cached in KV
src/server/bookings.ts        create / reschedule / cancel / approve, emails, reminders
src/server/calendar/          Google Calendar REST client (fetch only), ICS parser
src/server/api/routers/       tRPC: public (booking) and owner (dashboard)
src/server/db/schema.ts       Drizzle schema; migrations live in drizzle/
src/components/booking/       booking page, calendar, manage page
src/components/dashboard/     dashboard screens
src/components/ui/            vendored EasyUI components (MIT)
worker.ts                     Workers entry: OpenNext fetch handler + cron -> /api/cron
```

[docs/architecture.md](docs/architecture.md) explains how slots are computed, how double bookings are prevented, and how caching works.

## Contributing

Issues and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first; for security problems, see [SECURITY.md](SECURITY.md).

## Credits

UI motion comes from [EasyUI](https://easyui.site) components, vendored in `src/components/ui` (MIT, see [`LICENSE.easyui`](src/components/ui/LICENSE.easyui)), and loading states from [Skullet](https://skullet.lochie.me). Brand icons are from [Simple Icons](https://simpleicons.org).

## License

[MIT](LICENSE)
