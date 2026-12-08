import { TRPCError } from "@trpc/server";
import { and, desc, eq, inArray, ne } from "drizzle-orm";
import { z } from "zod";
import {
  activityLog,
  approvals,
  batches,
  files,
  reelComments,
  reelStageData,
  reels,
  schedules,
  topics,
  users,
} from "../../drizzle/schema";
import {
  canDecide,
  canEditStage,
  effectiveStatus,
  mondayOf,
  stageDate,
  stageDef,
  todayStr,
  validateStage,
  type EffectiveStatus,
  type CommentQuestion,
} from "../../shared/stages";
import { router } from "../_core/trpc";
import { assertBrand, memberProcedure, usersByIds, type Access } from "../access";
import { logActivity } from "../activity";
import { db } from "../db";

type StageRow = typeof reelStageData.$inferSelect;

export async function loadBatch(access: Access, batchId: number) {
  const d = await db();
  const b = (await d.select().from(batches).where(eq(batches.id, batchId)).limit(1))[0];
  if (!b) throw new TRPCError({ code: "NOT_FOUND", message: "Batch not found." });
  await assertBrand(access, b.brandId);
  return b;
}

export async function loadReel(access: Access, reelId: number) {
  const d = await db();
  const r = (await d.select().from(reels).where(eq(reels.id, reelId)).limit(1))[0];
  if (!r) throw new TRPCError({ code: "NOT_FOUND", message: "Reel not found." });
  await assertBrand(access, r.brandId);
  const b = (await d.select().from(batches).where(eq(batches.id, r.batchId)).limit(1))[0]!;
  return { reel: r, batch: b };
}

async function stageRows(reelIds: number[]): Promise<StageRow[]> {
  if (reelIds.length === 0) return [];
  const d = await db();
  return d.select().from(reelStageData).where(inArray(reelStageData.reelId, reelIds));
}

async function getStage(reelId: number, stage: number): Promise<StageRow> {
  const d = await db();
  const row = (
    await d
      .select()
      .from(reelStageData)
      .where(and(eq(reelStageData.reelId, reelId), eq(reelStageData.stage, stage)))
      .limit(1)
  )[0];
  if (row) return row;
  await d.insert(reelStageData).values({ reelId, stage, fields: {}, done: false });
  return getStage(reelId, stage);
}

function shotCountOf(rows: StageRow[], reelId: number) {
  const s2 = rows.find(r => r.reelId === reelId && r.stage === 2);
  const list = Array.isArray(s2?.fields?.shotList) ? (s2!.fields!.shotList as unknown[]) : [];
  return list.length;
}

export function summarizeReel(r: typeof reels.$inferSelect, weekStart: string, rows: StageRow[], today = todayStr()) {
  const mine = rows.filter(x => x.reelId === r.id);
  const doneStages = mine.filter(x => x.done).map(x => x.stage);
  const curDone = doneStages.includes(r.currentStage);
  const status = effectiveStatus(r.status as EffectiveStatus, weekStart, r.currentStage, curDone, today);
  return {
    ...r,
    doneStages,
    stepsDone: doneStages.length,
    dueDate: stageDate(weekStart, r.currentStage),
    dueDay: stageDef(r.currentStage).day,
    effectiveStatus: status,
  };
}

