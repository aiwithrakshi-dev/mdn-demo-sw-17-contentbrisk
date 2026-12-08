import { ConfirmDialog, EmptyState, LoadingButton, PageHeader } from "@/components/app/common";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useBrand } from "@/contexts/BrandContext";
import { errMsg, timeAgo } from "@/lib/session";
import { trpc } from "@/lib/trpc";
import type { TopicRow } from "@/lib/types";
import { cn } from "@/lib/utils";
import { addDays, formatDay, mondayOf, todayStr } from "@shared/stages";
import { AlertTriangle, ArrowRight, BadgeCheck, Check, ExternalLink, History, Inbox, Loader2, Lock, Search, Sparkles, Trash2 } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { Link, useLocation, useSearch } from "wouter";

const PHASES = [
  { key: "searching", label: "Searching sources" },
  { key: "finding", label: "Finding topics" },
  { key: "fact_checking", label: "Fact-checking" },
  { key: "done", label: "Done" },
] as const;

function ProgressPanel({ run }: { run: { status: string; progress: number; message: string | null; sourceCount: number; topicCount: number; provider: string | null } }) {
  const idx = run.status === "failed" ? -1 : PHASES.findIndex(p => p.key === run.status);
  return (
    <div className={cn("surface p-5", run.status === "failed" && "border-red-500/30")}>
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm font-semibold">
          {run.status === "done" ? <BadgeCheck className="h-4 w-4 text-emerald-400" /> : run.status === "failed" ? <AlertTriangle className="h-4 w-4 text-red-400" /> : <Loader2 className="h-4 w-4 animate-spin text-tally" />}
          {run.status === "failed" ? "Research failed" : run.status === "done" ? "Research complete" : "Researching live…"}
        </div>
        <span className="text-xs tabular-nums text-muted-foreground">{run.progress}%</span>
      </div>
      <Progress value={run.progress} className="mt-3 h-1.5" />
      <ol className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {PHASES.map((p, i) => (
          <li key={p.key} className={cn("flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors", i < idx || run.status === "done" ? "border-emerald-500/20 bg-emerald-500/[0.06] text-emerald-300" : i === idx ? "border-tally/40 bg-tally/10 text-[#ffb39d]" : "border-white/[0.06] text-muted-foreground")}>
            {i < idx || run.status === "done" ? <Check className="h-3.5 w-3.5" /> : i === idx ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <span className="h-1.5 w-1.5 rounded-full bg-white/20" />}
            {p.label}
          </li>
        ))}
      </ol>
      <p className={cn("mt-3 text-xs", run.status === "failed" ? "text-red-300" : "text-muted-foreground")}>
        {run.message}
        {run.sourceCount > 0 && ` · ${run.sourceCount} live sources`}
        {run.provider && ` · AI: ${run.provider}`}
      </p>
    </div>
  );
}

