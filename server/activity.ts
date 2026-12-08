import { activityLog } from "../drizzle/schema";
import type { Access } from "./access";
import { db } from "./db";

export async function logActivity(
  access: Pick<Access, "workspaceId" | "user">,
  entry: { action: string; entity: string; entityId?: number | null; brandId?: number | null; reelId?: number | null },
) {
  try {
    const d = await db();
    await d.insert(activityLog).values({
      workspaceId: access.workspaceId,
      userId: access.user.id,
      action: entry.action,
      entity: entry.entity,
      entityId: entry.entityId ?? null,
      brandId: entry.brandId ?? null,
      reelId: entry.reelId ?? null,
    });
  } catch (error) {
    console.error("[activity] failed to log", error);
  }
}
