# Contributing to Liber

Thanks for helping out. Liber is a small, single-owner booking app, and contributions that keep it simple and reliable are the most welcome: bug fixes, time zone edge cases, accessibility, docs, and new calendar sources.

For bigger features, please open an issue first so we can agree on the approach before you spend time on it.

## Setup

Follow the [quick start](README.md#quick-start-local). You need a Google OAuth client for sign-in and calendar access. Without `RESEND_API_KEY`, emails are printed to the console.

## Before you open a pull request

```sh
bun run check       # Biome lint + format (bun run check:write fixes most of it)
bun run typecheck
bun run test
```

CI runs the same three commands plus a production build.

- **Schema changes**: edit `src/server/db/schema.ts`, run `bun run db:generate`, and commit the new file in `drizzle/` together with the updated snapshot. Never edit a migration that's already in `main`.
- **Slot logic**: `src/server/slots/compute.ts` is pure on purpose. Add a test in `compute.test.ts` for any behaviour you change, especially around DST, buffers and time zones.
- **Bindings**: if you change `wrangler.toml` bindings, run `bun run cf-typegen` and commit `cloudflare-env.d.ts`.
- **Vendored UI** in `src/components/ui/` comes from EasyUI. Keep changes there small and note them in the PR.
- Keep pull requests focused. One fix or feature per PR is easier to review.

## Code style

Biome handles formatting (2 spaces, double quotes, 120 columns). Beyond that:

- Server code uses `fetch` directly. Don't add Node-only SDKs, which bloat the worker or break on Workers.
- Store times as UTC epoch milliseconds and convert at the edges.
- User-facing text is short and plain.

## Commit messages

Use the imperative mood ("Fix reminder for rescheduled bookings"), with a body explaining why if it isn't obvious.

## Reporting bugs

Open an issue with steps to reproduce, what you expected, and what happened. Include your browser and the time zones involved for anything date-related. Don't paste secrets or calendar URLs.

## Code of conduct

By taking part you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md).
