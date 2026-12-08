import { TRPCError } from "@trpc/server";
import { and, eq, inArray, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { batches, brands, niches, reels, topics } from "../../drizzle/schema";
import { brandCompletion } from "../../shared/stages";
import { router } from "../_core/trpc";
import { assertBrand, memberProcedure, requireRole, visibleBrands } from "../access";
import { logActivity } from "../activity";
import { db } from "../db";
import { brandRootFolder } from "../services/library";
import { brandInput } from "./auth";

function normalizeBrand(b: z.infer<typeof brandInput>) {
  const values = {
    name: b.name,
    logoUrl: b.logoUrl ?? null,
    colors: b.colors ?? null,
    fonts: b.fonts ?? null,
    language: b.language ?? null,
    platforms: b.platforms ?? [],
    audience: b.audience?.trim() || null,
    tone: b.tone?.trim() || null,
    description: b.description?.trim() || null,
  };
  return { ...values, profileComplete: brandCompletion(values).percent };
}

export const brandsRouter = router({
  list: memberProcedure.query(async ({ ctx }) => {
    const d = await db();
    const list = await visibleBrands(ctx.access);
    const ids = list.map(b => b.id);
    if (ids.length === 0) return [];
    const [nicheCounts, activeReels] = await Promise.all([
      d
        .select({ brandId: niches.brandId, n: sql<number>`count(*)` })
        .from(niches)
        .where(inArray(niches.brandId, ids))
        .groupBy(niches.brandId),
      d
        .select({ brandId: reels.brandId, n: sql<number>`count(*)` })
        .from(reels)
        .where(and(inArray(reels.brandId, ids), ne(reels.status, "scheduled")))
        .groupBy(reels.brandId),
    ]);
    return list.map(b => ({
      ...b,
      completion: brandCompletion(b),
      nicheCount: Number(nicheCounts.find(n => n.brandId === b.id)?.n ?? 0),
      activeReels: Number(activeReels.find(n => n.brandId === b.id)?.n ?? 0),
    }));
  }),

  get: memberProcedure.input(z.object({ id: z.number() })).query(async ({ ctx, input }) => {
    const b = await assertBrand(ctx.access, input.id);
    const d = await db();
    const ns = await d.select().from(niches).where(eq(niches.brandId, b.id)).orderBy(niches.id);
    return { ...b, completion: brandCompletion(b), niches: ns };
  }),

  create: memberProcedure.input(brandInput).mutation(async ({ ctx, input }) => {
    requireRole(ctx.access, "admin");
    const d = await db();
    const [res] = await d.insert(brands).values({ workspaceId: ctx.access.workspaceId, ...normalizeBrand(input) });
    const id = Number((res as { insertId: number }).insertId);
    await brandRootFolder(id);
    await logActivity(ctx.access, { action: `created brand “${input.name}”`, entity: "brand", entityId: id, brandId: id });
    return { id };
  }),

  update: memberProcedure.input(brandInput.extend({ id: z.number() })).mutation(async ({ ctx, input }) => {
    requireRole(ctx.access, "admin");
    await assertBrand(ctx.access, input.id);
    const d = await db();
    const { id, ...rest } = input;
    const values = normalizeBrand(rest);
    await d.update(brands).set(values).where(eq(brands.id, id));
    await logActivity(ctx.access, { action: `updated brand “${input.name}” (profile ${values.profileComplete}%)`, entity: "brand", entityId: id, brandId: id });
    return { id, profileComplete: values.profileComplete };
  }),

  delete: memberProcedure.input(z.object({ id: z.number() })).mutation(async ({ ctx, input }) => {
    requireRole(ctx.access, "admin");
    const b = await assertBrand(ctx.access, input.id);
    const d = await db();
    const hasBatches = await d.select({ id: batches.id }).from(batches).where(eq(batches.brandId, b.id)).limit(1);
    if (hasBatches[0]) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "This brand has pipeline batches. Delete its batches first." });
    }
    await d.delete(niches).where(eq(niches.brandId, b.id));
    await d.delete(topics).where(eq(topics.brandId, b.id));
    await d.delete(brands).where(eq(brands.id, b.id));
    await logActivity(ctx.access, { action: `deleted brand “${b.name}”`, entity: "brand", entityId: b.id });
    return { success: true };
  }),

  niches: router({
    list: memberProcedure.input(z.object({ brandId: z.number() })).query(async ({ ctx, input }) => {
      await assertBrand(ctx.access, input.brandId);
      const d = await db();
      return d.select().from(niches).where(eq(niches.brandId, input.brandId)).orderBy(niches.id);
    }),
    create: memberProcedure
      .input(z.object({ brandId: z.number(), name: z.string().trim().min(2, "Niche name is required").max(160), instructions: z.string().max(4000).optional() }))
      .mutation(async ({ ctx, input }) => {
        requireRole(ctx.access, "admin");
        await assertBrand(ctx.access, input.brandId);
        const d = await db();
        const [res] = await d.insert(niches).values({ brandId: input.brandId, name: input.name, instructions: input.instructions || null });
        const id = Number((res as { insertId: number }).insertId);
        await logActivity(ctx.access, { action: `added niche “${input.name}”`, entity: "niche", entityId: id, brandId: input.brandId });
        return { id };
      }),
    update: memberProcedure
      .input(z.object({ id: z.number(), name: z.string().trim().min(2, "Niche name is required").max(160), instructions: z.string().max(4000).optional() }))
      .mutation(async ({ ctx, input }) => {
        requireRole(ctx.access, "admin");
        const d = await db();
        const n = (await d.select().from(niches).where(eq(niches.id, input.id)).limit(1))[0];
        if (!n) throw new TRPCError({ code: "NOT_FOUND", message: "Niche not found." });
        await assertBrand(ctx.access, n.brandId);
        await d.update(niches).set({ name: input.name, instructions: input.instructions || null }).where(eq(niches.id, input.id));
        await logActivity(ctx.access, { action: `updated niche “${input.name}”`, entity: "niche", entityId: n.id, brandId: n.brandId });
        return { success: true };
      }),
    delete: memberProcedure.input(z.object({ id: z.number() })).mutation(async ({ ctx, input }) => {
      requireRole(ctx.access, "admin");
      const d = await db();
      const n = (await d.select().from(niches).where(eq(niches.id, input.id)).limit(1))[0];
      if (!n) throw new TRPCError({ code: "NOT_FOUND", message: "Niche not found." });
      await assertBrand(ctx.access, n.brandId);
      await d.delete(niches).where(eq(niches.id, input.id));
      await logActivity(ctx.access, { action: `deleted niche “${n.name}”`, entity: "niche", entityId: n.id, brandId: n.brandId });
      return { success: true };
    }),
  }),
});
