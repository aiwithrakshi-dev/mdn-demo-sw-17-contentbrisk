// Shared between server and client: the 7-day production pipeline.

export type StageRole = "admin" | "producer" | "editor" | "client";

export type MediaRef = { url: string; name?: string; fileId?: number; mimeType?: string };

export type StageDef = {
  n: number;
  key: string;
  name: string;
  day: string;
  dayFull: string;
  owner: string;
  /** roles (besides admin) that may edit the stage fields */
  editRoles: StageRole[];
  required: string;
};

export const STAGES: StageDef[] = [
  { n: 1, key: "research", name: "Research", day: "Mon", dayFull: "Monday", owner: "Content producer", editRoles: ["producer"], required: "Topic, sources, fact-check notes" },
  { n: 2, key: "script", name: "Script", day: "Tue", dayFull: "Tuesday", owner: "Content producer", editRoles: ["producer"], required: "Kannada script, opening hook, one takeaway, on-screen shot list" },
  { n: 3, key: "voice", name: "Voice & Avatar", day: "Wed", dayFull: "Wednesday", owner: "Content producer", editRoles: ["producer"], required: "ElevenLabs Kannada voiceover + HeyGen presenter clip" },
  { n: 4, key: "demo", name: "Demo Footage", day: "Thu", dayFull: "Thursday", owner: "Video editor", editRoles: ["editor"], required: "Demo recordings, each clip mapped to a shot-list line" },
  { n: 5, key: "roughcut", name: "Rough Cut", day: "Fri", dayFull: "Friday", owner: "Video editor", editRoles: ["editor"], required: "Rough cut video (presenter + voiceover + demos)" },
  { n: 6, key: "captions", name: "Captions & Approval", day: "Sat", dayFull: "Saturday", owner: "Editor + Owner/Client", editRoles: ["editor"], required: "Kannada captions, full checklist, approval" },
  { n: 7, key: "schedule", name: "Schedule & Review", day: "Sun", dayFull: "Sunday", owner: "Owner / Producer", editRoles: ["producer"], required: "Date + platforms" },
];

export const PLATFORMS = ["Instagram", "YouTube", "Facebook", "LinkedIn", "X"] as const;

export function stageDef(n: number): StageDef {
  return STAGES[Math.min(Math.max(n, 1), 7) - 1];
}

export function canEditStage(role: StageRole, stage: number): boolean {
  if (role === "admin") return true;
  return stageDef(stage).editRoles.includes(role);
}

/** Approve / request changes at stage 6. */
export function canDecide(role: StageRole): boolean {
  return role === "admin" || role === "client";
}

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const media = (v: unknown): MediaRef | null => {
  if (v && typeof v === "object" && typeof (v as MediaRef).url === "string" && (v as MediaRef).url.trim()) {
    return v as MediaRef;
  }
  return null;
};
const URL_RE = /https?:\/\/[^\s]+/g;

export function extractUrls(text: string): string[] {
  return Array.from(new Set(text.match(URL_RE) ?? []));
}

export type ShotLine = { line: string; visual: string };
export type DemoClip = { media: MediaRef | null; shotIndex: number; note?: string };
export type CommentQuestion = { text: string; sentToBacklog?: boolean };

/** Returns a list of missing requirements. Empty list = ready to mark Done. */
export function validateStage(stage: number, fields: Record<string, unknown> | null | undefined, ctx?: { shotCount?: number; language?: string | null }): string[] {
  const f = fields ?? {};
  const lang = ctx?.language || "Kannada";
  const missing: string[] = [];
  switch (stage) {
    case 1:
      if (!str(f.topic)) missing.push("Topic");
      if (extractUrls(str(f.sources)).length === 0) missing.push("At least one source URL");
      if (!str(f.factCheckNotes)) missing.push("Fact-check notes");
      break;
    case 2: {
      if (!str(f.script)) missing.push(`${lang} script`);
      if (!str(f.hook)) missing.push("Opening hook");
      if (!str(f.takeaway)) missing.push("One takeaway");
      const shots = Array.isArray(f.shotList) ? (f.shotList as ShotLine[]) : [];
      const valid = shots.filter(s => str(s?.line) && str(s?.visual));
      if (valid.length === 0) missing.push("Shot list (script line → visual)");
      else if (valid.length !== shots.length) missing.push("Complete every shot-list row");
      break;
    }
    case 3:
      if (!media(f.voiceover)) missing.push(`ElevenLabs ${lang} voiceover`);
      if (!media(f.presenter)) missing.push("HeyGen presenter clip");
      break;
    case 4: {
      const clips = Array.isArray(f.clips) ? (f.clips as DemoClip[]) : [];
      if (clips.length === 0) missing.push("At least one demo clip");
      const shotCount = ctx?.shotCount ?? Infinity;
      clips.forEach((c, i) => {
        if (!media(c?.media)) missing.push(`Clip ${i + 1}: media`);
        if (typeof c?.shotIndex !== "number" || c.shotIndex < 0 || c.shotIndex >= shotCount) {
          missing.push(`Clip ${i + 1}: map to a shot-list line`);
        }
      });
      break;
    }
    case 5:
      if (!media(f.roughCut)) missing.push("Rough cut video");
      break;
    case 6: {
      if (!str(f.captions)) missing.push(`${lang} captions`);
      const c = (f.checklist ?? {}) as Record<string, boolean>;
      if (!c.pronunciation) missing.push("Checklist: pronunciation");
      if (!c.demoAccuracy) missing.push("Checklist: demo accuracy");
      if (!c.captions) missing.push("Checklist: captions");
      break;
    }
    case 7: {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(str(f.date))) missing.push("Publish date");
      const p = Array.isArray(f.platforms) ? f.platforms : [];
      if (p.length === 0) missing.push("At least one platform");
      break;
    }
  }
  return missing;
}

