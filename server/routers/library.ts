import { TRPCError } from "@trpc/server";
import { and, desc, eq, inArray, like, type SQL } from "drizzle-orm";
import { z } from "zod";
import { batches, brands, files, folders, reels } from "../../drizzle/schema";
import { FILE_TYPES } from "../../shared/stages";
import { router } from "../_core/trpc";
import { assertBrand, memberProcedure, visibleBrandIds, type Access } from "../access";
import { logActivity } from "../activity";
import { db } from "../db";
import { brandRootFolder } from "../services/library";

function assertWriter(access: Access) {
  if (access.role === "client") throw new TRPCError({ code: "FORBIDDEN", message: "Client reviewers have read-only Library access." });
}

async function loadFolder(access: Access, id: number) {
  const d = await db();
  const f = (await d.select().from(folders).where(eq(folders.id, id)).limit(1))[0];
  if (!f) throw new TRPCError({ code: "NOT_FOUND", message: "Folder not found." });
  await assertBrand(access, f.brandId);
  return f;
}

async function loadFile(access: Access, id: number) {
  const d = await db();
  const f = (await d.select().from(files).where(eq(files.id, id)).limit(1))[0];
  if (!f) throw new TRPCError({ code: "NOT_FOUND", message: "File not found." });
  await assertBrand(access, f.brandId);
  return f;
}

async function descendantIds(brandId: number, rootId: number): Promise<number[]> {
  const d = await db();
  const all = await d.select({ id: folders.id, parentId: folders.parentId }).from(folders).where(eq(folders.brandId, brandId));
  const out: number[] = [rootId];
  for (let i = 0; i < out.length; i++) for (const f of all) if (f.parentId === out[i]) out.push(f.id);
  return out;
}

async function decorate(list: (typeof files.$inferSelect)[]) {
  const reelIds = Array.from(new Set(list.map(f => f.reelId).filter((x): x is number => !!x)));
  const d = await db();
  const rs = reelIds.length ? await d.select({ id: reels.id, title: reels.title, batchId: reels.batchId }).from(reels).where(inArray(reels.id, reelIds)) : [];
  const brandIds = Array.from(new Set(list.map(f => f.brandId)));
  const bs = brandIds.length ? await d.select({ id: brands.id, name: brands.name }).from(brands).where(inArray(brands.id, brandIds)) : [];
  return list.map(f => ({ ...f, reel: rs.find(r => r.id === f.reelId) ?? null, brandName: bs.find(b => b.id === f.brandId)?.name ?? "" }));
}

