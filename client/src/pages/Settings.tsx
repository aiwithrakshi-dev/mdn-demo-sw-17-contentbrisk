import { ConfirmDialog, LoadingButton, PageHeader } from "@/components/app/common";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { errMsg } from "@/lib/session";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { Bot, Eye, EyeOff, Globe, KeyRound, PlugZap, Server, Trash2 } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";

const PROVIDERS: Record<string, { name: string; kind: string; placeholder: string; icon: typeof Bot; help: string }> = {
  openai: { name: "OpenAI", kind: "AI model", placeholder: "sk-…", icon: Bot, help: "Used first for Trending research when connected." },
  anthropic: { name: "Anthropic", kind: "AI model", placeholder: "sk-ant-…", icon: Bot, help: "Claude models for research and fact-checking." },
  gemini: { name: "Google Gemini", kind: "AI model", placeholder: "AIza…", icon: Bot, help: "Gemini via Google AI Studio key." },
  openrouter: { name: "OpenRouter", kind: "AI model", placeholder: "sk-or-…", icon: Bot, help: "Any model through OpenRouter." },
  apify: { name: "Apify", kind: "Scraping", placeholder: "apify_api_…", icon: Globe, help: "Social and web scraping actors." },
  firecrawl: { name: "Firecrawl", kind: "Web search", placeholder: "fc-…", icon: Globe, help: "Adds Firecrawl web search results to Trending sources." },
  mcp: { name: "MCP server", kind: "Tools", placeholder: "https://your-mcp-server.example.com/mcp", icon: Server, help: "Streamable HTTP MCP endpoint URL." },
};

