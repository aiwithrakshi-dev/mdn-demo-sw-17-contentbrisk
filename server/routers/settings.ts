import { TRPCError } from "@trpc/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { INTEGRATION_PROVIDERS, integrations, workspaces } from "../../drizzle/schema";
import { router } from "../_core/trpc";
import { memberProcedure, requireRole } from "../access";
import { logActivity } from "../activity";
import { decryptSecret, encryptSecret } from "../auth";
import { db } from "../db";
import { testIntegration } from "../services/providers";

const provider = z.enum(INTEGRATION_PROVIDERS);

export const settingsRouter = router({
  workspace: memberProcedure.query(async ({ ctx }) => {
    const d = await db();
    return (await d.select().from(workspaces).where(eq(workspaces.id, ctx.access.workspaceId)).limit(1))[0]!;
  }),

  renameWorkspace: memberProcedure.input(z.object({ name: z.string().trim().min(2, "Name is required").max(160) })).mutation(async ({ ctx, input }) => {
    requireRole(ctx.access, "admin");
    const d = await db();
    await d.update(workspaces).set({ name: input.name }).where(eq(workspaces.id, ctx.access.workspaceId));
    await logActivity(ctx.access, { action: `renamed the studio to “${input.name}”`, entity: "workspace", entityId: ctx.access.workspaceId });
    return { success: true };
  }),

  integrations: memberProcedure.query(async ({ ctx }) => {
    requireRole(ctx.access, "admin");
    const d = await db();
    const rows = await d.select().from(integrations).where(eq(integrations.workspaceId, ctx.access.workspaceId));
    return INTEGRATION_PROVIDERS.map(p => {
      const r = rows.find(x => x.provider === p);
      return {
        provider: p,
        configured: !!r,
        masked: r ? (p === "mcp" ? r.last4 ?? "" : `••••••••${r.last4 ?? ""}`) : "",
        status: r?.status ?? "not_connected",
        lastError: r?.lastError ?? null,
        lastTestedAt: r?.lastTestedAt ?? null,
      };
    });
  }),

  saveIntegration: memberProcedure.input(z.object({ provider, secret: z.string().trim().min(8, "Enter a valid key or URL").max(2000) })).mutation(async ({ ctx, input }) => {
    requireRole(ctx.access, "admin");
    const d = await db();
    const result = await testIntegration(input.provider, input.secret);
    const enc = await encryptSecret(input.secret);
    const display = input.provider === "mcp" ? (() => { try { const u = new URL(input.secret); return `${u.protocol}//${u.host}/…`; } catch { return "MCP URL"; } })() : input.secret.slice(-4);
    await d
      .insert(integrations)
      .values({
        workspaceId: ctx.access.workspaceId,
        provider: input.provider,
        secretEnc: enc,
        last4: display.slice(0, 8),
        status: result.ok ? "connected" : "not_connected",
        lastError: result.ok ? null : result.message,
        lastTestedAt: new Date(),
      })
      .onDuplicateKeyUpdate({
        set: { secretEnc: enc, last4: display.slice(0, 8), status: result.ok ? "connected" : "not_connected", lastError: result.ok ? null : result.message, lastTestedAt: new Date() },
      });
    await logActivity(ctx.access, { action: `saved the ${input.provider} integration (${result.ok ? "connected" : "not connected"})`, entity: "integration" });
    return result;
  }),

  testIntegration: memberProcedure.input(z.object({ provider })).mutation(async ({ ctx, input }) => {
    requireRole(ctx.access, "admin");
    const d = await db();
    const r = (await d.select().from(integrations).where(and(eq(integrations.workspaceId, ctx.access.workspaceId), eq(integrations.provider, input.provider))).limit(1))[0];
    if (!r) throw new TRPCError({ code: "NOT_FOUND", message: "Add a key first." });
    const result = await testIntegration(input.provider, await decryptSecret(r.secretEnc));
    await d
      .update(integrations)
      .set({ status: result.ok ? "connected" : "not_connected", lastError: result.ok ? null : result.message, lastTestedAt: new Date() })
      .where(eq(integrations.id, r.id));
    return result;
  }),

  removeIntegration: memberProcedure.input(z.object({ provider })).mutation(async ({ ctx, input }) => {
    requireRole(ctx.access, "admin");
    const d = await db();
    await d.delete(integrations).where(and(eq(integrations.workspaceId, ctx.access.workspaceId), eq(integrations.provider, input.provider)));
    await logActivity(ctx.access, { action: `removed the ${input.provider} integration`, entity: "integration" });
    return { success: true };
  }),
});
