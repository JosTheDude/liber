import { ownerRouter } from "~/server/api/routers/owner";
import { publicRouter } from "~/server/api/routers/public";
import { createCallerFactory, createTRPCRouter } from "~/server/api/trpc";

export const appRouter = createTRPCRouter({
  public: publicRouter,
  owner: ownerRouter,
});

export type AppRouter = typeof appRouter;
export const createCaller = createCallerFactory(appRouter);