/** Creates reels (with research prefilled) from topics. */
export async function createReelsFromTopics(
  access: Access,
  batch: { id: number; brandId: number },
  topicIds: number[],
  blankCount = 0,
) {
  const d = await db();
  const existing = await d.select({ id: reels.id }).from(reels).where(eq(reels.batchId, batch.id));
  const capacity = 7 - existing.length;
  if (topicIds.length + blankCount > capacity) {
    throw new TRPCError({ code: "BAD_REQUEST", message: `This batch only has room for ${capacity} more Reel(s).` });
  }
  const ts = topicIds.length
    ? await d.select().from(topics).where(and(inArray(topics.id, topicIds), eq(topics.brandId, batch.brandId)))
    : [];
  if (ts.length !== topicIds.length) throw new TRPCError({ code: "BAD_REQUEST", message: "Some topics were not found for this brand." });
  let pos = existing.length;
  const created: number[] = [];
  for (const t of ts) {
    const [res] = await d.insert(reels).values({
      batchId: batch.id,
      brandId: batch.brandId,
      topicId: t.id,
      title: t.title.slice(0, 400),
      currentStage: 1,
      assigneeIds: [access.user.id],
      status: "on_track",
      position: pos++,
    });
    const reelId = Number((res as { insertId: number }).insertId);
    created.push(reelId);
    const sources = (t.sources ?? []).map(s => `${s.title}${s.publisher ? ` (${s.publisher})` : ""}\n${s.url}`).join("\n\n");
    await d.insert(reelStageData).values({
      reelId,
      stage: 1,
      fields: {
        topic: t.title,
        sources,
        factCheckNotes: [t.factCheck === "verified" ? "Verified by AI fact-check." : "Needs manual check.", t.factCheckNote ?? ""]
          .filter(Boolean)
          .join(" "),
        whyTrending: t.whyTrending ?? "",
        hook: t.hook ?? "",
        score: t.score,
      },
      done: false,
    });
    await d.update(topics).set({ status: "picked" }).where(eq(topics.id, t.id));
  }
  for (let i = 0; i < blankCount; i++) {
    const [res] = await d.insert(reels).values({
      batchId: batch.id,
      brandId: batch.brandId,
      title: `Untitled Reel ${pos + 1}`,
      currentStage: 1,
      assigneeIds: [access.user.id],
      status: "on_track",
      position: pos++,
    });
    created.push(Number((res as { insertId: number }).insertId));
  }
  return created;
}

async function nextFreeWeek(brandId: number): Promise<string> {
  const d = await db();
  const existing = new Set((await d.select({ w: batches.weekStart }).from(batches).where(eq(batches.brandId, brandId))).map(x => x.w));
  let w = mondayOf(todayStr());
  while (existing.has(w)) {
    const dt = new Date(w + "T00:00:00Z");
    dt.setUTCDate(dt.getUTCDate() + 7);
    w = dt.toISOString().slice(0, 10);
  }
  return w;
}

export async function createBatchRecord(access: Access, brandId: number, weekStart?: string) {
  const d = await db();
  const week = weekStart ? mondayOf(weekStart) : await nextFreeWeek(brandId);
  const dup = await d.select().from(batches).where(and(eq(batches.brandId, brandId), eq(batches.weekStart, week))).limit(1);
  if (dup[0]) throw new TRPCError({ code: "CONFLICT", message: `A batch for the week of ${week} already exists.` });
  const [res] = await d.insert(batches).values({ brandId, weekStart: week });
  const id = Number((res as { insertId: number }).insertId);
  await logActivity(access, { action: `created the batch for the week of ${week}`, entity: "batch", entityId: id, brandId });
  return { id, brandId, weekStart: week };
}

function assertCanEdit(access: Access, stage: number) {
  if (!canEditStage(access.role, stage)) {
    throw new TRPCError({ code: "FORBIDDEN", message: `Your role can't edit the ${stageDef(stage).name} stage.` });
  }
}

const decideInput = z.object({
  reelId: z.number(),
  decision: z.enum(["approved", "changes_requested"]),
  comment: z.string().max(4000).optional(),
});

/** Brand language for stage labels (cached brand lookup). */
async function brandLanguage(access: Access, brandId: number) {
  return (await assertBrand(access, brandId)).language ?? "Kannada";
}

