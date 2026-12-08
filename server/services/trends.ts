import { and, eq, inArray, lt } from "drizzle-orm";
import { brands, niches, topics, trendRuns, type TopicSource } from "../../drizzle/schema";
import { db } from "../db";
import { chat, connectedSecrets, firecrawlSearch, parseJson } from "./providers";

type SourceItem = { title: string; url: string; publisher: string; published?: string; snippet?: string };

const TARGET = 30;

function decode(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/<[^>]+>/g, "")
    .trim();
}

async function googleNews(query: string, lang: string): Promise<SourceItem[]> {
  const hl = lang === "Hindi" ? "hi" : "en-IN";
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query + " when:7d")}&hl=${hl}&gl=IN&ceid=IN:${lang === "Hindi" ? "hi" : "en"}`;
  try {
    const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 ContentBrisk/0.1" }, signal: AbortSignal.timeout(15000) });
    if (!res.ok) return [];
    const xml = await res.text();
    const items = xml.split("<item>").slice(1);
    return items.slice(0, 20).map(raw => {
      const get = (tag: string) => decode(raw.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`))?.[1] ?? "");
      const publisher = get("source");
      let title = get("title");
      if (publisher && title.endsWith(` - ${publisher}`)) title = title.slice(0, -(publisher.length + 3));
      return { title, url: get("link"), publisher: publisher || "Google News", published: get("pubDate") };
    }).filter(i => i.title && i.url.startsWith("http"));
  } catch {
    return [];
  }
}

