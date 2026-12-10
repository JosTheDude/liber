# Self-hosting Liber

This walks through a production deploy on Cloudflare Workers. It takes about half an hour, most of it in the Google Cloud console.

You'll need:

- A Cloudflare account on the **Workers Paid** plan ($5/month). A Next.js worker is too large for the Free plan's size and CPU limits.
- A domain whose DNS is on that Cloudflare account (for the custom domain and, if you like, email).
- A Google account that will own the booking page.
- Optionally, a [Resend](https://resend.com) account for email.

All commands run from the repo root after `bun install`. Wrangler needs to be logged in (`bunx wrangler login`) or have `CLOUDFLARE_API_TOKEN` set. A token built from the "Edit Cloudflare Workers" template plus **D1 Edit** is enough.

## 1. Cloudflare resources

Create the database and the KV namespace:

```sh
bunx wrangler d1 create liber
bunx wrangler kv namespace create liber-cache
```

Copy the template config and fill in what those commands printed:

```sh
cp wrangler.toml wrangler.production.toml
```

In `wrangler.production.toml`:

- set `account_id` (shown by `bunx wrangler whoami`),
- replace the placeholder `database_id` and KV `id`,
- set `APP_URL` to your public URL, e.g. `https://book.example.com`,
- set `EMAIL_FROM` to an address on a domain you've verified with Resend,
- optionally set `OWNER_TIMEZONE`, e.g. `Europe/Berlin`,
- uncomment the `[[routes]]` block and put your hostname in `pattern`.

`wrangler.production.toml` is gitignored, so your ids and domain stay out of the repo. The `deploy` and `db:migrate:remote` scripts read it. If you'd rather keep everything in one file, edit `wrangler.toml` directly and drop the `-c` flags from those scripts.

Apply the schema:

```sh
bun run db:migrate:remote
```

## 2. Google OAuth client

Use a Google Cloud project on the account that will own Liber.

1. **APIs & Services → Library**: enable the **Google Calendar API**.
2. **OAuth consent screen**: choose **External**. Add the scopes `.../auth/calendar.readonly` and `.../auth/calendar.events`.
3. **Publish the app** so it's "In production". Don't leave it in Testing: refresh tokens expire after 7 days there and your calendars will silently disconnect. You don't need Google's verification for personal use. Each account you connect clicks past an "unverified app" warning once.
4. **Credentials → Create credentials → OAuth client ID → Web application**. Add the authorized redirect URI `https://<your domain>/api/auth/callback/google`, plus `http://localhost:3000/api/auth/callback/google` if you also develop locally.

Keep the client ID and secret for step 5.

> Google Workspace accounts (work or school) can have unverified third-party apps blocked by their admin. If connecting one fails, ask the admin to trust your client ID, or add that calendar's secret ICS address as a feed instead (Calendars → ICS feeds).

## 3. Email (optional)

In Resend, add and verify your domain (or a subdomain), then create an API key with sending access. Without `RESEND_API_KEY`, Liber logs emails instead of sending them, and guests only get Google's calendar invite.

## 4. Turnstile (optional, recommended)

In the Cloudflare dashboard, create a Turnstile widget for your hostname. You'll set the site key and secret key as secrets below. The check only runs when both are present.

## 5. Secrets

```sh
for s in BETTER_AUTH_SECRET GOOGLE_CLIENT_ID GOOGLE_CLIENT_SECRET OWNER_EMAIL CRON_SECRET; do
  bunx wrangler secret put "$s" -c wrangler.production.toml
done

# optional
for s in RESEND_API_KEY TURNSTILE_SITE_KEY TURNSTILE_SECRET_KEY; do
  bunx wrangler secret put "$s" -c wrangler.production.toml
done
```

- `BETTER_AUTH_SECRET` and `CRON_SECRET`: generate each with `openssl rand -base64 32`. Keep a copy of `BETTER_AUTH_SECRET` somewhere safe. Stored Google tokens are encrypted with it, so changing it means reconnecting every calendar.
- `OWNER_EMAIL`: the Google address you'll sign in with. Nobody else can create an account.

Secrets can only be set on a Worker that exists. If `wrangler secret put` complains, run the deploy in step 6 first, then set the secrets and deploy again.

## 6. Deploy

```sh
bun run deploy
```

The build is memory-hungry. On a small machine, close other heavy processes or set `NODE_OPTIONS=--max-old-space-size=1536`.

Then open `https://<your domain>/login`, sign in with the owner account, and:

1. **Calendars**: check which calendars block time and choose the one bookings go into. Connect more Google accounts or add ICS feeds if you have them.
2. **Availability**: set your weekly hours and time zone.
3. **Links**: two starter links are created for you. Edit them or make your own.
4. **Settings**: name, bio, accent color, time format.

Book a test slot from a private window to check the whole flow, emails included.

## Deploying from GitHub (optional)

Cloudflare can build and deploy every push to `main` for you (Workers Builds).

1. Push your fork to GitHub.
2. In the Cloudflare dashboard, open your `liber` Worker → **Settings → Build** → **Connect** and pick the repo.
3. Build command: leave empty. Deploy command: `bun run deploy:ci`.
4. Add a build variable `LIBER_WRANGLER_TOML` (mark it secret) holding your production config, base64-encoded:

   ```sh
   base64 -w0 wrangler.production.toml   # macOS: base64 -i wrangler.production.toml
   ```
5. Use a build token with **Workers Scripts: Edit** and **D1: Edit**, because each deploy applies new migrations first.

`deploy:ci` writes `wrangler.production.toml` from that variable, runs `db:migrate:remote`, then `deploy`. Worker secrets stay on the Worker and aren't touched.

## Updating

```sh
git pull
bun install
bun run db:migrate:remote   # if drizzle/ has new migrations
bun run deploy
```

## Troubleshooting

- **"Invalid environment: …"** in the logs means a required secret or var is missing. The message names it.
- **Calendar check failed (401)**: the Google token was revoked or expired. Usually the OAuth app is still in Testing mode, or you removed access in your Google account settings. Reconnect the account under Calendars.
- **No reminder emails**: check the Worker's Cron Triggers in the dashboard, and that `CRON_SECRET` is set. `bunx wrangler tail -c wrangler.production.toml` shows the cron runs.
- **Sign-in says "This Liber belongs to someone else"**: the Google account doesn't match `OWNER_EMAIL`.