export async function decideReel(access: Access, input: z.infer<typeof decideInput>) {
  if (!canDecide(access.role)) throw new TRPCError({ code: "FORBIDDEN", message: "Only the owner or the client reviewer can approve." });
  const { reel, batch } = await loadReel(access, input.reelId);
  const lang = await brandLanguage(access, reel.brandId);
  if (reel.currentStage !== 6) throw new TRPCError({ code: "BAD_REQUEST", message: "This Reel is not at Captions & Approval." });
  const d = await db();
  const s6 = await getStage(reel.id, 6);
  if (input.decision === "approved") {
    const missing = validateStage(6, s6.fields, { language: lang });
    if (missing.length) throw new TRPCError({ code: "BAD_REQUEST", message: `Can't approve yet — missing: ${missing.join(", ")}` });
    await d.update(reelStageData).set({ done: true, doneBy: access.user.id, doneAt: new Date() }).where(eq(reelStageData.id, s6.id));
    await d.update(reels).set({ currentStage: 7, status: "approved" }).where(eq(reels.id, reel.id));
    await getStage(reel.id, 7);
  } else {
    if (!input.comment?.trim()) throw new TRPCError({ code: "BAD_REQUEST", message: "Add a comment explaining the changes." });
    const s5 = await getStage(reel.id, 5);
    await d.update(reelStageData).set({ done: false, doneBy: null, doneAt: null }).where(eq(reelStageData.id, s5.id));
    // The new cut must be re-checked: keep the captions, clear the review checklist.
    const fields6 = { ...((s6.fields ?? {}) as Record<string, unknown>), checklist: { pronunciation: false, demoAccuracy: false, captions: false } };
    await d.update(reelStageData).set({ done: false, doneBy: null, doneAt: null, fields: fields6 }).where(eq(reelStageData.id, s6.id));
    await d.update(reels).set({ currentStage: 5, status: "changes_requested" }).where(eq(reels.id, reel.id));
  }
  await d.insert(approvals).values({ reelId: reel.id, reviewerId: access.user.id, decision: input.decision, comment: input.comment?.trim() || null });
  if (input.comment?.trim()) {
    await d.insert(reelComments).values({
      reelId: reel.id,
      userId: access.user.id,
      stage: 6,
      body: `${input.decision === "approved" ? "Approved" : "Requested changes"}: ${input.comment.trim()}`,
    });
  }
  await logActivity(access, {
    action: input.decision === "approved" ? `approved “${reel.title}”` : `requested changes on “${reel.title}”`,
    entity: "reel",
    entityId: reel.id,
    reelId: reel.id,
    brandId: batch.brandId,
  });
  return { success: true };
}

