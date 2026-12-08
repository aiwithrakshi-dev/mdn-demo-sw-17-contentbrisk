import { and, eq } from "drizzle-orm";
import { integrations, type IntegrationProvider } from "../../drizzle/schema";
import { invokeLLM } from "../_core/llm";
import { decryptSecret } from "../auth";
import { db } from "../db";

export type ChatMessage = { role: "system" | "user" | "assistant"; content: string };

const BUILTIN_MODEL = "gemini-3-flash-preview";

function stripFence(text: string): string {
  let t = text.trim();
  if (t.startsWith("```")) t = t.replace(/^```[a-zA-Z]*\s*/, "").replace(/```\s*$/, "");
  const first = t.indexOf("{");
  const last = t.lastIndexOf("}");
  if (first !== -1 && last > first) t = t.slice(first, last + 1);
  return t;
}

export function parseJson<T>(text: string): T {
  return JSON.parse(stripFence(text)) as T;
}

async function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: NodeJS.Timeout;
  const t = new Promise<never>((_, rej) => {
    timer = setTimeout(() => rej(new Error(`${label} timed out`)), ms);
  });
  try {
    return await Promise.race([p, t]);
  } finally {
    clearTimeout(timer!);
  }
}

async function builtinChat(messages: ChatMessage[], json: boolean): Promise<string> {
  const run = async (fmt: boolean) => {
    const res = await invokeLLM({
      model: BUILTIN_MODEL,
      messages,
      ...(fmt ? { responseFormat: { type: "json_object" as const } } : {}),
      maxTokens: 16000,
    });
    const c = res.choices?.[0]?.message?.content;
    return typeof c === "string" ? c : Array.isArray(c) ? c.map(p => ("text" in p ? p.text : "")).join("") : "";
  };
  let out = await run(json);
  if (!out.trim() && json) out = await run(false);
  if (!out.trim()) throw new Error("The built-in AI returned no content");
  return out;
}

async function openAICompatChat(base: string, key: string, model: string, messages: ChatMessage[], json: boolean, extraHeaders: Record<string, string> = {}) {
  const res = await fetch(`${base}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}`, ...extraHeaders },
    body: JSON.stringify({ model, messages, ...(json ? { response_format: { type: "json_object" } } : {}) }),
  });
  const body = (await res.json().catch(() => ({}))) as { error?: { message?: string }; choices?: { message?: { content?: string } }[] };
  if (!res.ok || body.error) throw new Error(body.error?.message ?? `HTTP ${res.status}`);
  const out = body.choices?.[0]?.message?.content ?? "";
  if (!out.trim()) throw new Error("Empty completion");
  return out;
}

async function anthropicChat(key: string, messages: ChatMessage[]) {
  const system = messages.filter(m => m.role === "system").map(m => m.content).join("\n\n");
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({
      model: "claude-sonnet-4-5",
      max_tokens: 12000,
      system,
      messages: messages.filter(m => m.role !== "system").map(m => ({ role: m.role, content: m.content })),
    }),
  });
  const body = (await res.json().catch(() => ({}))) as { error?: { message?: string }; content?: { type: string; text?: string }[] };
  if (!res.ok || body.error) throw new Error(body.error?.message ?? `HTTP ${res.status}`);
  const out = (body.content ?? []).map(c => c.text ?? "").join("");
  if (!out.trim()) throw new Error("Empty completion");
  return out;
}

const LLM_PROVIDERS: IntegrationProvider[] = ["openai", "anthropic", "gemini", "openrouter"];

async function callProvider(provider: IntegrationProvider, key: string, messages: ChatMessage[], json: boolean) {
  switch (provider) {
    case "openai":
      return openAICompatChat("https://api.openai.com/v1", key, "gpt-4o-mini", messages, json);
    case "gemini":
      return openAICompatChat("https://generativelanguage.googleapis.com/v1beta/openai", key, "gemini-2.0-flash", messages, json);
    case "openrouter":
      return openAICompatChat("https://openrouter.ai/api/v1", key, "openai/gpt-4o-mini", messages, json);
    case "anthropic":
      return anthropicChat(key, messages);
    default:
      throw new Error("Not an LLM provider");
  }
}

