import {
  boolean,
  index,
  int,
  json,
  mysqlEnum,
  mysqlTable,
  text,
  timestamp,
  uniqueIndex,
  varchar,
  bigint,
} from "drizzle-orm/mysql-core";

export const ROLES = ["admin", "producer", "editor", "client"] as const;
export type Role = (typeof ROLES)[number];

export const appMeta = mysqlTable("app_meta", {
  k: varchar("k", { length: 64 }).primaryKey(),
  v: text("v").notNull(),
});

export const users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 120 }).notNull(),
  email: varchar("email", { length: 320 }).notNull().unique(),
  passwordHash: varchar("passwordHash", { length: 255 }).notNull(),
  avatarUrl: text("avatarUrl"),
  currentWorkspaceId: int("currentWorkspaceId"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});
export type User = typeof users.$inferSelect;

export const passwordResets = mysqlTable("password_resets", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  tokenHash: varchar("tokenHash", { length: 128 }).notNull().unique(),
  expiresAt: timestamp("expiresAt").notNull(),
  usedAt: timestamp("usedAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const workspaces = mysqlTable("workspaces", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 160 }).notNull(),
  ownerId: int("ownerId").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const members = mysqlTable(
  "members",
  {
    id: int("id").autoincrement().primaryKey(),
    workspaceId: int("workspaceId").notNull(),
    userId: int("userId").notNull(),
    role: mysqlEnum("role", ROLES).notNull(),
    /** null = all brands in the workspace */
    brandIds: json("brandIds").$type<number[] | null>(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  t => [uniqueIndex("members_ws_user").on(t.workspaceId, t.userId)],
);

export const invites = mysqlTable("invites", {
  id: int("id").autoincrement().primaryKey(),
  workspaceId: int("workspaceId").notNull(),
  email: varchar("email", { length: 320 }).notNull(),
  role: mysqlEnum("role", ROLES).notNull(),
  brandIds: json("brandIds").$type<number[]>().notNull(),
  clientId: int("clientId"),
  token: varchar("token", { length: 64 }).notNull().unique(),
  status: mysqlEnum("status", ["pending", "accepted", "expired"]).default("pending").notNull(),
  invitedBy: int("invitedBy").notNull(),
  acceptedBy: int("acceptedBy"),
  expiresAt: timestamp("expiresAt").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const clients = mysqlTable("clients", {
  id: int("id").autoincrement().primaryKey(),
  workspaceId: int("workspaceId").notNull(),
  company: varchar("company", { length: 160 }).notNull(),
  contactName: varchar("contactName", { length: 160 }).notNull(),
  contactEmail: varchar("contactEmail", { length: 320 }).notNull(),
  brandIds: json("brandIds").$type<number[]>().notNull(),
  userId: int("userId"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type BrandColors = { primary: string; secondary: string; accent: string };
export type BrandFonts = { heading: string; body: string };

export const brands = mysqlTable("brands", {
  id: int("id").autoincrement().primaryKey(),
  workspaceId: int("workspaceId").notNull(),
  name: varchar("name", { length: 160 }).notNull(),
  logoUrl: text("logoUrl"),
  colors: json("colors").$type<BrandColors>(),
  fonts: json("fonts").$type<BrandFonts>(),
  language: mysqlEnum("language", ["Kannada", "English", "Hindi"]),
  platforms: json("platforms").$type<string[]>(),
  audience: text("audience"),
  tone: varchar("tone", { length: 255 }),
  description: text("description"),
  profileComplete: int("profileComplete").default(0).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type Brand = typeof brands.$inferSelect;

export const niches = mysqlTable("niches", {
  id: int("id").autoincrement().primaryKey(),
  brandId: int("brandId").notNull(),
  name: varchar("name", { length: 160 }).notNull(),
  instructions: text("instructions"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const trendRuns = mysqlTable("trend_runs", {
  id: int("id").autoincrement().primaryKey(),
  brandId: int("brandId").notNull(),
  nicheId: int("nicheId").notNull(),
  status: mysqlEnum("status", ["searching", "finding", "fact_checking", "done", "failed"])
    .default("searching")
    .notNull(),
  progress: int("progress").default(0).notNull(),
  message: text("message"),
  provider: varchar("provider", { length: 64 }),
  sourceCount: int("sourceCount").default(0).notNull(),
  topicCount: int("topicCount").default(0).notNull(),
  createdBy: int("createdBy").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  finishedAt: timestamp("finishedAt"),
});

export type TopicSource = { title: string; url: string; publisher?: string };

export const topics = mysqlTable(
  "topics",
  {
    id: int("id").autoincrement().primaryKey(),
    runId: int("runId"),
    brandId: int("brandId").notNull(),
    title: varchar("title", { length: 400 }).notNull(),
    whyTrending: text("whyTrending"),
    hook: text("hook"),
    sources: json("sources").$type<TopicSource[]>(),
    factCheck: mysqlEnum("factCheck", ["verified", "needs_check"]).default("needs_check").notNull(),
    factCheckNote: text("factCheckNote"),
    score: int("score").default(50).notNull(),
    status: mysqlEnum("status", ["new", "picked", "backlog"]).default("new").notNull(),
    origin: varchar("origin", { length: 32 }).default("trending").notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  t => [index("topics_brand").on(t.brandId)],
);

export const batches = mysqlTable("batches", {
  id: int("id").autoincrement().primaryKey(),
  brandId: int("brandId").notNull(),
  /** YYYY-MM-DD (Monday) */
  weekStart: varchar("weekStart", { length: 10 }).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const REEL_STATUSES = ["on_track", "overdue", "changes_requested", "approved", "scheduled"] as const;

export const reels = mysqlTable("reels", {
  id: int("id").autoincrement().primaryKey(),
  batchId: int("batchId").notNull(),
  brandId: int("brandId").notNull(),
  topicId: int("topicId"),
  title: varchar("title", { length: 400 }).notNull(),
  currentStage: int("currentStage").default(1).notNull(),
  assigneeIds: json("assigneeIds").$type<number[]>(),
  status: mysqlEnum("status", REEL_STATUSES).default("on_track").notNull(),
  position: int("position").default(0).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export const reelStageData = mysqlTable(
  "reel_stage_data",
  {
    id: int("id").autoincrement().primaryKey(),
    reelId: int("reelId").notNull(),
    stage: int("stage").notNull(),
    fields: json("fields").$type<Record<string, unknown>>(),
    done: boolean("done").default(false).notNull(),
    doneBy: int("doneBy"),
    doneAt: timestamp("doneAt"),
  },
  t => [uniqueIndex("rsd_reel_stage").on(t.reelId, t.stage)],
);

export const reelComments = mysqlTable("reel_comments", {
  id: int("id").autoincrement().primaryKey(),
  reelId: int("reelId").notNull(),
  userId: int("userId").notNull(),
  stage: int("stage"),
  body: text("body").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const folders = mysqlTable(
  "folders",
  {
    id: int("id").autoincrement().primaryKey(),
    brandId: int("brandId").notNull(),
    parentId: int("parentId"),
    name: varchar("name", { length: 255 }).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  t => [index("folders_brand_parent").on(t.brandId, t.parentId)],
);

export const files = mysqlTable(
  "files",
  {
    id: int("id").autoincrement().primaryKey(),
    brandId: int("brandId").notNull(),
    folderId: int("folderId"),
    reelId: int("reelId"),
    stage: int("stage"),
    name: varchar("name", { length: 255 }).notNull(),
    mimeType: varchar("mimeType", { length: 160 }).notNull(),
    type: mysqlEnum("type", ["image", "video", "audio", "pdf", "doc", "text"]).notNull(),
    size: bigint("size", { mode: "number" }).notNull(),
    url: text("url").notNull(),
    storageKey: varchar("storageKey", { length: 512 }),
    uploadedBy: int("uploadedBy").notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  t => [index("files_brand_folder").on(t.brandId, t.folderId)],
);

export const approvals = mysqlTable("approvals", {
  id: int("id").autoincrement().primaryKey(),
  reelId: int("reelId").notNull(),
  reviewerId: int("reviewerId").notNull(),
  decision: mysqlEnum("decision", ["approved", "changes_requested"]).notNull(),
  comment: text("comment"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const schedules = mysqlTable("schedules", {
  id: int("id").autoincrement().primaryKey(),
  reelId: int("reelId").notNull().unique(),
  brandId: int("brandId").notNull(),
  date: varchar("date", { length: 10 }).notNull(),
  platforms: json("platforms").$type<string[]>().notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const activityLog = mysqlTable(
  "activity_log",
  {
    id: int("id").autoincrement().primaryKey(),
    workspaceId: int("workspaceId").notNull(),
    brandId: int("brandId"),
    userId: int("userId").notNull(),
    action: varchar("action", { length: 255 }).notNull(),
    entity: varchar("entity", { length: 64 }).notNull(),
    entityId: int("entityId"),
    reelId: int("reelId"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  t => [index("activity_ws").on(t.workspaceId, t.createdAt)],
);

export const INTEGRATION_PROVIDERS = [
  "openai",
  "anthropic",
  "gemini",
  "openrouter",
  "apify",
  "firecrawl",
  "mcp",
] as const;
export type IntegrationProvider = (typeof INTEGRATION_PROVIDERS)[number];

export const integrations = mysqlTable(
  "integrations",
  {
    id: int("id").autoincrement().primaryKey(),
    workspaceId: int("workspaceId").notNull(),
    provider: mysqlEnum("provider", INTEGRATION_PROVIDERS).notNull(),
    secretEnc: text("secretEnc").notNull(),
    last4: varchar("last4", { length: 8 }),
    status: mysqlEnum("status", ["connected", "not_connected"]).default("not_connected").notNull(),
    lastError: text("lastError"),
    lastTestedAt: timestamp("lastTestedAt"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  t => [uniqueIndex("integrations_ws_provider").on(t.workspaceId, t.provider)],
);
