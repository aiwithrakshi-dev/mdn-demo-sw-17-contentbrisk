import { TRPCError } from "@trpc/server";
import { and, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { batches, niches, reels, topics, trendRuns, users } from "../../drizzle/schema";
import { router } from "../_core/trpc";
import { assertBrand, memberProcedure, requireRole } from "../access";
import { logActivity } from "../activity";
import { db } from "../db";
import { failStaleRuns, runTrendResearch } from "../services/trends";
import { createBatchRecord, createReelsFromTopics, loadBatch } from "./pipeline";

export const trendingRouter = router({
  runs: memberProcedure.input(z.object({ brandId: z.number() })).query(async ({ ctx, input }) => {
    await assertBrand(ctx.access, input.brandId);
    await failStaleRuns();
    const d = await db();
    return d
      .select({
        id: trendRuns.id,
        status: trendRuns.status,
        progress: trendRuns.progress,
        message: trendRuns.message,
        provider: trendRuns.provider,
        sourceCount: trendRuns.sourceCount,
        topicCount: trendRuns.topicCount,
        createdAt: trendRuns.createdAt,
        finishedAt: trendRuns.finishedAt,
        nicheId: trendRuns.nicheId,
        nicheName: niches.name,
        createdByName: users.name,
      })
      .from(trendRuns)
      .leftJoin(niches, eq(niches.id, trendRuns.nicheId))
      .leftJoin(users, eq(users.id, trendRuns.createdBy))
      .where(eq(trendRuns.brandId, input.brandId))
      .orderBy(desc(trendRuns.createdAt))
      .limit(50);
  }),

  run: memberProcedure.input(z.object({ runId: z.number() })).query(async ({ ctx, input }) => {
    const d = await db();
    const r = (await d.select().from(trendRuns).where(eq(trendRuns.id, input.runId)).limit(1))[0];
    if (!r) throw new TRPCError({ code: "NOT_FOUND", message: "Run not found." });
    await assertBrand(ctx.access, r.brandId);
    return r;
  }),

  start: memberProcedure.input(z.object({ brandId: z.number(), nicheId: z.number() })).mutation(async ({ ctx, input }) => {
    requireRole(ctx.access, "admin", "producer");
    const brand = await assertBrand(ctx.access, input.brandId);
    if (brand.profileComplete < 100) {
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Complete the brand profile (100%) before running Trending." });
    }
    const d = await db();
    const niche = (await d.select().from(niches).where(and(eq(niches.id, input.nicheId), eq(niches.brandId, brand.id))).limit(1))[0];
    if (!niche) throw new TRPCError({ code: "BAD_REQUEST", message: "Pick a niche for this brand." });
    await failStaleRuns();
    const active = await d
      .select({ id: trendRuns.id })
      .from(trendRuns)
      .where(and(eq(trendRuns.brandId, brand.id), inArray(trendRuns.status, ["searching", "finding", "fact_checking"])))
      .limit(1);
    if (active[0]) throw new TRPCError({ code: "CONFLICT", message: "A research run is already in progress for this brand." });
    const [res] = await d.insert(trendRuns).values({
      brandId: brand.id,
      nicheId: niche.id,
      status: "searching",
      progress: 1,
      message: "Starting…",
      createdBy: ctx.access.user.id,
    });
    const runId = Number((res as { insertId: number }).insertId);
    await logActivity(ctx.access, { action: `started trend research for “${niche.name}”`, entity: "trend_run", entityId: runId, brandId: brand.id });
    void runTrendResearch(runId, ctx.access.workspaceId);
    return { runId };
  }),

  topics: memberProcedure
    .input(z.object({ brandId: z.number(), runId: z.number().nullable().optional(), view: z.enum(["run", "backlog"]) }))
    .query(async ({ ctx, input }) => {
      await assertBrand(ctx.access, input.brandId);
      const d = await db();
      if (input.view === "backlog") {
        return d
          .select()
          .from(topics)
          .where(and(eq(topics.brandId, input.brandId), eq(topics.status, "backlog")))
          .orderBy(desc(topics.score));
      }
      if (!input.runId) return [];
      return d
        .select()
        .from(topics)
        .where(and(eq(topics.brandId, input.brandId), eq(topics.runId, input.runId)))
        .orderBy(desc(topics.score));
    }),

  /** Batches for this brand that still have room. */
  openBatches: memberProcedure.input(z.object({ brandId: z.number() })).query(async ({ ctx, input }) => {
    await assertBrand(ctx.access, input.brandId);
    const d = await db();
    const bs = await d.select().from(batches).where(eq(batches.brandId, input.brandId)).orderBy(desc(batches.weekStart));
    const rs = bs.length ? await d.select({ batchId: reels.batchId }).from(reels).where(inArray(reels.batchId, bs.map(b => b.id))) : [];
    return bs
      .map(b => ({ ...b, reelCount: rs.filter(r => r.batchId === b.id).length }))
      .filter(b => b.reelCount < 7);
  }),

  sendToPipeline: memberProcedure
    .input(z.object({ brandId: z.number(), runId: z.number(), topicIds: z.array(z.number()).length(7, "Pick exactly 7 topics") }))
    .mutation(async ({ ctx, input }) => {
      requireRole(ctx.access, "admin", "producer");
      await assertBrand(ctx.access, input.brandId);
      const d = await db();
      const runTopics = await d.select().from(topics).where(and(eq(topics.runId, input.runId), eq(topics.brandId, input.brandId)));
      const picked = runTopics.filter(t => input.topicIds.includes(t.id));
      if (picked.length !== 7 || picked.some(t => t.status === "picked")) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Pick 7 topics from this run that are not already in the pipeline." });
      }
      const batch = await createBatchRecord(ctx.access, input.brandId);
      await createReelsFromTopics(ctx.access, batch, input.topicIds);
      const rest = runTopics.filter(t => !input.topicIds.includes(t.id) && t.status === "new").map(t => t.id);
      if (rest.length) await d.update(topics).set({ status: "backlog" }).where(inArray(topics.id, rest));
      await logActivity(ctx.access, {
        action: `sent 7 topics to the pipeline (week of ${batch.weekStart}); ${rest.length} moved to backlog`,
        entity: "batch",
        entityId: batch.id,
        brandId: input.brandId,
      });
      return { batchId: batch.id, weekStart: batch.weekStart, backlogged: rest.length };
    }),

  sendBacklog: memberProcedure
    .input(
      z.object({
        brandId: z.number(),
        topicIds: z.array(z.number()).min(1, "Select at least one topic").max(7),
        batchId: z.number().nullable(),
        weekStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      requireRole(ctx.access, "admin", "producer");
      await assertBrand(ctx.access, input.brandId);
      const d = await db();
      const ts = await d.select().from(topics).where(and(inArray(topics.id, input.topicIds), eq(topics.brandId, input.brandId)));
      if (ts.length !== input.topicIds.length || ts.some(t => t.status === "picked")) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Some topics are already in the pipeline." });
      }
      const batch = input.batchId ? await loadBatch(ctx.access, input.batchId) : await createBatchRecord(ctx.access, input.brandId, input.weekStart);
      if (batch.brandId !== input.brandId) throw new TRPCError({ code: "BAD_REQUEST", message: "Batch belongs to another brand." });
      await createReelsFromTopics(ctx.access, batch, input.topicIds);
      await logActivity(ctx.access, { action: `sent ${input.topicIds.length} backlog topic(s) to the week of ${batch.weekStart}`, entity: "batch", entityId: batch.id, brandId: input.brandId });
      return { batchId: batch.id, weekStart: batch.weekStart };
    }),

  backlogTopic: memberProcedure.input(z.object({ topicId: z.number() })).mutation(async ({ ctx, input }) => {
    requireRole(ctx.access, "admin", "producer");
    const d = await db();
    const t = (await d.select().from(topics).where(eq(topics.id, input.topicId)).limit(1))[0];
    if (!t) throw new TRPCError({ code: "NOT_FOUND", message: "Topic not found." });
    await assertBrand(ctx.access, t.brandId);
    if (t.status === "picked") throw new TRPCError({ code: "BAD_REQUEST", message: "Topic is already in the pipeline." });
    await d.update(topics).set({ status: "backlog" }).where(eq(topics.id, t.id));
    return { success: true };
  }),

  deleteTopic: memberProcedure.input(z.object({ topicId: z.number() })).mutation(async ({ ctx, input }) => {
    requireRole(ctx.access, "admin", "producer");
    const d = await db();
    const t = (await d.select().from(topics).where(eq(topics.id, input.topicId)).limit(1))[0];
    if (!t) throw new TRPCError({ code: "NOT_FOUND", message: "Topic not found." });
    await assertBrand(ctx.access, t.brandId);
    if (t.status === "picked") throw new TRPCError({ code: "BAD_REQUEST", message: "Topics in the pipeline can't be deleted." });
    await d.delete(topics).where(eq(topics.id, t.id));
    await logActivity(ctx.access, { action: `removed topic “${t.title}” from the backlog`, entity: "topic", entityId: t.id, brandId: t.brandId });
    return { success: true };
  }),
});
