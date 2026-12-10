import "server-only";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { drizzle } from "drizzle-orm/d1";
import { cache } from "react";
import * as schema from "./schema";

export const createDb = (d1: D1Database) => drizzle(d1, { schema });
export type DB = ReturnType<typeof createDb>;

/** One Drizzle instance per request (bindings only exist inside a request on Workers). */
export const getDb = cache((): DB => createDb(getCloudflareContext().env.DB));

export const getKv = (): KVNamespace => getCloudflareContext().env.CACHE;

/** Run work after the response is sent. */
export function after(promise: Promise<unknown>) {
  try {
    getCloudflareContext().ctx.waitUntil(promise);
  } catch {
    void promise;
  }
}

export { schema };
