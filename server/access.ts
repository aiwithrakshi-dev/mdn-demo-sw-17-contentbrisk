import { TRPCError } from "@trpc/server";
import { and, eq, inArray } from "drizzle-orm";
import { brands, members, users, type Brand, type Role, type User } from "../drizzle/schema";
import { protectedProcedure } from "./_core/trpc";
import { db } from "./db";
import { cached, clearAuthCache } from "./authCache";

export const NO_WORKSPACE_MSG = "NO_WORKSPACE";

export type Access = {
  user: User;
  workspaceId: number;
  role: Role;
  /** null = all brands of the workspace */
  brandIds: number[] | null;
};

export async function resolveAccess(user: User): Promise<Access | null> {
  const d = await db();
  const rows = await cached(`members:${user.id}`, () => d.select().from(members).where(eq(members.userId, user.id)));
  if (rows.length === 0) return null;
  let m = rows.find(r => r.workspaceId === user.currentWorkspaceId) ?? rows[0];
  if (m.workspaceId !== user.currentWorkspaceId) {
    await d.update(users).set({ currentWorkspaceId: m.workspaceId }).where(eq(users.id, user.id));
    clearAuthCache();
  }
  const brandIds = m.role === "admin" ? null : (m.brandIds ?? null);
  return { user, workspaceId: m.workspaceId, role: m.role, brandIds };
}

export const memberProcedure = protectedProcedure.use(async ({ ctx, next }) => {
  const access = await resolveAccess(ctx.user);
  if (!access) throw new TRPCError({ code: "FORBIDDEN", message: NO_WORKSPACE_MSG });
  return next({ ctx: { ...ctx, access } });
});

export function requireRole(access: Access, ...roles: Role[]) {
  if (!roles.includes(access.role)) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Your role does not allow this action." });
  }
}

export function canSeeBrand(access: Access, brandId: number) {
  return access.brandIds === null || access.brandIds.includes(brandId);
}

export async function assertBrand(access: Access, brandId: number): Promise<Brand> {
  // Workspace brand list is cached for a few seconds and cleared on every mutation.
  const brand = (await workspaceBrands(access.workspaceId)).find(b => b.id === brandId);
  if (!brand || !canSeeBrand(access, brandId)) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Brand not found or not accessible." });
  }
  return brand;
}

async function workspaceBrands(workspaceId: number): Promise<Brand[]> {
  const d = await db();
  return cached(`brands:${workspaceId}`, () => d.select().from(brands).where(eq(brands.workspaceId, workspaceId)).orderBy(brands.id));
}

export async function visibleBrands(access: Access): Promise<Brand[]> {
  const all = await workspaceBrands(access.workspaceId);
  return all.filter(b => canSeeBrand(access, b.id));
}

export async function visibleBrandIds(access: Access): Promise<number[]> {
  return (await visibleBrands(access)).map(b => b.id);
}

export async function usersByIds(ids: number[]) {
  if (ids.length === 0) return [];
  const d = await db();
  return d
    .select({ id: users.id, name: users.name, email: users.email, avatarUrl: users.avatarUrl })
    .from(users)
    .where(inArray(users.id, Array.from(new Set(ids))));
}