function TopicCard({ t, selected, selectable, onToggle, onDelete, disabledPick }: { t: TopicRow; selected: boolean; selectable: boolean; onToggle: () => void; onDelete?: () => void; disabledPick?: boolean }) {
  return (
    <div className={cn("surface flex gap-3 p-4 transition-colors", selected && "border-tally/50 bg-tally/[0.05]")}>
      <div className="pt-0.5">
        {selectable ? <Checkbox checked={selected} disabled={disabledPick && !selected} onCheckedChange={onToggle} aria-label={`Pick ${t.title}`} /> : <Check className="h-4 w-4 text-emerald-400" />}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-[14.5px] font-bold leading-snug">{t.title}</h3>
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          {t.factCheck === "verified" ? (
            <Badge variant="outline" className="border-emerald-500/30 bg-emerald-500/10 text-emerald-300"><BadgeCheck className="h-3 w-3" /> Verified</Badge>
          ) : (
            <Badge variant="outline" className="border-amber-500/30 bg-amber-500/10 text-amber-300"><AlertTriangle className="h-3 w-3" /> Needs check</Badge>
          )}
          <Badge variant="outline" className="capitalize text-muted-foreground">{t.status === "picked" ? "In pipeline" : t.status}</Badge>
          {t.origin === "comment" && <Badge variant="outline" className="text-sky-300">From comments</Badge>}
        </div>
        {t.whyTrending && <p className="mt-2 text-sm text-zinc-300"><span className="font-semibold text-zinc-200">Why trending: </span>{t.whyTrending}</p>}
        {t.hook && <p className="mt-1 text-sm text-muted-foreground"><span className="font-semibold text-zinc-300">Hook: </span>{t.hook}</p>}
        {t.factCheckNote && <p className="mt-1 text-xs text-muted-foreground">Fact-check: {t.factCheckNote}</p>}
        {(t.sources ?? []).length > 0 && (
          <div className="mt-2 flex flex-col gap-1">
            {(t.sources ?? []).map((s, i) => (
              <a key={i} href={s.url} target="_blank" rel="noreferrer" className="inline-flex min-w-0 items-center gap-1.5 text-xs text-sky-300 hover:underline">
                <ExternalLink className="h-3 w-3 shrink-0" /> <span className="truncate">{s.publisher ? `${s.publisher}: ` : ""}{s.title}</span>
              </a>
            ))}
          </div>
        )}
      </div>
      <div className="flex flex-col items-end gap-2">
        <div className="text-right">
          <div className="text-2xl font-extrabold leading-none tabular-nums">{t.score}</div>
          <div className="day-label mt-1">score</div>
        </div>
        {onDelete && t.status !== "picked" && (
          <Button variant="ghost" size="icon" className="h-7 w-7 hover:text-red-400" aria-label="Delete topic" onClick={onDelete}><Trash2 className="h-3.5 w-3.5" /></Button>
        )}
      </div>
    </div>
  );
}

function useSortFilter(list: TopicRow[]) {
  const [sort, setSort] = React.useState("score_desc");
  const [fact, setFact] = React.useState("all");
  const [status, setStatus] = React.useState("all");
  const [q, setQ] = React.useState("");
  const out = list
    .filter(t => fact === "all" || t.factCheck === fact)
    .filter(t => status === "all" || t.status === status)
    .filter(t => !q.trim() || t.title.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => (sort === "score_desc" ? b.score - a.score : sort === "score_asc" ? a.score - b.score : new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()));
  const controls = (
    <div className="flex flex-wrap items-center gap-2">
      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
        <Input value={q} onChange={e => setQ(e.target.value)} placeholder="Search topics" className="h-9 w-48 pl-8" />
      </div>
      <Select value={sort} onValueChange={setSort}>
        <SelectTrigger className="h-9 w-40"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="score_desc">Score: high → low</SelectItem>
          <SelectItem value="score_asc">Score: low → high</SelectItem>
          <SelectItem value="newest">Newest first</SelectItem>
        </SelectContent>
      </Select>
      <Select value={fact} onValueChange={setFact}>
        <SelectTrigger className="h-9 w-36"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All fact-checks</SelectItem>
          <SelectItem value="verified">Verified</SelectItem>
          <SelectItem value="needs_check">Needs check</SelectItem>
        </SelectContent>
      </Select>
      <Select value={status} onValueChange={setStatus}>
        <SelectTrigger className="h-9 w-36"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All statuses</SelectItem>
          <SelectItem value="new">New</SelectItem>
          <SelectItem value="picked">In pipeline</SelectItem>
          <SelectItem value="backlog">Backlog</SelectItem>
        </SelectContent>
      </Select>
    </div>
  );
  return { out, controls };
}

