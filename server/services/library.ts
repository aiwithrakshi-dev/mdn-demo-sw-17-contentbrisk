import { and, eq, isNull } from "drizzle-orm";
import { brands, folders } from "../../drizzle/schema";
import { formatDay, stageDef } from "../../shared/stages";
import { db } from "../db";

async function findOrCreate(brandId: number, parentId: number | null, name: string): Promise<number> {
  const d = await db();
  const where = and(
    eq(folders.brandId, brandId),
    parentId === null ? isNull(folders.parentId) : eq(folders.parentId, parentId),
    eq(folders.name, name),
  );
  const existing = await d.select({ id: folders.id }).from(folders).where(where).limit(1);
  if (existing[0]) return existing[0].id;
  const [res] = await d.insert(folders).values({ brandId, parentId, name });
  return Number((res as { insertId: number }).insertId);
}

/** Creates (if needed) and returns a nested folder path under the brand root. */
export async function ensureFolderPath(brandId: number, path: string[]): Promise<number> {
  const d = await db();
  const brand = (await d.select().from(brands).where(eq(brands.id, brandId)).limit(1))[0];
  let parent = await findOrCreate(brandId, null, brand?.name ?? "Brand");
  for (const name of path) parent = await findOrCreate(brandId, parent, name.slice(0, 250));
  return parent;
}

export async function brandRootFolder(brandId: number): Promise<number> {
  return ensureFolderPath(brandId, []);
}

export function weekFolderName(weekStart: string) {
  return `Week of ${formatDay(weekStart, { day: "numeric", month: "short", year: "numeric" })}`;
}

export function reelFolderName(reel: { id: number; title: string }) {
  return `Reel #${reel.id} – ${reel.title}`.slice(0, 200);
}

export function stageFolderName(stage: number) {
  const s = stageDef(stage);
  return `${s.n}. ${s.name}`;
}

/** Brand → Week of [date] → Reel → Stage */
export async function reelStageFolder(
  brandId: number,
  weekStart: string,
  reel: { id: number; title: string },
  stage: number,
): Promise<number> {
  return ensureFolderPath(brandId, [weekFolderName(weekStart), reelFolderName(reel), stageFolderName(stage)]);
}
