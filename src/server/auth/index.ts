import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { headers } from "next/headers";
import { cache } from "react";
import { env } from "~/env";
import { GOOGLE_SCOPES } from "~/lib/google-scopes";
import { getDb, schema } from "~/server/db";

export { GOOGLE_SCOPES };

function build() {
  return betterAuth({
    baseURL: env.APP_URL,
    secret: env.BETTER_AUTH_SECRET,
    database: drizzleAdapter(getDb(), { provider: "sqlite", schema }),
    socialProviders: {
      google: {
        clientId: env.GOOGLE_CLIENT_ID,
        clientSecret: env.GOOGLE_CLIENT_SECRET,
        scope: GOOGLE_SCOPES,
        accessType: "offline",
        prompt: "select_account consent",
      },
    },
    account: {
      encryptOAuthTokens: true,
      accountLinking: {
        enabled: true,
        // Extra Google accounts (work, school…) are linked as calendar sources.
        allowDifferentEmails: true,
        trustedProviders: ["google"],
      },
    },
    session: { expiresIn: 60 * 60 * 24 * 30, cookieCache: { enabled: true, maxAge: 300 } },
    databaseHooks: {
      user: {
        create: {
          // Liber has exactly one owner. Nobody else can sign up.
          before: async (u) => {
            if (u.email.toLowerCase() !== env.OWNER_EMAIL.toLowerCase()) {
              throw new APIError("FORBIDDEN", { message: "This Liber belongs to someone else." });
            }
          },
        },
      },
    },
    plugins: [nextCookies()],
  });
}

export type Auth = ReturnType<typeof build>;
export const getAuth = cache(build);

export const getSession = cache(async () => getAuth().api.getSession({ headers: await headers() }));

/** Returns the session only if it belongs to the owner. */
export async function getOwnerSession() {
  const s = await getSession();
  if (!s || s.user.email.toLowerCase() !== env.OWNER_EMAIL.toLowerCase()) return null;
  return s;
}