/* ---------------------------------------------------------------- dates */

export const APP_TZ = "Asia/Kolkata";

/** YYYY-MM-DD for "now" in the studio timezone. */
export function todayStr(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: APP_TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export function addDays(date: string, days: number): string {
  const d = new Date(date + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Monday of the week containing `date`. */
export function mondayOf(date: string): string {
  const d = new Date(date + "T00:00:00Z");
  const dow = (d.getUTCDay() + 6) % 7; // 0 = Monday
  return addDays(date, -dow);
}

/** 1 (Mon) … 7 (Sun) */
export function weekdayIndex(date: string): number {
  const d = new Date(date + "T00:00:00Z");
  return ((d.getUTCDay() + 6) % 7) + 1;
}

export function stageDate(weekStart: string, stage: number): string {
  return addDays(weekStart, stage - 1);
}

export function formatDay(date: string, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" }): string {
  return new Date(date + "T00:00:00Z").toLocaleDateString("en-GB", { timeZone: "UTC", ...opts });
}

export type EffectiveStatus = "on_track" | "overdue" | "changes_requested" | "approved" | "scheduled";

export function effectiveStatus(
  stored: EffectiveStatus,
  weekStart: string,
  currentStage: number,
  currentStageDone: boolean,
  today = todayStr(),
): EffectiveStatus {
  if (stored === "scheduled") return "scheduled";
  if (stored === "changes_requested") return "changes_requested";
  if (!currentStageDone && today > stageDate(weekStart, currentStage)) return "overdue";
  return stored === "overdue" ? "on_track" : stored;
}

export const STATUS_LABEL: Record<EffectiveStatus, string> = {
  on_track: "On track",
  overdue: "Overdue",
  changes_requested: "Changes requested",
  approved: "Approved",
  scheduled: "Scheduled",
};

/* ---------------------------------------------------------------- roles */

export const ROLE_LABEL: Record<StageRole, string> = {
  admin: "Admin",
  producer: "Content producer",
  editor: "Video editor",
  client: "Client reviewer",
};

export type NavKey = "dashboard" | "trending" | "pipeline" | "library" | "brands" | "team" | "approvals" | "settings";

export const ROLE_NAV: Record<StageRole, NavKey[]> = {
  admin: ["dashboard", "trending", "pipeline", "library", "brands", "team", "approvals", "settings"],
  producer: ["dashboard", "trending", "pipeline", "library"],
  editor: ["dashboard", "pipeline", "library"],
  client: ["dashboard", "approvals", "pipeline", "library"],
};

/** Stages a role "owns" for My tasks. */
export const ROLE_STAGES: Record<StageRole, number[]> = {
  admin: [1, 2, 3, 4, 5, 6, 7],
  producer: [1, 2, 3, 7],
  editor: [4, 5, 6],
  client: [6],
};

/* ---------------------------------------------------------------- files */

export const FILE_TYPES = ["image", "video", "audio", "pdf", "doc", "text"] as const;
export type FileType = (typeof FILE_TYPES)[number];

const EXT_TYPE: Record<string, FileType> = {
  jpg: "image", jpeg: "image", png: "image", gif: "image", webp: "image", svg: "image", avif: "image", heic: "image",
  mp4: "video", mov: "video", webm: "video", mkv: "video", m4v: "video",
  mp3: "audio", wav: "audio", m4a: "audio", aac: "audio", ogg: "audio", flac: "audio",
  pdf: "pdf",
  doc: "doc", docx: "doc", ppt: "doc", pptx: "doc", xls: "doc", xlsx: "doc", odt: "doc", rtf: "doc",
  txt: "text", md: "text", srt: "text", vtt: "text", csv: "text", json: "text",
};

export const BLOCKED_EXT = ["exe", "bat", "cmd", "sh", "msi", "dmg", "app", "apk", "com", "scr", "js", "jar", "vbs", "ps1", "dll", "bin", "iso", "deb", "rpm", "php", "py", "html", "htm"];

export const MAX_FILE_BYTES = 200 * 1024 * 1024;

export function classifyFile(name: string, mime: string): FileType | null {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  if (BLOCKED_EXT.includes(ext)) return null;
  const byExt = EXT_TYPE[ext];
  if (!byExt) return null;
  const m = (mime || "").toLowerCase();
  if (m.includes("executable") || m.includes("x-msdownload") || m.includes("x-sh") || m.includes("javascript")) return null;
  return byExt;
}

export const ACCEPT_ATTR = Object.keys(EXT_TYPE).map(e => "." + e).join(",");

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

/* ---------------------------------------------------------------- brand */

export function brandCompletion(b: {
  name?: string | null;
  logoUrl?: string | null;
  colors?: { primary?: string } | null;
  fonts?: { heading?: string; body?: string } | null;
  language?: string | null;
  platforms?: string[] | null;
  audience?: string | null;
  tone?: string | null;
  description?: string | null;
}): { percent: number; missing: string[] } {
  const checks: [string, boolean][] = [
    ["Name", !!b.name?.trim()],
    ["Logo", !!b.logoUrl],
    ["Colors", !!b.colors?.primary],
    ["Fonts", !!(b.fonts?.heading && b.fonts?.body)],
    ["Language", !!b.language],
    ["Platforms", (b.platforms?.length ?? 0) > 0],
    ["Audience", !!b.audience?.trim()],
    ["Tone", !!b.tone?.trim()],
    ["Description", !!b.description?.trim()],
  ];
  const done = checks.filter(c => c[1]).length;
  return { percent: Math.round((done / checks.length) * 100), missing: checks.filter(c => !c[1]).map(c => c[0]) };
}
