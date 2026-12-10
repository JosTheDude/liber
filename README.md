<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="public/logo-dark.svg">
  <img src="public/logo.svg" alt="Liber" height="52">
</picture>

<h3>Your own booking page.</h3>

People see when you're actually free, pick a time, and it lands in your calendar.<br>
Open source and self-hosted on Cloudflare Workers.

<br>

[![CI](https://img.shields.io/github/actions/workflow/status/JosTheDude/liber/ci.yml?branch=main&style=flat-square&label=CI&labelColor=18181b&color=5b5bd6)](https://github.com/JosTheDude/liber/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/license-MIT-5b5bd6?style=flat-square&labelColor=18181b)](LICENSE)
[![Cloudflare Workers](https://img.shields.io/badge/runs_on-Cloudflare_Workers-5b5bd6?style=flat-square&labelColor=18181b&logo=cloudflare&logoColor=white)](https://workers.cloudflare.com)
[![Next.js](https://img.shields.io/badge/Next.js-16-5b5bd6?style=flat-square&labelColor=18181b&logo=nextdotjs&logoColor=white)](https://nextjs.org)

**[Get started](#get-started)** &nbsp;·&nbsp; **[Self-hosting guide](docs/self-hosting.md)** &nbsp;·&nbsp; **[How it works](docs/architecture.md)** &nbsp;·&nbsp; **[Contributing](CONTRIBUTING.md)**

<br>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/booking-dark.png">
  <img src=".github/assets/booking-light.png" alt="A Liber booking page: event details on the left, a month calendar in the middle, and open times on the right" width="900">
</picture>

</div>

<br>

## Why Liber

Booking tools are either expensive or not yours. Liber is a small app you run yourself, for one person. It reads your Google calendars, offers only the times you're free, and puts every booking straight into your calendar with a Meet link. There are no seats or plans, and your data stays in your own database.

<br>

<table>
<tr>
<td width="52%" valign="top">

### For people booking you

- Times shown in their own time zone, with yours noted
- Only days with open slots light up
- A Google Calendar invite and an email confirmation
- A link to reschedule or cancel, no account needed
- Reminders a day and an hour before

### For you

- As many booking links as you like, each with its own length, location and questions
- Weekly hours, days off, and public holidays skipped for you
- Connect several Google accounts and ICS feeds; choose which ones block time
- Send each link's bookings to a different calendar
- Approve requests by hand when you want to
- Invite-only links that work once
- A clean dashboard with a <kbd>⌘</kbd> <kbd>K</kbd> menu

</td>
<td width="48%" valign="top">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/profile-dark.png">
  <img src=".github/assets/profile-light.png" alt="A Liber profile page listing three booking links" width="100%">
</picture>

</td>
</tr>
</table>

**No double bookings.** Free time is checked again the moment someone books, and the booking is only saved if nothing overlaps. If Google turns the event down, the booking is undone.

<br>

## Get started

You need [Bun](https://bun.sh), Node 22 or newer, and a Google OAuth client ([how to make one](docs/self-hosting.md#2-google-oauth-client)).

```sh
git clone https://github.com/JosTheDude/liber.git && cd liber
bun install
cp .dev.vars.example .dev.vars    # add your Google client and email
bun run db:migrate:local
bun run dev                        # http://127.0.0.1:3000
```

Open `/login`, sign in with your Google account, and set up your calendars, hours and links. Your public page is `/`.

Locally there's nothing else to run: the database and cache are simulated, and emails are printed to the terminal until you add a Resend key.

## Deploy

```sh
cp wrangler.toml wrangler.production.toml   # add your Cloudflare ids and domain
bun run db:migrate:remote
bun run deploy
```

The **[self-hosting guide](docs/self-hosting.md)** covers everything once: Cloudflare, Google, email, spam protection and secrets. It also shows how to **deploy on every push** by connecting the repo to Cloudflare.

<br>

<details>
<summary><b>Configuration</b></summary>
<br>

| Variable                                     | Required | What it's for                                                                                               |
| -------------------------------------------- | :------: | ----------------------------------------------------------------------------------------------------------- |
| `APP_URL`                                    |    ✓     | Your public address, e.g. `https://book.example.com`                                                        |
| `OWNER_EMAIL`                                |    ✓     | The Google account that owns this Liber. Nobody else can sign in.                                           |
| `BETTER_AUTH_SECRET`                         |    ✓     | A long random string (`openssl rand -base64 32`). Protects sign-ins and stored Google tokens.               |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`   |    ✓     | Your Google OAuth client, with the Calendar API turned on                                                   |
| `CRON_SECRET`                                |    ✓     | A random string that protects the reminder job                                                              |
| `RESEND_API_KEY`                             |          | Sends email through [Resend](https://resend.com). Without it, emails are only logged.                       |
| `EMAIL_FROM`                                 |          | Sender, e.g. `Liber <book@example.com>`                                                                     |
| `OWNER_TIMEZONE`                             |          | Time zone for your first schedule. Defaults to UTC; change it any time.                                     |
| `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` |          | Adds Cloudflare's [Turnstile](https://www.cloudflare.com/products/turnstile/) bot check to the booking form |

`APP_URL`, `EMAIL_FROM` and `OWNER_TIMEZONE` go under `[vars]` in your wrangler config. The rest are secrets (`bunx wrangler secret put NAME`). For local development, put everything in `.dev.vars`.

</details>

<details>
<summary><b>Scripts</b></summary>
<br>

| Command                                          | What it does                                 |
| ------------------------------------------------ | -------------------------------------------- |
| `bun run dev`                                    | Run locally                                  |
| `bun run deploy`                                 | Build and deploy to Cloudflare               |
| `bun run preview`                                | Build and run the production version locally |
| `bun run test`                                   | Run the tests                                |
| `bun run typecheck`                              | Check types                                  |
| `bun run check`                                  | Lint and format check (`check:write` to fix) |
| `bun run db:generate`                            | Create a migration after changing the schema |
| `bun run db:migrate:local` / `db:migrate:remote` | Apply migrations locally or in production    |

</details>

<details>
<summary><b>Where things live</b></summary>
<br>

```
src/app/                    pages and API routes
src/server/slots/           works out open times (tested, handles daylight saving)
src/server/bookings.ts      book, move, cancel, approve, emails, reminders
src/server/calendar/        Google Calendar and ICS feeds
src/server/api/routers/     the API: public booking and the owner dashboard
src/server/db/schema.ts     database tables (migrations in drizzle/)
src/components/             booking page, dashboard and UI pieces
worker.ts                   Cloudflare entry point, plus the reminder job
```

[How it works](docs/architecture.md) explains how open times are worked out, how double bookings are prevented, and what gets cached.

</details>

<br>

## Built with

[Next.js](https://nextjs.org), [tRPC](https://trpc.io), [Drizzle](https://orm.drizzle.team), [Better Auth](https://better-auth.com) and [Tailwind](https://tailwindcss.com), running on [Cloudflare Workers](https://workers.cloudflare.com) with D1 and KV through [OpenNext](https://opennext.js.org/cloudflare).<br>
Motion from [EasyUI](https://easyui.site) ([license](src/components/ui/LICENSE.easyui)), loading states from [Skullet](https://skullet.lochie.me), brand icons from [Simple Icons](https://simpleicons.org).

## Contributing

Issues and pull requests are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md), and report security problems privately as described in [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE) © JosTheDude
