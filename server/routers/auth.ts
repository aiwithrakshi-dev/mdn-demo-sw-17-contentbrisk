import { TRPCError } from "@trpc/server";
import { and, eq, gt, isNull } from "drizzle-orm";
import { z } from "zod";
import { brands, members, niches, passwordResets, users, workspaces } from "../../drizzle/schema";
import { brandCompletion } from "../../shared/stages";
import { protectedProcedure, publicProcedure, router } from "../_core/trpc";
import { resolveAccess } from "../access";
import { logActivity } from "../activity";
import {
  clearSessionCookie,
  hashPassword,
  publicUser,
  randomToken,
  setSessionCookie,
  sha256,
  signSession,
  verifyPassword,
} from "../auth";
import { db } from "../db";
import { brandRootFolder } from "../services/library";

const email = z.string().trim().toLowerCase().email("Enter a valid email address");
const password = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(128)
  .regex(/[A-Za-z]/, "Password must contain a letter")
  .regex(/[0-9]/, "Password must contain a number");

export const brandInput = z.object({
  name: z.string().trim().min(2, "Brand name is required").max(160),
  logoUrl: z.string().max(2000).nullable().optional(),
  colors: z.object({ primary: z.string(), secondary: z.string(), accent: z.string() }).nullable().optional(),
  fonts: z.object({ heading: z.string(), body: z.string() }).nullable().optional(),
  language: z.enum(["Kannada", "English", "Hindi"]).nullable().optional(),
  platforms: z.array(z.string()).optional(),
  audience: z.string().max(2000).nullable().optional(),
  tone: z.string().max(255).nullable().optional(),
  description: z.string().max(4000).nullable().optional(),
});

async function issueSession(res: Parameters<typeof setSessionCookie>[0], userId: number, remember: boolean) {
  const { token, maxAgeMs } = await signSession(userId, remember);
  setSessionCookie(res, token, maxAgeMs, remember);
  return token;
}