async function hackerNews(query: string): Promise<SourceItem[]> {
  try {
    const since = Math.floor(Date.now() / 1000) - 7 * 86400;
    const res = await fetch(
      `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(query)}&tags=story&numericFilters=created_at_i>${since}&hitsPerPage=10`,
      { signal: AbortSignal.timeout(12000) },
    );
    if (!res.ok) return [];
    const body = (await res.json()) as { hits?: { title?: string; url?: string; objectID: string; created_at?: string }[] };
    return (body.hits ?? [])
      .filter(h => h.title)
      .map(h => ({
        title: h.title!,
        url: h.url || `https://news.ycombinator.com/item?id=${h.objectID}`,
        publisher: h.url ? new URL(h.url).hostname.replace(/^www\./, "") : "Hacker News",
        published: h.created_at,
      }));
  } catch {
    return [];
  }
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(w => w.length > 2);

export function similar(a: string, b: string): boolean {
  const A = new Set(norm(a));
  const B = new Set(norm(b));
  if (!A.size || !B.size) return false;
  let inter = 0;
  A.forEach(w => B.has(w) && inter++);
  return inter / Math.min(A.size, B.size) >= 0.7 || inter / new Set([...A, ...B]).size >= 0.5;
}

async function setRun(id: number, patch: Partial<typeof trendRuns.$inferInsert>) {
  const d = await db();
  await d.update(trendRuns).set(patch).where(eq(trendRuns.id, id));
}

type DraftTopic = { title: string; why_trending: string; hook: string; source_ids: number[]; score: number };

export async function runTrendResearch(runId: number, workspaceId: number) {
  const d = await db();
  try {
    const run = (await d.select().from(trendRuns).where(eq(trendRuns.id, runId)).limit(1))[0]!;
    const brand = (await d.select().from(brands).where(eq(brands.id, run.brandId)).limit(1))[0]!;
    const niche = (await d.select().from(niches).where(eq(niches.id, run.nicheId)).limit(1))[0]!;
    const existing = await d.select({ title: topics.title }).from(topics).where(eq(topics.brandId, brand.id));
    const existingTitles = existing.map(e => e.title);

    const profile = [
      `Brand: ${brand.name}`,
      `Language: ${brand.language ?? "English"}`,
      `Platforms: ${(brand.platforms ?? []).join(", ")}`,
      `Audience: ${brand.audience ?? ""}`,
      `Tone: ${brand.tone ?? ""}`,
      `Description: ${brand.description ?? ""}`,
      `Niche: ${niche.name}`,
      `Niche instructions: ${niche.instructions ?? ""}`,
    ].join("\n");

    /* 1. Searching sources ------------------------------------------------ */
    await setRun(runId, { status: "searching", progress: 5, message: "Planning search queries…" });
    let queries: string[] = [];
    try {
      const { text } = await chat(workspaceId, [
        { role: "system", content: "You plan live web news searches for a short-form video research team. Reply with JSON only." },
        {
          role: "user",
          content: `${profile}\n\nWrite 8 short, distinct English news search queries (2–5 words each) that will surface what is trending THIS WEEK for this niche. Return {"queries": string[]}.`,
        },
      ], { timeoutMs: 60_000 });
      queries = parseJson<{ queries: string[] }>(text).queries.filter(q => typeof q === "string" && q.trim()).slice(0, 8);
    } catch {
      /* heuristic fallback below */
    }
    if (queries.length < 3) {
      queries = [niche.name, `${niche.name} news`, `${niche.name} India`, "new AI tools", "AI launch this week", "generative AI update"];
    }

    await setRun(runId, { progress: 12, message: `Searching ${queries.length} live news queries…` });
    const secrets = await connectedSecrets(workspaceId);
    const results = await Promise.all([
      ...queries.map(q => googleNews(q, brand.language ?? "English")),
      ...queries.slice(0, 3).map(q => hackerNews(q)),
      ...(secrets.firecrawl ? queries.slice(0, 3).map(q => firecrawlSearch(secrets.firecrawl!, q)) : []),
    ]);
    const seen = new Set<string>();
    const pool: SourceItem[] = [];
    for (const list of results) {
      for (const item of list) {
        const k = item.title.toLowerCase().slice(0, 80);
        if (seen.has(k) || seen.has(item.url)) continue;
        seen.add(k);
        seen.add(item.url);
        pool.push(item);
      }
    }
    const sources = pool.slice(0, 160);
    if (sources.length < 10) throw new Error("Live web search returned too few sources. Try again in a minute.");
    await setRun(runId, { progress: 35, sourceCount: sources.length, message: `Found ${sources.length} live sources` });

    /* 2. Finding topics --------------------------------------------------- */
    await setRun(runId, { status: "finding", progress: 40, message: "AI is clustering sources into topics…" });
    const sourceList = sources.map((s, i) => `[${i}] ${s.title} — ${s.publisher}${s.published ? ` (${s.published})` : ""}`).join("\n");
    const lang = brand.language ?? "English";
    const collected: (DraftTopic & { sourcesResolved: TopicSource[] })[] = [];
    let provider = "built-in";

    for (let attempt = 0; attempt < 3 && collected.length < TARGET; attempt++) {
      const need = TARGET - collected.length;
      const avoid = [...existingTitles, ...collected.map(c => c.title)].slice(-200);
      const { text, provider: p } = await chat(workspaceId, [
        {
          role: "system",
          content:
            "You are a senior trend researcher for Instagram Reels / YouTube Shorts. You only use the numbered live sources provided. Never invent sources or facts. Reply with JSON only.",
        },
        {
          role: "user",
          content: `${profile}\n\nLIVE SOURCES (last 7 days):\n${sourceList}\n\nTOPICS ALREADY USED — do NOT repeat or rephrase these:\n${avoid.map(t => `- ${t}`).join("\n") || "(none)"}\n\nPropose exactly ${need} distinct Reel topics for this brand and niche. Each topic must be grounded in 1–3 of the sources above (use their [index]).\nRules: every topic must clearly fit the niche and follow the niche instructions — skip unrelated entertainment, politics or celebrity stories; title in English (max 90 chars); why_trending = 1–2 sentences citing what happened; hook = a scroll-stopping opening line in ${lang}${lang === "Kannada" ? " (Kannada script)" : lang === "Hindi" ? " (Devanagari)" : ""}; score = trend strength 0–100 (recency, buzz, fit with niche and audience — off-niche topics score below 40).\nReturn {"topics":[{"title":string,"why_trending":string,"hook":string,"source_ids":number[],"score":number}]}`,
        },
      ]);
      provider = p;
      let drafts: DraftTopic[] = [];
      try {
        drafts = parseJson<{ topics: DraftTopic[] }>(text).topics ?? [];
      } catch {
        drafts = [];
      }
      for (const t of drafts) {
        if (!t?.title || collected.length >= TARGET) continue;
        const ids = (Array.isArray(t.source_ids) ? t.source_ids : []).filter(i => Number.isInteger(i) && i >= 0 && i < sources.length);
        if (ids.length === 0) continue;
        if (existingTitles.some(e => similar(e, t.title)) || collected.some(c => similar(c.title, t.title))) continue;
        collected.push({
          ...t,
          score: Math.max(0, Math.min(100, Math.round(Number(t.score) || 50))),
          sourcesResolved: Array.from(new Set(ids)).slice(0, 3).map(i => ({ title: sources[i].title, url: sources[i].url, publisher: sources[i].publisher })),
        });
      }
      await setRun(runId, { progress: Math.min(70, 40 + Math.round((collected.length / TARGET) * 30)), message: `Drafted ${collected.length} / ${TARGET} topics`, provider });
    }
    if (collected.length === 0) throw new Error("The AI could not produce topics from the sources. Please retry.");

    /* 3. Fact-checking ---------------------------------------------------- */
    await setRun(runId, { status: "fact_checking", progress: 75, message: "Fact-checking every topic against its sources…" });
    const verdicts = new Map<number, { verdict: string; note: string }>();
    try {
      const { text } = await chat(workspaceId, [
        { role: "system", content: "You are a strict fact-checker. Judge only from the source headlines and publishers given. Reply with JSON only." },
        {
          role: "user",
          content: `For each topic decide "verified" when its claim is directly supported by its source headlines from credible publishers (ideally 2+ independent ones), otherwise "needs_check". Give a one-sentence note.\n\n${collected
            .map((c, i) => `#${i}: ${c.title}\nClaim: ${c.why_trending}\nSources: ${c.sourcesResolved.map(s => `${s.title} (${s.publisher})`).join(" | ")}`)
            .join("\n\n")}\n\nReturn {"checks":[{"id":number,"verdict":"verified"|"needs_check","note":string}]}`,
        },
      ]);
      for (const c of parseJson<{ checks: { id: number; verdict: string; note: string }[] }>(text).checks ?? []) {
        if (Number.isInteger(c.id)) verdicts.set(c.id, { verdict: c.verdict, note: c.note });
      }
    } catch {
      /* default needs_check */
    }
    await setRun(runId, { progress: 92, message: "Saving topics…" });

    const values = collected.map((c, i) => {
      const v = verdicts.get(i);
      const publishers = new Set(c.sourcesResolved.map(s => s.publisher));
      return {
        runId,
        brandId: brand.id,
        title: c.title.slice(0, 400),
        whyTrending: c.why_trending ?? "",
        hook: c.hook ?? "",
        sources: c.sourcesResolved,
        factCheck: (v?.verdict === "verified" ? "verified" : "needs_check") as "verified" | "needs_check",
        factCheckNote: v?.note ?? (publishers.size > 1 ? "Multiple publishers cover this story." : "Single source — verify before scripting."),
        score: c.score,
        status: "new" as const,
        origin: "trending",
      };
    });
    if (values.length) await d.insert(topics).values(values);
    await setRun(runId, {
      status: "done",
      progress: 100,
      topicCount: values.length,
      finishedAt: new Date(),
      message: `${values.length} topics ready${values.length < TARGET ? ` (only ${values.length} unique topics found)` : ""}`,
      provider,
    });
  } catch (error) {
    console.error("[trends] run failed", error);
    await setRun(runId, { status: "failed", message: (error as Error).message.slice(0, 500), finishedAt: new Date() });
  }
}

/** Marks runs that died with a server restart as failed. */
export async function failStaleRuns() {
  const d = await db();
  await d
    .update(trendRuns)
    .set({ status: "failed", message: "Research was interrupted. Please run it again.", finishedAt: new Date() })
    .where(and(inArray(trendRuns.status, ["searching", "finding", "fact_checking"]), lt(trendRuns.createdAt, new Date(Date.now() - 15 * 60 * 1000))));
}
