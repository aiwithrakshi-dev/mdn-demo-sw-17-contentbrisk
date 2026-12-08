import express, { type Express, type Request, type Response } from "express";
import { and, eq } from "drizzle-orm";
import { batches, files, folders, reels } from "../drizzle/schema";
import { MAX_FILE_BYTES, canEditStage, classifyFile } from "../shared/stages";
import { assertBrand, resolveAccess } from "./access";
import { logActivity } from "./activity";
import { authenticateRequest } from "./auth";
import { db } from "./db";
import { brandRootFolder, ensureFolderPath, reelStageFolder } from "./services/library";
import { storagePut } from "./storage";

function fail(res: Response, status: number, message: string) {
  res.status(status).json({ error: message });
}

const safeName = (s: string) => s.replace(/[^\w.\-]+/g, "_").slice(-120) || "file";

export function registerUploadRoutes(app: Express) {
  app.post(
    "/api/files/upload",
    express.raw({ type: () => true, limit: MAX_FILE_BYTES }),
    async (req: Request, res: Response) => {
      try {
        const user = await authenticateRequest(req);
        if (!user) return fail(res, 401, "Please log in again.");
        const name = String(req.query.name ?? "").trim();
        const mime = String(req.headers["content-type"] ?? "application/octet-stream");
        const purpose = String(req.query.purpose ?? "library");
        const body = req.body as Buffer;
        if (!name) return fail(res, 400, "Missing file name.");
        if (!Buffer.isBuffer(body) || body.length === 0) return fail(res, 400, "The file is empty.");
        const type = classifyFile(name, mime);
        if (!type) return fail(res, 415, `“${name}” is not an allowed file type. Use images, video, audio, PDF, documents or text.`);

        // Avatars and pre-workspace logos: storage only.
        if (purpose === "asset") {
          if (type !== "image") return fail(res, 415, "Please upload an image.");
          const stored = await storagePut(`assets/${user.id}/${safeName(name)}`, body, mime);
          return res.json({ url: stored.url });
        }

        const access = await resolveAccess(user);
        if (!access) return fail(res, 403, "Join or create a studio first.");
        if (access.role === "client") return fail(res, 403, "Client reviewers can't upload files.");
        const brandId = Number(req.query.brandId);
        if (!brandId) return fail(res, 400, "Missing brand.");
        await assertBrand(access, brandId);
        const d = await db();

        let folderId: number;
        let reelId: number | null = null;
        let stage: number | null = null;
        if (req.query.reelId) {
          reelId = Number(req.query.reelId);
          stage = Number(req.query.stage);
          if (!(stage >= 1 && stage <= 7)) return fail(res, 400, "Invalid stage.");
          if (!canEditStage(access.role, stage)) return fail(res, 403, "Your role can't upload to this stage.");
          const reel = (await d.select().from(reels).where(and(eq(reels.id, reelId), eq(reels.brandId, brandId))).limit(1))[0];
          if (!reel) return fail(res, 404, "Reel not found.");
          const batch = (await d.select().from(batches).where(eq(batches.id, reel.batchId)).limit(1))[0]!;
          folderId = await reelStageFolder(brandId, batch.weekStart, reel, stage);
        } else if (purpose === "brand") {
          folderId = await ensureFolderPath(brandId, ["Brand assets"]);
        } else if (req.query.folderId) {
          folderId = Number(req.query.folderId);
          const f = (await d.select().from(folders).where(eq(folders.id, folderId)).limit(1))[0];
          if (!f || f.brandId !== brandId) return fail(res, 404, "Folder not found.");
        } else {
          folderId = await brandRootFolder(brandId);
        }

        const stored = await storagePut(`brands/${brandId}/${reelId ? `reel-${reelId}/stage-${stage}/` : ""}${safeName(name)}`, body, mime);
        const [ins] = await d.insert(files).values({
          brandId,
          folderId,
          reelId,
          stage,
          name: name.slice(0, 250),
          mimeType: mime.slice(0, 160),
          type,
          size: body.length,
          url: stored.url,
          storageKey: stored.key,
          uploadedBy: user.id,
        });
        const id = Number((ins as { insertId: number }).insertId);
        await logActivity(access, {
          action: `uploaded “${name}”${reelId ? ` to stage ${stage}` : ""}`,
          entity: "file",
          entityId: id,
          brandId,
          reelId,
        });
        const row = (await d.select().from(files).where(eq(files.id, id)).limit(1))[0];
        return res.json({ file: row });
      } catch (error) {
        console.error("[upload]", error);
        const msg = (error as { message?: string }).message ?? "Upload failed";
        return fail(res, 500, msg.includes("not accessible") ? msg : `Upload failed: ${msg}`);
      }
    },
  );
}