export const libraryRouter = router({
  folders: memberProcedure.input(z.object({ brandId: z.number() })).query(async ({ ctx, input }) => {
    await assertBrand(ctx.access, input.brandId);
    const root = await brandRootFolder(input.brandId);
    const d = await db();
    const list = await d.select().from(folders).where(eq(folders.brandId, input.brandId)).orderBy(folders.name);
    return { rootId: root, folders: list };
  }),

  list: memberProcedure
    .input(
      z.object({
        brandId: z.number().nullable(),
        folderId: z.number().nullable(),
        search: z.string().max(200).optional(),
        type: z.enum(FILE_TYPES).nullable().optional(),
        reelId: z.number().nullable().optional(),
      }),
    )
    .query(async ({ ctx, input }) => {
      const d = await db();
      const filtering = !!(input.search?.trim() || input.type || input.reelId || input.brandId === null);
      const allowed = await visibleBrandIds(ctx.access);
      if (input.brandId !== null && !allowed.includes(input.brandId)) throw new TRPCError({ code: "NOT_FOUND", message: "Brand not accessible." });
      if (allowed.length === 0) return { mode: "search" as const, folders: [], files: [] };

      if (filtering) {
        const conds: SQL[] = [inArray(files.brandId, input.brandId === null ? allowed : [input.brandId])];
        if (input.type) conds.push(eq(files.type, input.type));
        if (input.reelId) conds.push(eq(files.reelId, input.reelId));
        const q = input.search?.trim();
        const fileRows = await d
          .select()
          .from(files)
          .where(and(...conds, ...(q ? [like(files.name, `%${q}%`)] : [])))
          .orderBy(desc(files.createdAt))
          .limit(300);
        const folderRows =
          q && !input.type && !input.reelId
            ? await d
                .select()
                .from(folders)
                .where(and(inArray(folders.brandId, input.brandId === null ? allowed : [input.brandId]), like(folders.name, `%${q}%`)))
                .limit(100)
            : [];
        return { mode: "search" as const, folders: folderRows, files: await decorate(fileRows) };
      }

      const brandId = input.brandId!;
      const folderId = input.folderId ?? (await brandRootFolder(brandId));
      const f = await loadFolder(ctx.access, folderId);
      if (f.brandId !== brandId) throw new TRPCError({ code: "BAD_REQUEST", message: "Folder belongs to another brand." });
      const sub = await d.select().from(folders).where(and(eq(folders.brandId, brandId), eq(folders.parentId, folderId))).orderBy(folders.name);
      const fileRows = await d.select().from(files).where(eq(files.folderId, folderId)).orderBy(desc(files.createdAt));
      return { mode: "folder" as const, folderId, folders: sub, files: await decorate(fileRows) };
    }),

  reels: memberProcedure.input(z.object({ brandId: z.number().nullable() })).query(async ({ ctx, input }) => {
    const d = await db();
    const allowed = await visibleBrandIds(ctx.access);
    const ids = input.brandId === null ? allowed : allowed.filter(x => x === input.brandId);
    if (!ids.length) return [];
    return d
      .select({ id: reels.id, title: reels.title, weekStart: batches.weekStart })
      .from(reels)
      .innerJoin(batches, eq(batches.id, reels.batchId))
      .where(inArray(reels.brandId, ids))
      .orderBy(desc(batches.weekStart), reels.position);
  }),

  createFolder: memberProcedure
    .input(z.object({ brandId: z.number(), parentId: z.number().nullable(), name: z.string().trim().min(1, "Folder name is required").max(200) }))
    .mutation(async ({ ctx, input }) => {
      assertWriter(ctx.access);
      await assertBrand(ctx.access, input.brandId);
      const parentId = input.parentId ?? (await brandRootFolder(input.brandId));
      const parent = await loadFolder(ctx.access, parentId);
      if (parent.brandId !== input.brandId) throw new TRPCError({ code: "BAD_REQUEST", message: "Parent folder belongs to another brand." });
      const d = await db();
      const dup = await d.select().from(folders).where(and(eq(folders.parentId, parentId), eq(folders.name, input.name))).limit(1);
      if (dup[0]) throw new TRPCError({ code: "CONFLICT", message: "A folder with this name already exists here." });
      const [res] = await d.insert(folders).values({ brandId: input.brandId, parentId, name: input.name });
      const id = Number((res as { insertId: number }).insertId);
      await logActivity(ctx.access, { action: `created folder “${input.name}”`, entity: "folder", entityId: id, brandId: input.brandId });
      return { id };
    }),

  renameFolder: memberProcedure.input(z.object({ id: z.number(), name: z.string().trim().min(1, "Folder name is required").max(200) })).mutation(async ({ ctx, input }) => {
    assertWriter(ctx.access);
    const f = await loadFolder(ctx.access, input.id);
    if (f.parentId === null) throw new TRPCError({ code: "BAD_REQUEST", message: "The brand root folder can't be renamed." });
    const d = await db();
    await d.update(folders).set({ name: input.name }).where(eq(folders.id, f.id));
    await logActivity(ctx.access, { action: `renamed folder “${f.name}” to “${input.name}”`, entity: "folder", entityId: f.id, brandId: f.brandId });
    return { success: true };
  }),

  moveFolder: memberProcedure.input(z.object({ id: z.number(), parentId: z.number() })).mutation(async ({ ctx, input }) => {
    assertWriter(ctx.access);
    const f = await loadFolder(ctx.access, input.id);
    if (f.parentId === null) throw new TRPCError({ code: "BAD_REQUEST", message: "The brand root folder can't be moved." });
    const target = await loadFolder(ctx.access, input.parentId);
    if (target.brandId !== f.brandId) throw new TRPCError({ code: "BAD_REQUEST", message: "Folders can only move within the same brand." });
    const desc = await descendantIds(f.brandId, f.id);
    if (desc.includes(target.id)) throw new TRPCError({ code: "BAD_REQUEST", message: "A folder can't be moved into itself." });
    const d = await db();
    await d.update(folders).set({ parentId: target.id }).where(eq(folders.id, f.id));
    await logActivity(ctx.access, { action: `moved folder “${f.name}” into “${target.name}”`, entity: "folder", entityId: f.id, brandId: f.brandId });
    return { success: true };
  }),

  deleteFolder: memberProcedure.input(z.object({ id: z.number() })).mutation(async ({ ctx, input }) => {
    assertWriter(ctx.access);
    const f = await loadFolder(ctx.access, input.id);
    if (f.parentId === null) throw new TRPCError({ code: "BAD_REQUEST", message: "The brand root folder can't be deleted." });
    const ids = await descendantIds(f.brandId, f.id);
    const d = await db();
    const removed = await d.select({ id: files.id }).from(files).where(inArray(files.folderId, ids));
    await d.delete(files).where(inArray(files.folderId, ids));
    await d.delete(folders).where(inArray(folders.id, ids));
    await logActivity(ctx.access, { action: `deleted folder “${f.name}” (${removed.length} file(s))`, entity: "folder", entityId: f.id, brandId: f.brandId });
    return { success: true };
  }),

  renameFile: memberProcedure.input(z.object({ id: z.number(), name: z.string().trim().min(1, "File name is required").max(250) })).mutation(async ({ ctx, input }) => {
    assertWriter(ctx.access);
    const f = await loadFile(ctx.access, input.id);
    const d = await db();
    await d.update(files).set({ name: input.name }).where(eq(files.id, f.id));
    await logActivity(ctx.access, { action: `renamed file “${f.name}” to “${input.name}”`, entity: "file", entityId: f.id, brandId: f.brandId, reelId: f.reelId });
    return { success: true };
  }),

  moveFile: memberProcedure.input(z.object({ id: z.number(), folderId: z.number() })).mutation(async ({ ctx, input }) => {
    assertWriter(ctx.access);
    const f = await loadFile(ctx.access, input.id);
    const target = await loadFolder(ctx.access, input.folderId);
    if (target.brandId !== f.brandId) throw new TRPCError({ code: "BAD_REQUEST", message: "Files can only move within the same brand." });
    const d = await db();
    await d.update(files).set({ folderId: target.id }).where(eq(files.id, f.id));
    await logActivity(ctx.access, { action: `moved “${f.name}” to “${target.name}”`, entity: "file", entityId: f.id, brandId: f.brandId, reelId: f.reelId });
    return { success: true };
  }),

  deleteFile: memberProcedure.input(z.object({ id: z.number() })).mutation(async ({ ctx, input }) => {
    assertWriter(ctx.access);
    const f = await loadFile(ctx.access, input.id);
    const d = await db();
    await d.delete(files).where(eq(files.id, f.id));
    await logActivity(ctx.access, { action: `deleted file “${f.name}”`, entity: "file", entityId: f.id, brandId: f.brandId, reelId: f.reelId });
    return { success: true };
  }),

  folderPath: memberProcedure.input(z.object({ id: z.number() })).query(async ({ ctx, input }) => {
    const f = await loadFolder(ctx.access, input.id);
    const d = await db();
    const all = await d.select().from(folders).where(eq(folders.brandId, f.brandId));
    const path: typeof all = [];
    let cur: (typeof all)[number] | undefined = f;
    while (cur) {
      path.unshift(cur);
      cur = cur.parentId ? all.find(x => x.id === cur!.parentId) : undefined;
    }
    return path;
  }),
});

