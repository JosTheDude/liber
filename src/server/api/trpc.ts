import { getCloudflareContext } from "@opennextjs/cloudflare";
import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import { ZodError, z } from "zod";
import { getOwnerSession } from "~/server/auth";
import { getDb } from "~/server/db";

export const createTRPCContext = async (opts: { headers: Headers }) => {
  return {
    db: getDb(),
    kv: getCloudflareContext().env.CACHE,
    ip: opts.headers.get("cf-connecting-ip") ?? opts.headers.get("x-forwarded-for"),
    ...opts,
  };
};

const t = initTRPC.context<typeof createTRPCContext>().create({
  transformer: superjson,
  errorFormatter({ shape, error }) {
    const zod = error.cause instanceof ZodError ? error.cause : null;
    return {
      ...shape,
      message: zod ? (zod.issues[0]?.message ?? shape.message) : shape.message,
      data: {
        ...shape.data,
        zodError: zod ? z.flattenError(zod) : null,
      },
    };
  },
});

export const createCallerFactory = t.createCallerFactory;
export const createTRPCRouter = t.router;
export const publicProcedure = t.procedure;

export const ownerProcedure = t.procedure.use(async ({ next }) => {
  const session = await getOwnerSession();
  if (!session) throw new TRPCError({ code: "UNAUTHORIZED" });
  return next({ ctx: { session, userId: session.user.id } });
});