export async function connectedSecrets(workspaceId: number): Promise<Partial<Record<IntegrationProvider, string>>> {
  const d = await db();
  const rows = await d
    .select()
    .from(integrations)
    .where(and(eq(integrations.workspaceId, workspaceId), eq(integrations.status, "connected")));
  const out: Partial<Record<IntegrationProvider, string>> = {};
  for (const r of rows) {
    try {
      out[r.provider] = await decryptSecret(r.secretEnc);
    } catch {
      /* unreadable secret: ignore */
    }
  }
  return out;
}

/** Uses the workspace's connected AI provider first, then falls back to the built-in AI. */
export async function chat(
  workspaceId: number,
  messages: ChatMessage[],
  opts: { json?: boolean; timeoutMs?: number } = {},
): Promise<{ text: string; provider: string }> {
  const json = opts.json ?? true;
  const secrets = await connectedSecrets(workspaceId);
  for (const p of LLM_PROVIDERS) {
    const key = secrets[p];
    if (!key) continue;
    try {
      const text = await withTimeout(callProvider(p, key, messages, json), opts.timeoutMs ?? 180_000, p);
      return { text, provider: p };
    } catch (error) {
      console.warn(`[ai] ${p} failed, falling back`, (error as Error).message);
    }
  }
  const text = await withTimeout(builtinChat(messages, json), opts.timeoutMs ?? 240_000, "built-in AI");
  return { text, provider: "built-in" };
}

/* --------------------------------------------------------- integrations */

export async function testIntegration(provider: IntegrationProvider, secret: string): Promise<{ ok: boolean; message: string }> {
  try {
    let res: Response;
    switch (provider) {
      case "openai":
        res = await fetch("https://api.openai.com/v1/models", { headers: { Authorization: `Bearer ${secret}` } });
        break;
      case "anthropic":
        res = await fetch("https://api.anthropic.com/v1/models", { headers: { "x-api-key": secret, "anthropic-version": "2023-06-01" } });
        break;
      case "gemini":
        res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(secret)}`);
        break;
      case "openrouter":
        res = await fetch("https://openrouter.ai/api/v1/key", { headers: { Authorization: `Bearer ${secret}` } });
        break;
      case "apify":
        res = await fetch("https://api.apify.com/v2/users/me", { headers: { Authorization: `Bearer ${secret}` } });
        break;
      case "firecrawl":
        res = await fetch("https://api.firecrawl.dev/v1/team/credit-usage", { headers: { Authorization: `Bearer ${secret}` } });
        break;
      case "mcp": {
        if (!/^https?:\/\//.test(secret)) return { ok: false, message: "Enter a valid http(s) MCP server URL." };
        res = await fetch(secret, {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "initialize",
            params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "ContentBrisk", version: "0.1" } },
          }),
        });
        break;
      }
    }
    if (res.ok) return { ok: true, message: "Connection successful." };
    const text = await res.text().catch(() => "");
    let msg = `HTTP ${res.status}`;
    try {
      const j = JSON.parse(text);
      msg = j?.error?.message ?? j?.error ?? j?.message ?? msg;
    } catch {
      /* not json */
    }
    return { ok: false, message: typeof msg === "string" ? msg.slice(0, 300) : `HTTP ${res.status}` };
  } catch (error) {
    return { ok: false, message: (error as Error).message.slice(0, 300) };
  }
}

export async function firecrawlSearch(key: string, query: string, limit = 8) {
  const res = await fetch("https://api.firecrawl.dev/v1/search", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({ query, limit, tbs: "qdr:w" }),
  });
  if (!res.ok) return [];
  const body = (await res.json().catch(() => ({}))) as { data?: { url: string; title?: string; description?: string }[] };
  return (body.data ?? []).filter(x => x.url).map(x => ({ title: x.title ?? x.url, url: x.url, publisher: new URL(x.url).hostname.replace(/^www\./, ""), snippet: x.description ?? "" }));
}