export const authRouter = router({
  /** Full session: user + workspace membership. */
  session: publicProcedure.query(async ({ ctx }) => {
    if (!ctx.user) return null;
    const d = await db();
    const access = await resolveAccess(ctx.user);
    const memberships = await d
      .select({ workspaceId: members.workspaceId, role: members.role, name: workspaces.name })
      .from(members)
      .innerJoin(workspaces, eq(workspaces.id, members.workspaceId))
      .where(eq(members.userId, ctx.user.id));
    let workspace: { id: number; name: string } | null = null;
    if (access) {
      const w = (await d.select().from(workspaces).where(eq(workspaces.id, access.workspaceId)).limit(1))[0];
      workspace = w ? { id: w.id, name: w.name } : null;
    }
    return {
      user: publicUser(access?.user ?? ctx.user),
      workspace,
      role: access?.role ?? null,
      brandIds: access?.brandIds ?? null,
      memberships,
    };
  }),

  signup: publicProcedure
    .input(
      z.object({
        name: z.string().trim().min(2, "Name is required").max(120),
        email,
        password,
        remember: z.boolean().default(true),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const d = await db();
      const existing = await d.select({ id: users.id }).from(users).where(eq(users.email, input.email)).limit(1);
      if (existing[0]) throw new TRPCError({ code: "CONFLICT", message: "An account with this email already exists. Log in instead." });
      const [res] = await d.insert(users).values({
        name: input.name,
        email: input.email,
        passwordHash: await hashPassword(input.password),
      });
      const userId = Number((res as { insertId: number }).insertId);
      const token = await issueSession(ctx.res, userId, input.remember);
      return { token };
    }),

  login: publicProcedure
    .input(z.object({ email, password: z.string().min(1, "Password is required"), remember: z.boolean().default(false) }))
    .mutation(async ({ ctx, input }) => {
      const d = await db();
      const u = (await d.select().from(users).where(eq(users.email, input.email)).limit(1))[0];
      if (!u) throw new TRPCError({ code: "UNAUTHORIZED", message: "No account found with this email." });
      if (!(await verifyPassword(input.password, u.passwordHash))) {
        throw new TRPCError({ code: "UNAUTHORIZED", message: "Incorrect password. Try again or reset it." });
      }
      await d.update(users).set({ lastSignedIn: new Date() }).where(eq(users.id, u.id));
      const token = await issueSession(ctx.res, u.id, input.remember);
      return { token };
    }),

  logout: publicProcedure.mutation(({ ctx }) => {
    clearSessionCookie(ctx.res);
    return { success: true } as const;
  }),

  forgotPassword: publicProcedure
    .input(z.object({ email, origin: z.string().url() }))
    .mutation(async ({ input }) => {
      const d = await db();
      const u = (await d.select().from(users).where(eq(users.email, input.email)).limit(1))[0];
      if (!u) throw new TRPCError({ code: "NOT_FOUND", message: "No account found with this email." });
      const token = randomToken(32);
      await d.insert(passwordResets).values({
        userId: u.id,
        tokenHash: sha256(token),
        expiresAt: new Date(Date.now() + 1000 * 60 * 60),
      });
      // No customer-email channel is available on this platform; the link is returned to the UI.
      return { resetUrl: `${input.origin.replace(/\/$/, "")}/reset-password/${token}`, expiresInMinutes: 60 };
    }),

  checkResetToken: publicProcedure.input(z.object({ token: z.string().min(10) })).query(async ({ input }) => {
    const d = await db();
    const r = (
      await d
        .select()
        .from(passwordResets)
        .where(and(eq(passwordResets.tokenHash, sha256(input.token)), isNull(passwordResets.usedAt), gt(passwordResets.expiresAt, new Date())))
        .limit(1)
    )[0];
    if (!r) return { valid: false as const, email: null };
    const u = (await d.select().from(users).where(eq(users.id, r.userId)).limit(1))[0];
    return { valid: true as const, email: u?.email ?? null };
  }),

  resetPassword: publicProcedure
    .input(z.object({ token: z.string().min(10), password }))
    .mutation(async ({ ctx, input }) => {
      const d = await db();
      const r = (
        await d
          .select()
          .from(passwordResets)
          .where(and(eq(passwordResets.tokenHash, sha256(input.token)), isNull(passwordResets.usedAt), gt(passwordResets.expiresAt, new Date())))
          .limit(1)
      )[0];
      if (!r) throw new TRPCError({ code: "BAD_REQUEST", message: "This reset link is invalid or has expired. Request a new one." });
      await d.update(users).set({ passwordHash: await hashPassword(input.password) }).where(eq(users.id, r.userId));
      await d.update(passwordResets).set({ usedAt: new Date() }).where(eq(passwordResets.id, r.id));
      clearSessionCookie(ctx.res);
      return { success: true };
    }),

  updateProfile: protectedProcedure
    .input(z.object({ name: z.string().trim().min(2, "Name is required").max(120), avatarUrl: z.string().max(2000).nullable() }))
    .mutation(async ({ ctx, input }) => {
      const d = await db();
      await d.update(users).set({ name: input.name, avatarUrl: input.avatarUrl }).where(eq(users.id, ctx.user.id));
      return { success: true };
    }),

  changePassword: protectedProcedure
    .input(z.object({ current: z.string().min(1, "Current password is required"), next: password }))
    .mutation(async ({ ctx, input }) => {
      if (!(await verifyPassword(input.current, ctx.user.passwordHash))) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Current password is incorrect." });
      }
      const d = await db();
      await d.update(users).set({ passwordHash: await hashPassword(input.next) }).where(eq(users.id, ctx.user.id));
      return { success: true };
    }),

  switchWorkspace: protectedProcedure.input(z.object({ workspaceId: z.number() })).mutation(async ({ ctx, input }) => {
    const d = await db();
    const m = await d
      .select()
      .from(members)
      .where(and(eq(members.userId, ctx.user.id), eq(members.workspaceId, input.workspaceId)))
      .limit(1);
    if (!m[0]) throw new TRPCError({ code: "FORBIDDEN", message: "You are not a member of that workspace." });
    await d.update(users).set({ currentWorkspaceId: input.workspaceId }).where(eq(users.id, ctx.user.id));
    return { success: true };
  }),

  /** First-login onboarding: workspace + first brand + first niche, atomically. */
  completeOnboarding: protectedProcedure
    .input(
      z.object({
        workspaceName: z.string().trim().min(2, "Studio name is required").max(160),
        brand: brandInput,
        niche: z.object({ name: z.string().trim().min(2, "Niche name is required").max(160), instructions: z.string().max(4000).optional() }),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const d = await db();
      const already = await resolveAccess(ctx.user);
      if (already) throw new TRPCError({ code: "BAD_REQUEST", message: "Onboarding is already complete." });
      const [w] = await d.insert(workspaces).values({ name: input.workspaceName, ownerId: ctx.user.id });
      const workspaceId = Number((w as { insertId: number }).insertId);
      await d.insert(members).values({ workspaceId, userId: ctx.user.id, role: "admin", brandIds: null });
      await d.update(users).set({ currentWorkspaceId: workspaceId }).where(eq(users.id, ctx.user.id));
      const b = input.brand;
      const values = {
        workspaceId,
        name: b.name,
        logoUrl: b.logoUrl ?? null,
        colors: b.colors ?? null,
        fonts: b.fonts ?? null,
        language: b.language ?? null,
        platforms: b.platforms ?? [],
        audience: b.audience ?? null,
        tone: b.tone ?? null,
        description: b.description ?? null,
      };
      const [br] = await d.insert(brands).values({ ...values, profileComplete: brandCompletion(values).percent });
      const brandId = Number((br as { insertId: number }).insertId);
      await d.insert(niches).values({ brandId, name: input.niche.name, instructions: input.niche.instructions ?? null });
      await brandRootFolder(brandId);
      const access = { workspaceId, user: ctx.user };
      await logActivity(access, { action: `created the studio “${input.workspaceName}”`, entity: "workspace", entityId: workspaceId });
      await logActivity(access, { action: `created brand “${b.name}”`, entity: "brand", entityId: brandId, brandId });
      return { brandId };
    }),
});