export const pipelineRouter = router({
  batches: memberProcedure.input(z.object({ brandId: z.number() })).query(async ({ ctx, input }) => {
    const d = await db();
    // Concurrent reads; if assertBrand rejects, Promise.all rejects and nothing is returned.
    const [, bs, rs, rows] = await Promise.all([
      assertBrand(ctx.access, input.brandId),
      d.select().from(batches).where(eq(batches.brandId, input.brandId)).orderBy(desc(batches.weekStart)),
      d.select().from(reels).where(eq(reels.brandId, input.brandId)),
      d
        .select({ reelId: reelStageData.reelId, stage: reelStageData.stage, done: reelStageData.done })
        .from(reelStageData)
        .innerJoin(reels, eq(reels.id, reelStageData.reelId))
        .where(eq(reels.brandId, input.brandId)),
    ]);
    const doneIds = new Set(rows.filter(r => r.done).map(r => r.reelId + ":" + r.stage));
    const current = mondayOf(todayStr());
    return bs.map(b => {
      const mine = rs.filter(r => r.batchId === b.id);
      const stepsDone = mine.reduce((acc, r) => acc + [1, 2, 3, 4, 5, 6, 7].filter(s => doneIds.has(r.id + ":" + s)).length, 0);
      return { ...b, reelCount: mine.length, stepsDone, totalSteps: mine.length * 7, isCurrent: b.weekStart === current };
    });
  }),

  board: memberProcedure.input(z.object({ batchId: z.number() })).query(async ({ ctx, input }) => {
    const b = await loadBatch(ctx.access, input.batchId);
    const lang = await brandLanguage(ctx.access, b.brandId);
    const d = await db();
    const rs = await d.select().from(reels).where(eq(reels.batchId, b.id)).orderBy(reels.position, reels.id);
    const [rows, people] = await Promise.all([stageRows(rs.map(r => r.id)), usersByIds(rs.flatMap(r => r.assigneeIds ?? []))]);
    const today = todayStr();
    const list = rs.map(r => ({
      ...summarizeReel(r, b.weekStart, rows, today),
      assignees: (r.assigneeIds ?? []).map(id => people.find(p => p.id === id)).filter(Boolean) as typeof people,
      missing: validateStage(r.currentStage, rows.find(x => x.reelId === r.id && x.stage === r.currentStage)?.fields, { language: lang, shotCount: shotCountOf(rows, r.id),
      }),
    }));
    const stepsDone = list.reduce((a, r) => a + r.stepsDone, 0);
    return { batch: b, reels: list, stepsDone, totalSteps: list.length * 7, today };
  }),

  createBatch: memberProcedure
    .input(
      z.object({
        brandId: z.number(),
        weekStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        topicIds: z.array(z.number()).max(7),
        blankCount: z.number().min(0).max(7).default(0),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      if (!["admin", "producer"].includes(ctx.access.role)) throw new TRPCError({ code: "FORBIDDEN", message: "Only admins and producers can create batches." });
      await assertBrand(ctx.access, input.brandId);
      if (input.topicIds.length + input.blankCount < 1) throw new TRPCError({ code: "BAD_REQUEST", message: "Add at least one Reel to the batch." });
      if (input.topicIds.length + input.blankCount > 7) throw new TRPCError({ code: "BAD_REQUEST", message: "A batch holds at most 7 Reels." });
      const batch = await createBatchRecord(ctx.access, input.brandId, input.weekStart);
      await createReelsFromTopics(ctx.access, batch, input.topicIds, input.blankCount);
      return batch;
    }),

  deleteBatch: memberProcedure.input(z.object({ batchId: z.number() })).mutation(async ({ ctx, input }) => {
    if (ctx.access.role !== "admin") throw new TRPCError({ code: "FORBIDDEN", message: "Only admins can delete batches." });
    const b = await loadBatch(ctx.access, input.batchId);
    const d = await db();
    const rs = await d.select().from(reels).where(eq(reels.batchId, b.id));
    const ids = rs.map(r => r.id);
    if (ids.length) {
      await d.delete(reelStageData).where(inArray(reelStageData.reelId, ids));
      await d.delete(reelComments).where(inArray(reelComments.reelId, ids));
      await d.delete(approvals).where(inArray(approvals.reelId, ids));
      await d.delete(schedules).where(inArray(schedules.reelId, ids));
      await d.update(files).set({ reelId: null, stage: null }).where(inArray(files.reelId, ids));
      const tIds = rs.map(r => r.topicId).filter((x): x is number => !!x);
      if (tIds.length) await d.update(topics).set({ status: "backlog" }).where(inArray(topics.id, tIds));
      await d.delete(reels).where(eq(reels.batchId, b.id));
    }
    await d.delete(batches).where(eq(batches.id, b.id));
    await logActivity(ctx.access, { action: `deleted the batch for the week of ${b.weekStart}`, entity: "batch", entityId: b.id, brandId: b.brandId });
    return { success: true };
  }),

  reel: memberProcedure.input(z.object({ id: z.number() })).query(async ({ ctx, input }) => {
    const { reel, batch } = await loadReel(ctx.access, input.id);
    const lang = await brandLanguage(ctx.access, reel.brandId);
    const d = await db();
    const [rows, comments, history, appr, reelFiles, schedRows, people] = await Promise.all([
      stageRows([reel.id]),
      d
        .select({ id: reelComments.id, body: reelComments.body, stage: reelComments.stage, createdAt: reelComments.createdAt, userId: reelComments.userId, userName: users.name, userAvatar: users.avatarUrl })
        .from(reelComments)
        .innerJoin(users, eq(users.id, reelComments.userId))
        .where(eq(reelComments.reelId, reel.id))
        .orderBy(desc(reelComments.createdAt)),
      d
        .select({ id: activityLog.id, action: activityLog.action, createdAt: activityLog.createdAt, userName: users.name, userAvatar: users.avatarUrl })
        .from(activityLog)
        .innerJoin(users, eq(users.id, activityLog.userId))
        .where(eq(activityLog.reelId, reel.id))
        .orderBy(desc(activityLog.createdAt))
        .limit(100),
      d
        .select({ id: approvals.id, decision: approvals.decision, comment: approvals.comment, createdAt: approvals.createdAt, reviewer: users.name })
        .from(approvals)
        .innerJoin(users, eq(users.id, approvals.reviewerId))
        .where(eq(approvals.reelId, reel.id))
        .orderBy(desc(approvals.createdAt)),
      d.select().from(files).where(eq(files.reelId, reel.id)).orderBy(desc(files.createdAt)),
      d.select().from(schedules).where(eq(schedules.reelId, reel.id)).limit(1),
      usersByIds(reel.assigneeIds ?? []),
    ]);
    const sched = schedRows[0] ?? null;
    const stages = [1, 2, 3, 4, 5, 6, 7].map(n => {
      const row = rows.find(r => r.stage === n);
      return {
        stage: n,
        fields: (row?.fields ?? {}) as Record<string, unknown>,
        done: !!row?.done,
        doneAt: row?.doneAt ?? null,
        doneBy: row?.doneBy ?? null,
        dueDate: stageDate(batch.weekStart, n),
        missing: validateStage(n, row?.fields, { language: lang, shotCount: shotCountOf(rows, reel.id) }),
      };
    });
    return {
      reel: { ...summarizeReel(reel, batch.weekStart, rows), assignees: people },
      batch,
      stages,
      comments,
      history,
      approvals: appr,
      files: reelFiles,
      schedule: sched,
      permissions: {
        editableStages: [1, 2, 3, 4, 5, 6, 7].filter(s => canEditStage(ctx.access.role, s)),
        canDecide: canDecide(ctx.access.role),
        canAssign: ["admin", "producer"].includes(ctx.access.role),
        readOnly: ctx.access.role === "client",
      },
    };
  }),

  saveStage: memberProcedure
    .input(z.object({ reelId: z.number(), stage: z.number().min(1).max(7), fields: z.record(z.string(), z.unknown()) }))
    .mutation(async ({ ctx, input }) => {
      assertCanEdit(ctx.access, input.stage);
      const { reel, batch } = await loadReel(ctx.access, input.reelId);
    const lang = await brandLanguage(ctx.access, reel.brandId);
      if (reel.status === "scheduled" && input.stage !== 7) throw new TRPCError({ code: "BAD_REQUEST", message: "This Reel is scheduled. Unschedule it to edit." });
      const d = await db();
      const row = await getStage(reel.id, input.stage);
      const merged = { ...(row.fields ?? {}), ...input.fields };
      const rows = await stageRows([reel.id]);
      const missing = validateStage(input.stage, merged, { language: lang, shotCount: input.stage === 4 ? shotCountOf(rows, reel.id) : undefined });
      await d
        .update(reelStageData)
        .set({ fields: merged, ...(row.done && missing.length ? { done: false, doneBy: null, doneAt: null } : {}) })
        .where(eq(reelStageData.id, row.id));
      if (input.stage === 1 && typeof input.fields.topic === "string" && input.fields.topic.trim()) {
        await d.update(reels).set({ title: input.fields.topic.trim().slice(0, 400) }).where(eq(reels.id, reel.id));
      }
      await logActivity(ctx.access, { action: `updated ${stageDef(input.stage).name} on “${reel.title}”`, entity: "reel", entityId: reel.id, reelId: reel.id, brandId: batch.brandId });
      return { missing };
    }),

  markDone: memberProcedure.input(z.object({ reelId: z.number(), stage: z.number().min(1).max(5) })).mutation(async ({ ctx, input }) => {
    assertCanEdit(ctx.access, input.stage);
    const { reel, batch } = await loadReel(ctx.access, input.reelId);
    const lang = await brandLanguage(ctx.access, reel.brandId);
    const d = await db();
    const rows = await stageRows([reel.id]);
    for (let s = 1; s < input.stage; s++) {
      if (!rows.find(r => r.stage === s && r.done)) throw new TRPCError({ code: "BAD_REQUEST", message: `Finish ${stageDef(s).name} first.` });
    }
    const row = await getStage(reel.id, input.stage);
    const missing = validateStage(input.stage, row.fields, { language: lang, shotCount: shotCountOf(rows, reel.id) });
    if (missing.length) throw new TRPCError({ code: "BAD_REQUEST", message: `Missing: ${missing.join(", ")}` });
    await d.update(reelStageData).set({ done: true, doneBy: ctx.access.user.id, doneAt: new Date() }).where(eq(reelStageData.id, row.id));
    const patch: Partial<typeof reels.$inferInsert> = {};
    if (reel.currentStage === input.stage) patch.currentStage = input.stage + 1;
    if (input.stage === 5 && reel.status === "changes_requested") patch.status = "on_track";
    if (Object.keys(patch).length) await d.update(reels).set(patch).where(eq(reels.id, reel.id));
    if (patch.currentStage) await getStage(reel.id, patch.currentStage);
    await logActivity(ctx.access, {
      action: `completed ${stageDef(input.stage).name} on “${reel.title}”${input.stage === 5 && reel.status === "changes_requested" ? " (changes addressed)" : ""}`,
      entity: "reel",
      entityId: reel.id,
      reelId: reel.id,
      brandId: batch.brandId,
    });
    return { currentStage: patch.currentStage ?? reel.currentStage };
  }),

  reopenStage: memberProcedure.input(z.object({ reelId: z.number(), stage: z.number().min(1).max(5) })).mutation(async ({ ctx, input }) => {
    assertCanEdit(ctx.access, input.stage);
    const { reel, batch } = await loadReel(ctx.access, input.reelId);
    if (reel.status === "scheduled" || reel.status === "approved") throw new TRPCError({ code: "BAD_REQUEST", message: "Approved or scheduled Reels can't be reopened." });
    if (reel.currentStage > input.stage + 1) throw new TRPCError({ code: "BAD_REQUEST", message: "Move the card back to this stage first." });
    const d = await db();
    const row = await getStage(reel.id, input.stage);
    await d.update(reelStageData).set({ done: false, doneBy: null, doneAt: null }).where(eq(reelStageData.id, row.id));
    await d.update(reels).set({ currentStage: input.stage }).where(eq(reels.id, reel.id));
    await logActivity(ctx.access, { action: `reopened ${stageDef(input.stage).name} on “${reel.title}”`, entity: "reel", entityId: reel.id, reelId: reel.id, brandId: batch.brandId });
    return { success: true };
  }),

  move: memberProcedure.input(z.object({ reelId: z.number(), toStage: z.number().min(1).max(7) })).mutation(async ({ ctx, input }) => {
    if (ctx.access.role === "client") throw new TRPCError({ code: "FORBIDDEN", message: "Client reviewers can't move cards." });
    const { reel, batch } = await loadReel(ctx.access, input.reelId);
    const lang = await brandLanguage(ctx.access, reel.brandId);
    if (input.toStage === reel.currentStage) return { success: true };
    const d = await db();
    const rows = await stageRows([reel.id]);
    if (input.toStage > reel.currentStage) {
      assertCanEdit(ctx.access, reel.currentStage);
      for (let s = reel.currentStage; s < input.toStage; s++) {
        if (!rows.find(r => r.stage === s && r.done)) {
          const missing = validateStage(s, rows.find(r => r.stage === s)?.fields, { language: lang, shotCount: shotCountOf(rows, reel.id) });
          const why = s === 6 ? "it needs owner/client approval" : missing.length ? `missing ${missing.join(", ")}` : "mark the stage Done first";
          throw new TRPCError({ code: "BAD_REQUEST", message: `Can't move past ${stageDef(s).name}: ${why}.` });
        }
      }
    } else {
      if (reel.status === "scheduled") throw new TRPCError({ code: "BAD_REQUEST", message: "Unschedule this Reel before moving it back." });
      assertCanEdit(ctx.access, input.toStage);
      // moving back reopens the target stage and everything after it
      const ids = rows.filter(r => r.stage >= input.toStage).map(r => r.id);
      if (ids.length) await d.update(reelStageData).set({ done: false, doneBy: null, doneAt: null }).where(inArray(reelStageData.id, ids));
    }
    const status = input.toStage < 7 && reel.status === "approved" ? "on_track" : reel.status;
    await d.update(reels).set({ currentStage: input.toStage, status }).where(eq(reels.id, reel.id));
    await getStage(reel.id, input.toStage);
    await logActivity(ctx.access, { action: `moved “${reel.title}” to ${stageDef(input.toStage).name}`, entity: "reel", entityId: reel.id, reelId: reel.id, brandId: batch.brandId });
    return { success: true };
  }),

  decide: memberProcedure.input(decideInput).mutation(({ ctx, input }) => decideReel(ctx.access, input)),

  schedule: memberProcedure
    .input(z.object({ reelId: z.number(), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), platforms: z.array(z.string()).min(1, "Pick at least one platform") }))
    .mutation(async ({ ctx, input }) => {
      assertCanEdit(ctx.access, 7);
      const { reel, batch } = await loadReel(ctx.access, input.reelId);
      if (reel.currentStage !== 7) throw new TRPCError({ code: "BAD_REQUEST", message: "Only approved Reels at Schedule & Review can be scheduled." });
      const d = await db();
      const sameDay = await d
        .select({ reelId: schedules.reelId, platforms: schedules.platforms, title: reels.title })
        .from(schedules)
        .innerJoin(reels, eq(reels.id, schedules.reelId))
        .where(and(eq(schedules.brandId, batch.brandId), eq(schedules.date, input.date), ne(schedules.reelId, reel.id)));
      for (const s of sameDay) {
        const clash = s.platforms.filter(p => input.platforms.includes(p));
        if (clash.length) {
          throw new TRPCError({ code: "CONFLICT", message: `“${s.title}” is already scheduled on ${clash.join(", ")} for ${input.date}. One Reel per day per platform.` });
        }
      }
      const row = await getStage(reel.id, 7);
      const fields = { ...(row.fields ?? {}), date: input.date, platforms: input.platforms };
      await d.update(reelStageData).set({ fields, done: true, doneBy: ctx.access.user.id, doneAt: new Date() }).where(eq(reelStageData.id, row.id));
      await d
        .insert(schedules)
        .values({ reelId: reel.id, brandId: batch.brandId, date: input.date, platforms: input.platforms })
        .onDuplicateKeyUpdate({ set: { date: input.date, platforms: input.platforms } });
      await d.update(reels).set({ status: "scheduled" }).where(eq(reels.id, reel.id));
      await logActivity(ctx.access, { action: `scheduled “${reel.title}” for ${input.date} on ${input.platforms.join(", ")}`, entity: "reel", entityId: reel.id, reelId: reel.id, brandId: batch.brandId });
      return { success: true };
    }),

  unschedule: memberProcedure.input(z.object({ reelId: z.number() })).mutation(async ({ ctx, input }) => {
    assertCanEdit(ctx.access, 7);
    const { reel, batch } = await loadReel(ctx.access, input.reelId);
    const d = await db();
    await d.delete(schedules).where(eq(schedules.reelId, reel.id));
    const row = await getStage(reel.id, 7);
    await d.update(reelStageData).set({ done: false, doneBy: null, doneAt: null }).where(eq(reelStageData.id, row.id));
    await d.update(reels).set({ status: "approved" }).where(eq(reels.id, reel.id));
    await logActivity(ctx.access, { action: `unscheduled “${reel.title}”`, entity: "reel", entityId: reel.id, reelId: reel.id, brandId: batch.brandId });
    return { success: true };
  }),

  sendQuestionToBacklog: memberProcedure.input(z.object({ reelId: z.number(), index: z.number().min(0) })).mutation(async ({ ctx, input }) => {
    assertCanEdit(ctx.access, 7);
    const { reel, batch } = await loadReel(ctx.access, input.reelId);
    const d = await db();
    const row = await getStage(reel.id, 7);
    const qs = (Array.isArray(row.fields?.commentQuestions) ? row.fields!.commentQuestions : []) as CommentQuestion[];
    const q = qs[input.index];
    if (!q?.text?.trim()) throw new TRPCError({ code: "BAD_REQUEST", message: "Question not found." });
    if (q.sentToBacklog) throw new TRPCError({ code: "BAD_REQUEST", message: "Already sent to the backlog." });
    const [res] = await d.insert(topics).values({
      brandId: batch.brandId,
      runId: null,
      title: q.text.trim().slice(0, 400),
      whyTrending: `Audience question from the comments on “${reel.title}”.`,
      hook: `You asked: ${q.text.trim()}`,
      sources: [],
      factCheck: "needs_check",
      factCheckNote: "Viewer question — research before scripting.",
      score: 60,
      status: "backlog",
      origin: "comment",
    });
    qs[input.index] = { ...q, sentToBacklog: true };
    await d.update(reelStageData).set({ fields: { ...(row.fields ?? {}), commentQuestions: qs } }).where(eq(reelStageData.id, row.id));
    await logActivity(ctx.access, { action: `sent a comment question from “${reel.title}” to the Trending backlog`, entity: "topic", entityId: Number((res as { insertId: number }).insertId), reelId: reel.id, brandId: batch.brandId });
    return { success: true };
  }),

  setAssignees: memberProcedure.input(z.object({ reelId: z.number(), userIds: z.array(z.number()).max(10) })).mutation(async ({ ctx, input }) => {
    if (!["admin", "producer"].includes(ctx.access.role)) throw new TRPCError({ code: "FORBIDDEN", message: "Only admins and producers can assign people." });
    const { reel, batch } = await loadReel(ctx.access, input.reelId);
    const d = await db();
    await d.update(reels).set({ assigneeIds: input.userIds }).where(eq(reels.id, reel.id));
    const people = await usersByIds(input.userIds);
    await logActivity(ctx.access, { action: `assigned ${people.map(p => p.name).join(", ") || "nobody"} to “${reel.title}”`, entity: "reel", entityId: reel.id, reelId: reel.id, brandId: batch.brandId });
    return { success: true };
  }),

  addComment: memberProcedure.input(z.object({ reelId: z.number(), body: z.string().trim().min(1, "Write a comment").max(4000), stage: z.number().min(1).max(7).optional() })).mutation(async ({ ctx, input }) => {
    const { reel, batch } = await loadReel(ctx.access, input.reelId);
    const d = await db();
    await d.insert(reelComments).values({ reelId: reel.id, userId: ctx.access.user.id, stage: input.stage ?? null, body: input.body });
    await logActivity(ctx.access, { action: `commented on “${reel.title}”`, entity: "reel", entityId: reel.id, reelId: reel.id, brandId: batch.brandId });
    return { success: true };
  }),

  deleteReel: memberProcedure.input(z.object({ reelId: z.number() })).mutation(async ({ ctx, input }) => {
    if (ctx.access.role !== "admin") throw new TRPCError({ code: "FORBIDDEN", message: "Only admins can delete Reels." });
    const { reel, batch } = await loadReel(ctx.access, input.reelId);
    const d = await db();
    await d.delete(reelStageData).where(eq(reelStageData.reelId, reel.id));
    await d.delete(reelComments).where(eq(reelComments.reelId, reel.id));
    await d.delete(approvals).where(eq(approvals.reelId, reel.id));
    await d.delete(schedules).where(eq(schedules.reelId, reel.id));
    await d.update(files).set({ reelId: null, stage: null }).where(eq(files.reelId, reel.id));
    if (reel.topicId) await d.update(topics).set({ status: "backlog" }).where(eq(topics.id, reel.topicId));
    await d.delete(reels).where(eq(reels.id, reel.id));
    await logActivity(ctx.access, { action: `deleted Reel “${reel.title}”`, entity: "reel", entityId: reel.id, brandId: batch.brandId });
    return { success: true };
  }),
});
