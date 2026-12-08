import { and, desc, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import { activityLog, batches, reelStageData, reels, topics, trendRuns, users } from "../../drizzle/schema";
import { ROLE_STAGES, mondayOf, stageDef, todayStr, weekdayIndex } from "../../shared/stages";
import { router } from "../_core/trpc";
import { assertBrand, memberProcedure } from "../access";
import { db } from "../db";
import { summarizeReel } from "./pipeline";

export const dashboardRouter = router({
  summary: memberProcedure.input(z.object({ brandId: z.number() })).query(async ({ ctx, input }) => {
    const d = await db();
    const today = todayStr();
    const todayStage = weekdayIndex(today);
    const thisWeek = mondayOf(today);
    const brandId = input.brandId;

    // The database is remote, so independent reads run concurrently. Access is
    // still enforced: if assertBrand rejects, Promise.all rejects and nothing is returned.
    const [brand, allBatches, allReels, rows, backlogRows, activity, lastRuns] = await Promise.all([
      assertBrand(ctx.access, brandId),
      d.select().from(batches).where(eq(batches.brandId, brandId)).orderBy(desc(batches.weekStart)),
      d.select().from(reels).where(eq(reels.brandId, brandId)),
      d
        .select({ row: reelStageData })
        .from(reelStageData)
        .innerJoin(reels, eq(reels.id, reelStageData.reelId))
        .where(eq(reels.brandId, brandId))
        .then(r => r.map(x => x.row)),
      d
        .select({ n: sql<number>`count(*)` })
        .from(topics)
        .where(and(eq(topics.brandId, brandId), eq(topics.status, "backlog"))),
      d
        .select({ id: activityLog.id, action: activityLog.action, entity: activityLog.entity, reelId: activityLog.reelId, createdAt: activityLog.createdAt, userName: users.name, userAvatar: users.avatarUrl })
        .from(activityLog)
        .innerJoin(users, eq(users.id, activityLog.userId))
        .where(and(eq(activityLog.workspaceId, ctx.access.workspaceId), or(eq(activityLog.brandId, brandId), isNull(activityLog.brandId))))
        .orderBy(desc(activityLog.createdAt))
        .limit(15),
      d
        .select()
        .from(trendRuns)
        .where(and(eq(trendRuns.brandId, brandId), eq(trendRuns.status, "done")))
        .orderBy(desc(trendRuns.createdAt))
        .limit(1),
    ]);
    const lastRun = lastRuns[0];
    const latestTrendsP = lastRun
      ? d.select().from(topics).where(and(eq(topics.runId, lastRun.id), ne(topics.status, "picked"))).orderBy(desc(topics.score)).limit(5)
      : Promise.resolve([]);

    const current = allBatches.find(b => b.weekStart === thisWeek) ?? null;
    const summarized = allReels.filter(r => allBatches.some(x => x.id === r.batchId)).map(r => {
      const b = allBatches.find(x => x.id === r.batchId)!;
      return { ...summarizeReel(r, b.weekStart, rows, today), weekStart: b.weekStart };
    });
    const weekReels = current ? summarized.filter(r => r.batchId === current.id) : [];
    const stepsDone = weekReels.reduce((a, r) => a + r.stepsDone, 0);

    const stages = [1, 2, 3, 4, 5, 6, 7].map(n => ({
      stage: n,
      name: stageDef(n).name,
      day: stageDef(n).day,
      atStage: weekReels.filter(r => r.currentStage === n && r.effectiveStatus !== "scheduled").length,
      done: weekReels.filter(r => r.doneStages.includes(n)).length,
    }));

    const myStages = ROLE_STAGES[ctx.access.role];
    const active = summarized.filter(r => r.effectiveStatus !== "scheduled");
    const tasks = active
      .filter(r => myStages.includes(r.currentStage) && !r.doneStages.includes(r.currentStage))
      .filter(r => ctx.access.role === "admin" || ctx.access.role === "client" || (r.assigneeIds ?? []).includes(ctx.access.user.id) || myStages.includes(r.currentStage))
      .map(r => ({
        id: r.id,
        title: r.title,
        stage: r.currentStage,
        stageName: stageDef(r.currentStage).name,
        dueDate: r.dueDate,
        status: r.effectiveStatus,
        dueToday: r.dueDate === today,
        overdue: r.effectiveStatus === "overdue",
        assignedToMe: (r.assigneeIds ?? []).includes(ctx.access.user.id),
      }))
      .sort((a, b) => (a.dueDate < b.dueDate ? -1 : a.dueDate > b.dueDate ? 1 : a.stage - b.stage))
      .slice(0, 12);

    const backlog = backlogRows[0];
    const latestTrends = await latestTrendsP;

    return {
      today,
      todayStage,
      brand: { id: brand.id, name: brand.name, profileComplete: brand.profileComplete },
      batch: current,
      latestBatch: allBatches[0] ?? null,
      stats: {
        reelsThisWeek: weekReels.length,
        stepsDone,
        totalSteps: weekReels.length * 7,
        awaitingApproval: active.filter(r => r.currentStage === 6).length,
        overdue: active.filter(r => r.effectiveStatus === "overdue").length,
        backlog: Number(backlog?.n ?? 0),
      },
      stages,
      tasks,
      activity,
      latestTrends,
      lastRunAt: lastRun?.createdAt ?? null,
    };
  }),
});