function SendBacklogDialog({ open, onOpenChange, brandId, topicIds, onDone }: { open: boolean; onOpenChange: (o: boolean) => void; brandId: number; topicIds: number[]; onDone: () => void }) {
  const openBatches = trpc.trending.openBatches.useQuery({ brandId }, { enabled: open });
  const all = trpc.pipeline.batches.useQuery({ brandId }, { enabled: open });
  const [target, setTarget] = React.useState<string>("new");
  const [week, setWeek] = React.useState(mondayOf(todayStr()));
  const utils = trpc.useUtils();
  const [, navigate] = useLocation();
  React.useEffect(() => {
    if (!open) return;
    const used = new Set((all.data ?? []).map(b => b.weekStart));
    let w = mondayOf(todayStr());
    while (used.has(w)) w = addDays(w, 7);
    setWeek(w);
    const fit = (openBatches.data ?? []).find(b => 7 - b.reelCount >= topicIds.length);
    setTarget(fit ? String(fit.id) : "new");
  }, [open, all.data, openBatches.data, topicIds.length]);
  const send = trpc.trending.sendBacklog.useMutation({
    onSuccess: r => {
      toast.success(`${topicIds.length} topic(s) sent to the week of ${formatDay(r.weekStart)}`);
      onOpenChange(false);
      onDone();
      void utils.invalidate();
      navigate(`/pipeline?batch=${r.batchId}`);
    },
    onError: e => toast.error(errMsg(e)),
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Send {topicIds.length} topic(s) to the pipeline</DialogTitle>
          <DialogDescription>Add them to a batch with free slots, or start a new week.</DialogDescription>
        </DialogHeader>
        <RadioGroup value={target} onValueChange={setTarget} className="space-y-2">
          {(openBatches.data ?? []).map(b => {
            const fits = 7 - b.reelCount >= topicIds.length;
            return (
              <label key={b.id} className={cn("flex items-center gap-3 rounded-lg border border-white/10 px-3 py-2.5 text-sm", !fits && "opacity-50")}>
                <RadioGroupItem value={String(b.id)} disabled={!fits} />
                <span className="flex-1">Week of {formatDay(b.weekStart, { day: "numeric", month: "short", year: "numeric" })}</span>
                <span className="text-xs text-muted-foreground">{7 - b.reelCount} free</span>
              </label>
            );
          })}
          <label className="flex items-center gap-3 rounded-lg border border-white/10 px-3 py-2.5 text-sm">
            <RadioGroupItem value="new" />
            <span className="flex-1">New batch</span>
          </label>
        </RadioGroup>
        {target === "new" && (
          <div className="space-y-1.5">
            <Label htmlFor="bweek">Week starting</Label>
            <Input id="bweek" type="date" value={week} onChange={e => setWeek(e.target.value)} />
          </div>
        )}
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <LoadingButton loading={send.isPending} onClick={() => send.mutate({ brandId, topicIds, batchId: target === "new" ? null : Number(target), weekStart: target === "new" ? mondayOf(week) : undefined })}>
            Send to pipeline
          </LoadingButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function Trending() {
  const { brand, brandId } = useBrand();
  const search = new URLSearchParams(useSearch());
  const [, navigate] = useLocation();
  const [tab, setTab] = React.useState(search.get("tab") === "backlog" ? "backlog" : "results");
  const niches = trpc.brands.niches.list.useQuery({ brandId: brandId ?? 0 }, { enabled: !!brandId });
  const runs = trpc.trending.runs.useQuery({ brandId: brandId ?? 0 }, { enabled: !!brandId });
  const [nicheId, setNicheId] = React.useState<string>("");
  const [runId, setRunId] = React.useState<number | null>(null);
  const [confirm, setConfirm] = React.useState(false);
  const [picked, setPicked] = React.useState<number[]>([]);
  const [backlogPicked, setBacklogPicked] = React.useState<number[]>([]);
  const [sendOpen, setSendOpen] = React.useState(false);
  const [toDelete, setToDelete] = React.useState<TopicRow | null>(null);
  const utils = trpc.useUtils();

  React.useEffect(() => {
    if (niches.data?.length && !niches.data.some(n => String(n.id) === nicheId)) setNicheId(String(niches.data[0].id));
  }, [niches.data, nicheId]);
  React.useEffect(() => {
    setRunId(null);
    setPicked([]);
    setBacklogPicked([]);
  }, [brandId]);
  React.useEffect(() => {
    if (runId === null && runs.data?.length) setRunId(runs.data[0].id);
  }, [runs.data, runId]);

  const run = trpc.trending.run.useQuery({ runId: runId ?? 0 }, {
    enabled: !!runId,
    refetchInterval: q => (q.state.data && ["searching", "finding", "fact_checking"].includes(q.state.data.status) ? 1500 : false),
  });
  const active = run.data && ["searching", "finding", "fact_checking"].includes(run.data.status);
  const prevStatus = React.useRef<string | undefined>(undefined);
  React.useEffect(() => {
    const s = run.data?.status;
    if (prevStatus.current && prevStatus.current !== s && (s === "done" || s === "failed")) {
      if (s === "done") toast.success(run.data?.message ?? "Topics ready");
      else toast.error(run.data?.message ?? "Research failed");
      void utils.trending.invalidate();
      void utils.dashboard.invalidate();
    }
    prevStatus.current = s;
  }, [run.data?.status, run.data?.message, utils]);

  const topics = trpc.trending.topics.useQuery({ brandId: brandId ?? 0, runId, view: "run" }, { enabled: !!brandId && !!runId && !active });
  const backlog = trpc.trending.topics.useQuery({ brandId: brandId ?? 0, view: "backlog" }, { enabled: !!brandId });

  const start = trpc.trending.start.useMutation({
    onSuccess: r => {
      setConfirm(false);
      setRunId(r.runId);
      setPicked([]);
      setTab("results");
      toast.success("Research started");
      void utils.trending.runs.invalidate();
    },
    onError: e => toast.error(errMsg(e)),
  });
  const send = trpc.trending.sendToPipeline.useMutation({
    onSuccess: r => {
      toast.success(`Batch for the week of ${formatDay(r.weekStart)} created · ${r.backlogged} topics moved to Backlog`);
      setPicked([]);
      void utils.invalidate();
      navigate(`/pipeline?batch=${r.batchId}`);
    },
    onError: e => toast.error(errMsg(e)),
  });
  const del = trpc.trending.deleteTopic.useMutation({
    onSuccess: () => { toast.success("Topic removed"); setToDelete(null); void utils.trending.invalidate(); },
    onError: e => toast.error(errMsg(e)),
  });

  const results = useSortFilter(topics.data ?? []);
  const backlogView = useSortFilter(backlog.data ?? []);

  if (!brand || !brandId) {
    return <EmptyState icon={Sparkles} title="No brand selected" description="Create a brand first." action={<Button asChild><Link href="/brands?new=1">Create brand</Link></Button>} />;
  }

  const locked = brand.completion.percent < 100;
  const niche = niches.data?.find(n => String(n.id) === nicheId);

  return (
    <>
      <PageHeader title="Trending" description="Live web search + AI, guided by your brand profile and niche instructions." />

      {locked ? (
        <div className="surface flex flex-col items-start gap-4 border-tally/30 p-6 md:flex-row md:items-center">
          <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-tally/15"><Lock className="h-5 w-5 text-tally" /></div>
          <div className="flex-1">
            <h2 className="font-bold">Trending is locked until {brand.name}'s profile is 100% complete</h2>
            <p className="mt-1 text-sm text-muted-foreground">Profile is {brand.completion.percent}% complete. Missing: {brand.completion.missing.join(", ")}.</p>
            <Progress value={brand.completion.percent} className="mt-3 h-1.5 max-w-sm" />
          </div>
          <Button asChild><Link href={`/brands?edit=${brand.id}`}>Complete profile <ArrowRight className="h-4 w-4" /></Link></Button>
        </div>
      ) : (
        <div className="surface mb-5 flex flex-col gap-3 p-4 md:flex-row md:items-end">
          <div className="space-y-1.5">
            <Label className="day-label">Brand</Label>
            <div className="flex h-9 items-center rounded-md border border-white/10 px-3 text-sm font-semibold">{brand.name}</div>
          </div>
          <div className="flex-1 space-y-1.5">
            <Label className="day-label">Niche</Label>
            {niches.data?.length === 0 ? (
              <Button asChild variant="secondary" size="sm"><Link href={`/brands?edit=${brand.id}`}>Add a niche first</Link></Button>
            ) : (
              <Select value={nicheId || undefined} onValueChange={setNicheId}>
                <SelectTrigger className="h-9 w-full md:w-72"><SelectValue placeholder="Pick a niche" /></SelectTrigger>
                <SelectContent>{niches.data?.map(n => <SelectItem key={n.id} value={String(n.id)}>{n.name}</SelectItem>)}</SelectContent>
              </Select>
            )}
          </div>
          <LoadingButton className="h-9" loading={start.isPending || !!active} disabled={!nicheId || !!active} onClick={() => setConfirm(true)}>
            <Sparkles className="h-4 w-4" /> {active ? "Researching…" : "Find Trends"}
          </LoadingButton>
        </div>
      )}

      {run.data && (active || run.data.status === "failed" || run.data.id === runs.data?.[0]?.id) && <div className="mb-5"><ProgressPanel run={run.data} /></div>}

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="results">Results{topics.data ? ` (${topics.data.length})` : ""}</TabsTrigger>
          <TabsTrigger value="backlog">Backlog{backlog.data ? ` (${backlog.data.length})` : ""}</TabsTrigger>
          <TabsTrigger value="history">Run history{runs.data ? ` (${runs.data.length})` : ""}</TabsTrigger>
        </TabsList>

        <TabsContent value="results" className="mt-4">
          {!runId ? (
            <EmptyState icon={Sparkles} title="No research yet" description="Pick a niche and run Find Trends to get 30 fact-checked topics." action={!locked ? <Button disabled={!nicheId} onClick={() => setConfirm(true)}><Sparkles className="h-4 w-4" /> Find Trends</Button> : <Button asChild><Link href={`/brands?edit=${brand.id}`}>Complete profile</Link></Button>} />
          ) : active ? (
            <div className="space-y-3">{[1, 2, 3].map(i => <Skeleton key={i} className="h-32 w-full" />)}</div>
          ) : (
            <>
              <div className="sticky top-12 z-20 -mx-1 mb-3 flex flex-col gap-3 rounded-xl border border-white/[0.07] bg-background/90 p-3 backdrop-blur md:top-2 md:flex-row md:items-center">
                {results.controls}
                <div className="flex items-center gap-3 md:ml-auto">
                  <span className={cn("text-sm font-bold tabular-nums", picked.length === 7 ? "text-emerald-300" : "text-foreground")}>{picked.length} / 7</span>
                  <LoadingButton loading={send.isPending} disabled={picked.length !== 7} onClick={() => runId && send.mutate({ brandId, runId, topicIds: picked })}>
                    Send 7 to Pipeline <ArrowRight className="h-4 w-4" />
                  </LoadingButton>
                </div>
              </div>
              {topics.isLoading && <Skeleton className="h-40 w-full" />}
              {topics.data?.length === 0 && <EmptyState icon={Search} title="No topics in this run" description={run.data?.message ?? "Try running research again."} action={!locked ? <Button onClick={() => setConfirm(true)}>Run again</Button> : undefined} />}
              {topics.data && topics.data.length > 0 && results.out.length === 0 && <p className="py-8 text-center text-sm text-muted-foreground">No topics match these filters.</p>}
              <div className="space-y-2.5">
                {results.out.map(t => (
                  <TopicCard
                    key={t.id}
                    t={t}
                    selectable={t.status !== "picked"}
                    selected={picked.includes(t.id)}
                    disabledPick={picked.length >= 7}
                    onToggle={() => setPicked(p => (p.includes(t.id) ? p.filter(x => x !== t.id) : p.length < 7 ? [...p, t.id] : p))}
                  />
                ))}
              </div>
            </>
          )}
        </TabsContent>

        <TabsContent value="backlog" className="mt-4">
          {backlog.data?.length === 0 ? (
            <EmptyState icon={Inbox} title="Backlog is empty" description="Topics you don't pick land here, plus viewer questions sent from Schedule & Review." action={!locked ? <Button onClick={() => setConfirm(true)} disabled={!nicheId}><Sparkles className="h-4 w-4" /> Find Trends</Button> : undefined} />
          ) : (
            <>
              <div className="sticky top-12 z-20 -mx-1 mb-3 flex flex-col gap-3 rounded-xl border border-white/[0.07] bg-background/90 p-3 backdrop-blur md:top-2 md:flex-row md:items-center">
                {backlogView.controls}
                <div className="flex items-center gap-3 md:ml-auto">
                  <span className="text-sm font-bold tabular-nums">{backlogPicked.length} selected</span>
                  <Button disabled={backlogPicked.length === 0} onClick={() => setSendOpen(true)}>Send to Pipeline <ArrowRight className="h-4 w-4" /></Button>
                </div>
              </div>
              <div className="space-y-2.5">
                {backlogView.out.map(t => (
                  <TopicCard
                    key={t.id}
                    t={t}
                    selectable
                    selected={backlogPicked.includes(t.id)}
                    disabledPick={backlogPicked.length >= 7}
                    onToggle={() => setBacklogPicked(p => (p.includes(t.id) ? p.filter(x => x !== t.id) : p.length < 7 ? [...p, t.id] : p))}
                    onDelete={() => setToDelete(t)}
                  />
                ))}
              </div>
            </>
          )}
        </TabsContent>

        <TabsContent value="history" className="mt-4">
          {runs.data?.length === 0 ? (
            <EmptyState icon={History} title="No runs yet" description="Every research run is saved here." action={!locked ? <Button disabled={!nicheId} onClick={() => setConfirm(true)}>Find Trends</Button> : undefined} />
          ) : (
            <div className="surface divide-y divide-white/[0.06]">
              {runs.data?.map(r => (
                <button key={r.id} onClick={() => { setRunId(r.id); setPicked([]); setTab("results"); }} className={cn("flex w-full flex-col gap-1 px-4 py-3 text-left hover:bg-white/[0.03] sm:flex-row sm:items-center sm:gap-4", r.id === runId && "bg-white/[0.03]")}>
                  <span className="flex items-center gap-2 text-sm font-semibold">
                    {r.status === "done" ? <BadgeCheck className="h-4 w-4 text-emerald-400" /> : r.status === "failed" ? <AlertTriangle className="h-4 w-4 text-red-400" /> : <Loader2 className="h-4 w-4 animate-spin text-tally" />}
                    {r.nicheName ?? "Niche"}
                  </span>
                  <span className="text-xs text-muted-foreground">{new Date(r.createdAt).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} · by {r.createdByName}</span>
                  <span className="text-xs text-muted-foreground sm:ml-auto">{r.topicCount} topics · {r.sourceCount} sources · {r.provider ?? "—"}</span>
                  <span className="text-xs capitalize text-muted-foreground">{r.status.replace("_", " ")} · {timeAgo(r.createdAt)}</span>
                </button>
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>

      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title="Run trend research?"
        description={<>We'll search the live web for <span className="font-semibold text-foreground">{niche?.name}</span> and use AI (guided by {brand.name}'s profile and the niche instructions) to find 30 new topics that don't repeat earlier ones. This takes about a minute.</>}
        confirmLabel="Find Trends"
        loading={start.isPending}
        onConfirm={() => start.mutate({ brandId, nicheId: Number(nicheId) })}
      />
      <SendBacklogDialog open={sendOpen} onOpenChange={setSendOpen} brandId={brandId} topicIds={backlogPicked} onDone={() => setBacklogPicked([])} />
      <ConfirmDialog open={!!toDelete} onOpenChange={o => !o && setToDelete(null)} destructive title="Remove this topic?" description={toDelete?.title} confirmLabel="Remove topic" loading={del.isPending} onConfirm={() => { if (toDelete) del.mutate({ topicId: toDelete.id }); }} />
    </>
  );
}
