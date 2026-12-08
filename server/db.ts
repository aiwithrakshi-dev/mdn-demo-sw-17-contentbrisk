import { drizzle } from "drizzle-orm/mysql2";
import mysql from "mysql2/promise";

// The managed database closes a connection after about 340 seconds without
// traffic, and TCP keep-alive does not prevent it. Keep this pool when changing
// the file: it closes idle connections first, so a request after a quiet period
// does not pick up a connection the server already dropped.
const IDLE_TIMEOUT_MS = 240_000;
const CONNECTION_LIMIT = 10;
// Must stay below CONNECTION_LIMIT so mysql2 keeps running its idle-cleanup job.
// Opening a connection to the managed database costs ~1.4s, and a page load issues
// up to ~8 concurrent reads, so keep that many warm instead of closing them every second.
const MAX_IDLE = 9;
const WARM_CONNECTIONS = 8;
// Re-use warm connections before IDLE_TIMEOUT_MS so they are not closed during short quiet periods.
const WARM_INTERVAL_MS = 180_000;
const CONNECTION_LOST_CODES = new Set(["PROTOCOL_CONNECTION_LOST", "ECONNRESET", "EPIPE"]);

function isConnectionLost(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === "string" && CONNECTION_LOST_CODES.has(code);
}

function isReadStatement(query: unknown): boolean {
  const sql = typeof query === "string" ? query : (query as { sql?: unknown } | null)?.sql;
  return typeof sql === "string" && /^\s*(select|show)\b/i.test(sql);
}

function createDb(uri: string) {
  const pool = mysql.createPool({
    uri,
    connectionLimit: CONNECTION_LIMIT,
    // mysql2 closes idle connections only when maxIdle is below connectionLimit.
    maxIdle: MAX_IDLE,
    idleTimeout: IDLE_TIMEOUT_MS,
  });

  // Retry a read once on another connection when its connection was lost.
  // Writes are not retried: a lost connection cannot tell whether they applied.
  for (const method of ["query", "execute"] as const) {
    const run = pool[method].bind(pool) as (...args: unknown[]) => Promise<unknown>;
    const runWithRetry = async (...args: unknown[]) => {
      try {
        return await run(...args);
      } catch (error) {
        if (!isReadStatement(args[0]) || !isConnectionLost(error)) throw error;
        return run(...args);
      }
    };
    Object.assign(pool, { [method]: runWithRetry });
  }

  const warm = () => {
    void Promise.all(Array.from({ length: WARM_CONNECTIONS }, () => pool.query("select 1").catch(() => undefined)));
  };
  warm();
  setInterval(warm, WARM_INTERVAL_MS).unref();

  return drizzle(pool);
}

let _db: ReturnType<typeof createDb> | null = null;

// Lazily create the drizzle instance so local tooling can run without a DB.
export async function getDb() {
  if (!_db && process.env.DATABASE_URL) {
    try {
      _db = createDb(process.env.DATABASE_URL);
    } catch (error) {
      console.warn("[Database] Failed to connect:", error);
      _db = null;
    }
  }
  return _db;
}

export type Db = ReturnType<typeof createDb>;

/** Database handle that throws when the database is unavailable. */
export async function db(): Promise<Db> {
  const d = await getDb();
  if (!d) throw new Error("Database is not available");
  return d;
}
