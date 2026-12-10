// Used by CI deploys (Cloudflare Workers Builds, GitHub Actions).
// wrangler.production.toml is gitignored, so CI recreates it from the
// LIBER_WRANGLER_TOML build variable: the whole file, base64-encoded.
//   base64 -w0 wrangler.production.toml
import { existsSync, writeFileSync } from "node:fs";

const FILE = "wrangler.production.toml";
const encoded = process.env.LIBER_WRANGLER_TOML;

if (encoded) {
  writeFileSync(FILE, Buffer.from(encoded, "base64").toString("utf8"));
  console.log(`Wrote ${FILE} from LIBER_WRANGLER_TOML`);
} else if (existsSync(FILE)) {
  console.log(`Using existing ${FILE}`);
} else {
  console.error(`No ${FILE} and no LIBER_WRANGLER_TOML build variable. See docs/self-hosting.md.`);
  process.exit(1);
}
