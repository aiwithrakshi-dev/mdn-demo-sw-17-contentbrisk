import { UNAUTHED_ERR_MSG } from '@shared/const';
import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import type { TrpcContext } from "./context";
import { clearAuthCache } from "../authCache";

const t = initTRPC.context<TrpcContext>().create({
  transformer: superjson,
});

export const router = t.router;
// Any mutation may change users / memberships / brands — drop cached lookups.
const clearOnMutation = t.middleware(async ({ type, next }) => {
  if (type !== "mutation") return next();
  clearAuthCache();
  try {
    return await next();
  } finally {
    clearAuthCache();
  }
});
export const publicProcedure = t.procedure.use(clearOnMutation);

const requireUser = t.middleware(async opts => {
  const { ctx, next } = opts;

  if (!ctx.user) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: UNAUTHED_ERR_MSG });
  }

  return next({
    ctx: {
      ...ctx,
      user: ctx.user,
    },
  });
});

export const protectedProcedure = publicProcedure.use(requireUser);