function IntegrationRow({ row }: { row: { provider: string; configured: boolean; masked: string; status: string; lastError: string | null; lastTestedAt: Date | null } }) {
  const meta = PROVIDERS[row.provider];
  const [value, setValue] = React.useState("");
  const [show, setShow] = React.useState(false);
  const [editing, setEditing] = React.useState(!row.configured);
  const [confirm, setConfirm] = React.useState(false);
  const utils = trpc.useUtils();
  React.useEffect(() => setEditing(!row.configured), [row.configured]);
  const save = trpc.settings.saveIntegration.useMutation({
    onSuccess: r => {
      if (r.ok) toast.success(`${meta.name} connected`);
      else toast.error(`${meta.name} saved but not connected: ${r.message}`);
      setValue("");
      setEditing(false);
      void utils.settings.integrations.invalidate();
    },
    onError: e => toast.error(errMsg(e)),
  });
  const test = trpc.settings.testIntegration.useMutation({
    onSuccess: r => {
      if (r.ok) toast.success(`${meta.name}: ${r.message}`);
      else toast.error(`${meta.name}: ${r.message}`);
      void utils.settings.integrations.invalidate();
    },
    onError: e => toast.error(errMsg(e)),
  });
  const remove = trpc.settings.removeIntegration.useMutation({
    onSuccess: () => { toast.success(`${meta.name} removed`); setConfirm(false); void utils.settings.integrations.invalidate(); },
    onError: e => toast.error(errMsg(e)),
  });
  const connected = row.status === "connected";
  return (
    <div className="surface p-4">
      <div className="flex flex-wrap items-start gap-3">
        <div className="grid h-10 w-10 place-items-center rounded-xl bg-white/[0.05]"><meta.icon className="h-5 w-5 text-tally" /></div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold">{meta.name}</span>
            <span className="text-xs text-muted-foreground">{meta.kind}</span>
            <Badge variant="outline" className={cn(connected ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300" : "text-muted-foreground")}>{connected ? "Connected" : "Not connected"}</Badge>
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">{meta.help}</p>
          {row.configured && !editing && <p className="mt-2 font-mono text-xs text-zinc-400">{row.masked}</p>}
          {row.lastError && !connected && <p className="mt-1 text-xs text-red-300">Last test: {row.lastError}</p>}
        </div>
        {row.configured && !editing && (
          <div className="flex flex-wrap gap-2">
            <LoadingButton size="sm" variant="secondary" loading={test.isPending} onClick={() => test.mutate({ provider: row.provider as never })}><PlugZap className="h-3.5 w-3.5" /> Test connection</LoadingButton>
            <Button size="sm" variant="ghost" onClick={() => setEditing(true)}>Replace</Button>
            <Button size="icon" variant="ghost" className="h-8 w-8 hover:text-red-400" aria-label="Remove" onClick={() => setConfirm(true)}><Trash2 className="h-3.5 w-3.5" /></Button>
          </div>
        )}
      </div>
      {editing && (
        <form
          className="mt-3 flex flex-col gap-2 sm:flex-row"
          onSubmit={e => {
            e.preventDefault();
            if (value.trim().length < 8) return toast.error(row.provider === "mcp" ? "Enter the MCP server URL" : "Enter a valid API key");
            save.mutate({ provider: row.provider as never, secret: value.trim() });
          }}
        >
          <div className="relative flex-1">
            <Input type={show || row.provider === "mcp" ? "text" : "password"} value={value} onChange={e => setValue(e.target.value)} placeholder={meta.placeholder} autoComplete="off" className="pr-10 font-mono text-sm" />
            {row.provider !== "mcp" && (
              <button type="button" onClick={() => setShow(s => !s)} className="absolute inset-y-0 right-0 grid w-10 place-items-center text-muted-foreground" aria-label={show ? "Hide key" : "Show key"}>
                {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            )}
          </div>
          <LoadingButton type="submit" loading={save.isPending}><KeyRound className="h-4 w-4" /> Save & test</LoadingButton>
          {row.configured && <Button type="button" variant="ghost" onClick={() => { setEditing(false); setValue(""); }}>Cancel</Button>}
        </form>
      )}
      <ConfirmDialog open={confirm} onOpenChange={setConfirm} destructive title={`Remove ${meta.name}?`} description="Trending falls back to the built-in AI." confirmLabel="Remove" loading={remove.isPending} onConfirm={() => remove.mutate({ provider: row.provider as never })} />
    </div>
  );
}

export default function Settings() {
  const ws = trpc.settings.workspace.useQuery();
  const ints = trpc.settings.integrations.useQuery();
  const [name, setName] = React.useState("");
  const utils = trpc.useUtils();
  React.useEffect(() => { if (ws.data) setName(ws.data.name); }, [ws.data]);
  const rename = trpc.settings.renameWorkspace.useMutation({
    onSuccess: () => { toast.success("Studio renamed"); void utils.invalidate(); },
    onError: e => toast.error(errMsg(e)),
  });
  const anyLlm = ints.data?.some(i => ["openai", "anthropic", "gemini", "openrouter"].includes(i.provider) && i.status === "connected");
  return (
    <>
      <PageHeader title="Settings" description="Studio settings and AI integrations." />
      <Tabs defaultValue="integrations">
        <TabsList>
          <TabsTrigger value="integrations">Integrations</TabsTrigger>
          <TabsTrigger value="studio">Studio</TabsTrigger>
        </TabsList>
        <TabsContent value="integrations" className="mt-4 space-y-3">
          <div className="surface flex items-center gap-3 border-tally/25 bg-tally/[0.05] p-4">
            <Bot className="h-5 w-5 shrink-0 text-tally" />
            <p className="text-sm">
              <span className="font-semibold">Built-in AI is always on.</span>{" "}
              <span className="text-muted-foreground">{anyLlm ? "Your connected model is used first; the built-in AI is the fallback, so Trending always works." : "Add your own keys below to use your preferred model — otherwise the built-in AI powers Trending."}</span>
            </p>
          </div>
          {ints.isLoading && <Skeleton className="h-64" />}
          {ints.data?.map(r => <IntegrationRow key={r.provider} row={r} />)}
        </TabsContent>
        <TabsContent value="studio" className="mt-4">
          <div className="surface max-w-lg space-y-4 p-5">
            <div className="space-y-1.5">
              <Label htmlFor="ws-name">Studio name</Label>
              <Input id="ws-name" value={name} onChange={e => setName(e.target.value)} />
            </div>
            <LoadingButton loading={rename.isPending} disabled={!name.trim() || name === ws.data?.name} onClick={() => rename.mutate({ name: name.trim() })}>Save</LoadingButton>
          </div>
        </TabsContent>
      </Tabs>
    </>
  );
}
