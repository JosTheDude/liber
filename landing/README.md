# Liber landing page

From the repository root, run `bun install --frozen-lockfile`, then `bun landing/build.mjs` before every deploy. The build bundles the shared booking UI with a local availability fixture and generates its dark stylesheet. Open landing/site/index.html to test it locally.

Deploy with `bunx wrangler deploy -c landing/wrangler.toml` using the account that owns the custom domain. The booking app’s Workers Builds trigger deploys only the booking app.
