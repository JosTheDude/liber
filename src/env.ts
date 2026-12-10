import "server-only";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { z } from "zod";

const schema = z.object({
  APP_URL: z.string().url().default("http://localhost:3000"),
  BETTER_AUTH_SECRET: z.string().min(16),
  GOOGLE_CLIENT_ID: z.string().min(1),
  GOOGLE_CLIENT_SECRET: z.string().min(1),
  OWNER_EMAIL: z.string().email(),
  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().default("Liber <onboarding@resend.dev>"),
  CRON_SECRET: z.string().min(1),
  TURNSTILE_SECRET_KEY: z.string().optional(),
  TURNSTILE_SITE_KEY: z.string().optional(),
  /** Time zone for the schedule created on first sign-in. Editable later in the dashboard. */
  OWNER_TIMEZONE: z.string().default("UTC"),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
});
export type Env = z.infer<typeof schema>;

let cached: Env | undefined;

/**
 * Server env, read lazily. On Workers, vars and secrets are bindings that only exist inside a
 * request, so nothing here runs at import time. Validated once per isolate on first use.
 */
function load(): Env {
  if (cached) return cached;
  const source: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(process.env)) if (v !== "") source[k] = v;
  try {
    for (const [k, v] of Object.entries(getCloudflareContext().env as unknown as Record<string, unknown>))
      if (typeof v === "string" && v !== "") source[k] = v;
  } catch {
    // outside a request (tests, build)
  }
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    throw new Error(`Invalid environment: ${parsed.error.issues.map((i) => i.path.join(".")).join(", ")}`);
  }
  cached = parsed.data;
  return cached;
}

export const env = new Proxy({} as Env, { get: (_t, key: string) => load()[key as keyof Env] });
