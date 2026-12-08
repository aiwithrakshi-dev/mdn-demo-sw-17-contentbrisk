import { TRPCError } from "@trpc/server";
import { and, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { validateStage } from "../../shared/stages";
import { ROLES, batches, brands, clients, invites, members, reelStageData, reels, users, workspaces } from "../../drizzle/schema";
import { router, protectedProcedure, publicProcedure } from "../_core/trpc";
import { memberProcedure, requireRole, visibleBrandIds, type Access } from "../access";
import { logActivity } from "../activity";
import { randomToken } from "../auth";
import { db } from "../db";
import { summarizeReel } from "./pipeline";

const INVITE_DAYS = 7;
const role = z.enum(ROLES);

function inviteStatus(i: typeof invites.$inferSelect): "pending" | "accepted" | "expired" {
  if (i.status === "accepted") return "accepted";
  if (i.status === "expired" || i.expiresAt.getTime() < Date.now()) return "expired";
  return "pending";
}

async function workspaceBrandIds(access: Access, ids: number[]) {
  const d = await db();
  if (ids.length === 0) return [];
  const rows = await d.select({ id: brands.id }).from(brands).where(and(eq(brands.workspaceId, access.workspaceId), inArray(brands.id, ids)));
  return rows.map(r => r.id);
}

/** Reels waiting at Captions & Approval for the given brands. */
export async function awaitingApproval(brandIds: number[]) {
  if (!brandIds.length) return [];
  const d = await db();
  const rs = await d
    .select()
    .from(reels)
    .where(and(inArray(reels.brandId, brandIds), eq(reels.currentStage, 6)));
  if (!rs.length) return [];
  const bs = await d.select().from(batches).where(inArray(batches.id, Array.from(new Set(rs.map(r => r.batchId)))));
  const rows = await d.select().from(reelStageData).where(inArray(reelStageData.reelId, rs.map(r => r.id)));
  const brandRows = await d.select({ id: brands.id, name: brands.name, language: brands.language }).from(brands).where(inArray(brands.id, Array.from(new Set(rs.map(r => r.brandId)))));
  return rs.map(r => {
    const b = bs.find(x => x.id === r.batchId)!;
    const s5 = rows.find(x => x.reelId === r.id && x.stage === 5);
    const s6 = rows.find(x => x.reelId === r.id && x.stage === 6);
    return {
      ...summarizeReel(r, b.weekStart, rows),
      weekStart: b.weekStart,
      brandName: brandRows.find(x => x.id === r.brandId)?.name ?? "",
      roughCut: (s5?.fields?.roughCut ?? null) as { url: string; name?: string } | null,
      captions: (s6?.fields?.captions ?? "") as string,
      checklist: (s6?.fields?.checklist ?? {}) as Record<string, boolean>,
      language: brandRows.find(x => x.id === r.brandId)?.language ?? "Kannada",
      // What the editor still has to finish before an approval is accepted.
      missing: validateStage(6, s6?.fields, { language: brandRows.find(x => x.id === r.brandId)?.language }),
    };
  });
}

export const teamRouter = router({
  members: memberProcedure.query(async ({ ctx }) => {
    const d = await db();
    const rows = await d
      .select({ id: members.id, userId: users.id, name: users.name, email: users.email, avatarUrl: users.avatarUrl, role: members.role, brandIds: members.brandIds, createdAt: members.createdAt })
      .from(members)
      .innerJoin(users, eq(users.id, members.userId))
      .where(eq(members.workspaceId, ctx.access.workspaceId))
      .orderBy(members.id);
    const ws = (await d.select().from(workspaces).where(eq(workspaces.id, ctx.access.workspaceId)).limit(1))[0]!;
    return rows.map(r => ({ ...r, isOwner: r.userId === ws.ownerId, isMe: r.userId === ctx.access.user.id }));
  }),

  updateMember: memberProcedure
    .input(z.object({ memberId: z.number(), role, brandIds: z.array(z.number()).nullable() }))
    .mutation(async ({ ctx, input }) => {
      requireRole(ctx.access, "admin");
      const d = await db();
      const m = (await d.select().from(members).where(and(eq(members.id, input.memberId), eq(members.workspaceId, ctx.access.workspaceId))).limit(1))[0];
      if (!m) throw new TRPCError({ code: "NOT_FOUND", message: "Member not found." });
      const ws = (await d.select().from(workspaces).where(eq(workspaces.id, ctx.access.workspaceId)).limit(1))[0]!;
      if (m.userId === ws.ownerId && input.role !== "admin") throw new TRPCError({ code: "BAD_REQUEST", message: "The studio owner must stay an admin." });
      if (m.userId === ctx.access.user.id && input.role !== "admin") throw new TRPCError({ code: "BAD_REQUEST", message: "You can't remove your own admin role." });
      const brandIds = input.role === "admin" ? null : await workspaceBrandIds(ctx.access, input.brandIds ?? []);
      if (input.role !== "admin" && (!brandIds || brandIds.length === 0)) throw new TRPCError({ code: "BAD_REQUEST", message: "Assign at least one brand." });
      await d.update(members).set({ role: input.role, brandIds }).where(eq(members.id, m.id));
      const u = (await d.select().from(users).where(eq(users.id, m.userId)).limit(1))[0];
      await logActivity(ctx.access, { action: `changed ${u?.name ?? "a member"}'s role to ${input.role}`, entity: "member", entityId: m.id });
      return { success: true };
    }),

  removeMember: memberProcedure.input(z.object({ memberId: z.number() })).mutation(async ({ ctx, input }) => {
    requireRole(ctx.access, "admin");
    const d = await db();
    const m = (await d.select().from(members).where(and(eq(members.id, input.memberId), eq(members.workspaceId, ctx.access.workspaceId))).limit(1))[0];
    if (!m) throw new TRPCError({ code: "NOT_FOUND", message: "Member not found." });
    const ws = (await d.select().from(workspaces).where(eq(workspaces.id, ctx.access.workspaceId)).limit(1))[0]!;
    if (m.userId === ws.ownerId) throw new TRPCError({ code: "BAD_REQUEST", message: "The studio owner can't be removed." });
    if (m.userId === ctx.access.user.id) throw new TRPCError({ code: "BAD_REQUEST", message: "You can't remove yourself." });
    await d.delete(members).where(eq(members.id, m.id));
    await d.update(clients).set({ userId: null }).where(and(eq(clients.workspaceId, ctx.access.workspaceId), eq(clients.userId, m.userId)));
    const u = (await d.select().from(users).where(eq(users.id, m.userId)).limit(1))[0];
    await logActivity(ctx.access, { action: `removed ${u?.name ?? "a member"} from the team`, entity: "member", entityId: m.id });
    return { success: true };
  }),

  invites: memberProcedure.query(async ({ ctx }) => {
    requireRole(ctx.access, "admin");
    const d = await db();
    const rows = await d.select().from(invites).where(eq(invites.workspaceId, ctx.access.workspaceId)).orderBy(desc(invites.createdAt));
    return rows.map(r => ({ ...r, status: inviteStatus(r) }));
  }),

  createInvite: memberProcedure
    .input(
      z.object({
        email: z.string().trim().toLowerCase().email("Enter a valid email address"),
        role,
        brandIds: z.array(z.number()),
        clientId: z.number().nullable().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      requireRole(ctx.access, "admin");
      const d = await db();
      const brandIds = await workspaceBrandIds(ctx.access, input.brandIds);
      if (input.role !== "admin" && brandIds.length === 0) throw new TRPCError({ code: "BAD_REQUEST", message: "Pick at least one brand." });
      const existingMember = await d
        .select({ id: members.id })
        .from(members)
        .innerJoin(users, eq(users.id, members.userId))
        .where(and(eq(members.workspaceId, ctx.access.workspaceId), eq(users.email, input.email)))
        .limit(1);
      if (existingMember[0]) throw new TRPCError({ code: "CONFLICT", message: "This person is already on the team." });
      const pending = (await d.select().from(invites).where(and(eq(invites.workspaceId, ctx.access.workspaceId), eq(invites.email, input.email)))).filter(i => inviteStatus(i) === "pending");
      if (pending.length) throw new TRPCError({ code: "CONFLICT", message: "There is already a pending invite for this email. Resend it instead." });
      const token = randomToken(24);
      const [res] = await d.insert(invites).values({
        workspaceId: ctx.access.workspaceId,
        email: input.email,
        role: input.role,
        brandIds,
        clientId: input.role === "client" ? input.clientId ?? null : null,
        token,
        status: "pending",
        invitedBy: ctx.access.user.id,
        expiresAt: new Date(Date.now() + INVITE_DAYS * 86400_000),
      });
      await logActivity(ctx.access, { action: `invited ${input.email} as ${input.role}`, entity: "invite", entityId: Number((res as { insertId: number }).insertId) });
      return { token };
    }),

  resendInvite: memberProcedure.input(z.object({ id: z.number() })).mutation(async ({ ctx, input }) => {
    requireRole(ctx.access, "admin");
    const d = await db();
    const i = (await d.select().from(invites).where(and(eq(invites.id, input.id), eq(invites.workspaceId, ctx.access.workspaceId))).limit(1))[0];
    if (!i) throw new TRPCError({ code: "NOT_FOUND", message: "Invite not found." });
    if (i.status === "accepted") throw new TRPCError({ code: "BAD_REQUEST", message: "This invite was already accepted." });
    const token = randomToken(24);
    await d.update(invites).set({ token, status: "pending", expiresAt: new Date(Date.now() + INVITE_DAYS * 86400_000) }).where(eq(invites.id, i.id));
    await logActivity(ctx.access, { action: `resent the invite to ${i.email}`, entity: "invite", entityId: i.id });
    return { token };
  }),

  revokeInvite: memberProcedure.input(z.object({ id: z.number() })).mutation(async ({ ctx, input }) => {
    requireRole(ctx.access, "admin");
    const d = await db();
    const i = (await d.select().from(invites).where(and(eq(invites.id, input.id), eq(invites.workspaceId, ctx.access.workspaceId))).limit(1))[0];
    if (!i) throw new TRPCError({ code: "NOT_FOUND", message: "Invite not found." });
    await d.delete(invites).where(eq(invites.id, i.id));
    await logActivity(ctx.access, { action: `revoked the invite for ${i.email}`, entity: "invite", entityId: i.id });
    return { success: true };
  }),

  /** Public: invite details for the accept page. */
  getInvite: publicProcedure.input(z.object({ token: z.string().min(10) })).query(async ({ ctx, input }) => {
    const d = await db();
    const i = (await d.select().from(invites).where(eq(invites.token, input.token)).limit(1))[0];
    if (!i) return null;
    const ws = (await d.select().from(workspaces).where(eq(workspaces.id, i.workspaceId)).limit(1))[0];
    const inviter = (await d.select({ name: users.name }).from(users).where(eq(users.id, i.invitedBy)).limit(1))[0];
    const bs = i.brandIds.length ? await d.select({ id: brands.id, name: brands.name }).from(brands).where(inArray(brands.id, i.brandIds)) : [];
    const account = (await d.select({ id: users.id }).from(users).where(eq(users.email, i.email)).limit(1))[0];
    return {
      email: i.email,
      role: i.role,
      status: inviteStatus(i),
      workspaceName: ws?.name ?? "Studio",
      inviterName: inviter?.name ?? "",
      brands: bs,
      accountExists: !!account,
      signedInEmail: ctx.user?.email ?? null,
    };
  }),

  acceptInvite: protectedProcedure.input(z.object({ token: z.string().min(10) })).mutation(async ({ ctx, input }) => {
    const d = await db();
    const i = (await d.select().from(invites).where(eq(invites.token, input.token)).limit(1))[0];
    if (!i) throw new TRPCError({ code: "NOT_FOUND", message: "This invite link is invalid." });
    const st = inviteStatus(i);
    if (st === "expired") throw new TRPCError({ code: "BAD_REQUEST", message: "This invite has expired. Ask the admin to resend it." });
    if (st === "accepted" && i.acceptedBy !== ctx.user.id) throw new TRPCError({ code: "BAD_REQUEST", message: "This invite was already used." });
    if (ctx.user.email.toLowerCase() !== i.email.toLowerCase()) {
      throw new TRPCError({ code: "FORBIDDEN", message: `This invite is for ${i.email}. Log in with that email to accept it.` });
    }
    const brandIds = i.role === "admin" ? null : i.brandIds;
    const existing = (await d.select().from(members).where(and(eq(members.workspaceId, i.workspaceId), eq(members.userId, ctx.user.id))).limit(1))[0];
    if (existing) await d.update(members).set({ role: i.role, brandIds }).where(eq(members.id, existing.id));
    else await d.insert(members).values({ workspaceId: i.workspaceId, userId: ctx.user.id, role: i.role, brandIds });
    await d.update(users).set({ currentWorkspaceId: i.workspaceId }).where(eq(users.id, ctx.user.id));
    await d.update(invites).set({ status: "accepted", acceptedBy: ctx.user.id }).where(eq(invites.id, i.id));
    if (i.clientId) await d.update(clients).set({ userId: ctx.user.id }).where(and(eq(clients.id, i.clientId), eq(clients.workspaceId, i.workspaceId)));
    await logActivity({ workspaceId: i.workspaceId, user: ctx.user }, { action: `joined the studio as ${i.role}`, entity: "member" });
    return { success: true };
  }),

  /* ------------------------------------------------------------ clients */
  clients: memberProcedure.query(async ({ ctx }) => {
    requireRole(ctx.access, "admin");
    const d = await db();
    const rows = await d.select().from(clients).where(eq(clients.workspaceId, ctx.access.workspaceId)).orderBy(clients.company);
    const allBrandIds = Array.from(new Set(rows.flatMap(r => r.brandIds)));
    const waiting = await awaitingApproval(allBrandIds);
    const linked = rows.map(r => r.userId).filter((x): x is number => !!x);
    const people = linked.length ? await d.select({ id: users.id, name: users.name, email: users.email }).from(users).where(inArray(users.id, linked)) : [];
    return rows.map(r => ({
      ...r,
      reviewer: people.find(p => p.id === r.userId) ?? null,
      awaiting: waiting.filter(w => r.brandIds.includes(w.brandId)),
    }));
  }),

  saveClient: memberProcedure
    .input(
      z.object({
        id: z.number().optional(),
        company: z.string().trim().min(2, "Company is required").max(160),
        contactName: z.string().trim().min(2, "Contact name is required").max(160),
        contactEmail: z.string().trim().toLowerCase().email("Enter a valid email address"),
        brandIds: z.array(z.number()).min(1, "Assign at least one brand"),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      requireRole(ctx.access, "admin");
      const d = await db();
      const brandIds = await workspaceBrandIds(ctx.access, input.brandIds);
      if (input.id) {
        const c = (await d.select().from(clients).where(and(eq(clients.id, input.id), eq(clients.workspaceId, ctx.access.workspaceId))).limit(1))[0];
        if (!c) throw new TRPCError({ code: "NOT_FOUND", message: "Client not found." });
        await d.update(clients).set({ company: input.company, contactName: input.contactName, contactEmail: input.contactEmail, brandIds }).where(eq(clients.id, c.id));
        if (c.userId) {
          await d.update(members).set({ brandIds }).where(and(eq(members.workspaceId, ctx.access.workspaceId), eq(members.userId, c.userId), eq(members.role, "client")));
        }
        await logActivity(ctx.access, { action: `updated client ${input.company}`, entity: "client", entityId: c.id });
        return { id: c.id };
      }
      const [res] = await d.insert(clients).values({ workspaceId: ctx.access.workspaceId, company: input.company, contactName: input.contactName, contactEmail: input.contactEmail, brandIds });
      const id = Number((res as { insertId: number }).insertId);
      await logActivity(ctx.access, { action: `added client ${input.company}`, entity: "client", entityId: id });
      return { id };
    }),

  deleteClient: memberProcedure.input(z.object({ id: z.number() })).mutation(async ({ ctx, input }) => {
    requireRole(ctx.access, "admin");
    const d = await db();
    const c = (await d.select().from(clients).where(and(eq(clients.id, input.id), eq(clients.workspaceId, ctx.access.workspaceId))).limit(1))[0];
    if (!c) throw new TRPCError({ code: "NOT_FOUND", message: "Client not found." });
    await d.delete(clients).where(eq(clients.id, c.id));
    await logActivity(ctx.access, { action: `deleted client ${c.company}`, entity: "client", entityId: c.id });
    return { success: true };
  }),

  /* ---------------------------------------------------------- approvals */
  approvals: memberProcedure.input(z.object({ brandId: z.number().nullable() })).query(async ({ ctx, input }) => {
    if (!["admin", "client"].includes(ctx.access.role)) throw new TRPCError({ code: "FORBIDDEN", message: "Approvals are for owners and client reviewers." });
    const ids = await visibleBrandIds(ctx.access);
    return awaitingApproval(input.brandId ? ids.filter(i => i === input.brandId) : ids);
  }),
});
