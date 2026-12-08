import { randomBytes, scrypt as _scrypt, timingSafeEqual, createHash, createCipheriv, createDecipheriv } from "node:crypto";
import { promisify } from "node:util";
import { parse as parseCookieHeader } from "cookie";
import type { Request, Response } from "express";
import { SignJWT, jwtVerify } from "jose";
import { eq } from "drizzle-orm";
import { appMeta, users, type User } from "../drizzle/schema";
import { getDb } from "./db";
import { cached } from "./authCache";

const scrypt = promisify(_scrypt) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;

export const SESSION_COOKIE = "cb_session";
const REMEMBER_MS = 1000 * 60 * 60 * 24 * 30;
const SHORT_MS = 1000 * 60 * 60 * 24; // token lifetime when "remember me" is off

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt, 64);
  return `scrypt$${salt.toString("hex")}$${key.toString("hex")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [algo, saltHex, keyHex] = stored.split("$");
  if (algo !== "scrypt" || !saltHex || !keyHex) return false;
  const key = await scrypt(password, Buffer.from(saltHex, "hex"), 64);
  const expected = Buffer.from(keyHex, "hex");
  return expected.length === key.length && timingSafeEqual(expected, key);
}

export function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function randomToken(bytes = 24): string {
  return randomBytes(bytes).toString("base64url");
}

let cachedSecret: Uint8Array | null = null;

/** Application-owned signing secret, generated once and persisted in the database. */
export async function getAppSecret(): Promise<Uint8Array> {
  if (cachedSecret) return cachedSecret;
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const rows = await db.select().from(appMeta).where(eq(appMeta.k, "session_secret")).limit(1);
  let secret = rows[0]?.v;
  if (!secret) {
    const candidate = randomBytes(48).toString("hex");
    await db.insert(appMeta).values({ k: "session_secret", v: candidate }).onDuplicateKeyUpdate({ set: { k: "session_secret" } });
    const again = await db.select().from(appMeta).where(eq(appMeta.k, "session_secret")).limit(1);
    secret = again[0]!.v;
  }
  cachedSecret = new TextEncoder().encode(secret);
  return cachedSecret;
}

export async function signSession(userId: number, remember: boolean): Promise<{ token: string; maxAgeMs: number }> {
  const maxAgeMs = remember ? REMEMBER_MS : SHORT_MS;
  const token = await new SignJWT({ uid: userId })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(Math.floor((Date.now() + maxAgeMs) / 1000))
    .sign(await getAppSecret());
  return { token, maxAgeMs };
}

export function setSessionCookie(res: Response, token: string, maxAgeMs: number, remember: boolean) {
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    path: "/",
    sameSite: "none",
    secure: true,
    ...(remember ? { maxAge: maxAgeMs } : {}),
  });
}

export function clearSessionCookie(res: Response) {
  res.clearCookie(SESSION_COOKIE, { httpOnly: true, path: "/", sameSite: "none", secure: true });
}

function tokenFromRequest(req: Request): string | null {
  const auth = req.headers.authorization;
  if (auth?.startsWith("Bearer ")) {
    const t = auth.slice(7).trim();
    if (t) return t;
  }
  const cookies = parseCookieHeader(req.headers.cookie ?? "");
  return cookies[SESSION_COOKIE] ?? null;
}

export async function authenticateRequest(req: Request): Promise<User | null> {
  const token = tokenFromRequest(req);
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, await getAppSecret(), { algorithms: ["HS256"] });
    const uid = typeof payload.uid === "number" ? payload.uid : null;
    if (!uid) return null;
    const db = await getDb();
    if (!db) return null;
    return await cached(`user:${uid}`, async () => {
      const rows = await db.select().from(users).where(eq(users.id, uid)).limit(1);
      return rows[0] ?? null;
    });
  } catch {
    return null;
  }
}

/* --------------------------- symmetric encryption for integration keys */

async function encKey(): Promise<Buffer> {
  return createHash("sha256").update(Buffer.from(await getAppSecret())).update("integrations").digest();
}

export async function encryptSecret(plain: string): Promise<string> {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", await encKey(), iv);
  const enc = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("hex")}.${tag.toString("hex")}.${enc.toString("hex")}`;
}

export async function decryptSecret(blob: string): Promise<string> {
  const [ivHex, tagHex, encHex] = blob.split(".");
  const decipher = createDecipheriv("aes-256-gcm", await encKey(), Buffer.from(ivHex, "hex"));
  decipher.setAuthTag(Buffer.from(tagHex, "hex"));
  return Buffer.concat([decipher.update(Buffer.from(encHex, "hex")), decipher.final()]).toString("utf8");
}

export function publicUser(u: User) {
  return { id: u.id, name: u.name, email: u.email, avatarUrl: u.avatarUrl, currentWorkspaceId: u.currentWorkspaceId };
}
