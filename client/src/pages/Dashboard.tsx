import { EmptyState, PageHeader, StatCard, StatusBadge, UserAvatar } from "@/components/app/common";
import { NewBatchDialog } from "@/components/app/NewBatchDialog";
import { Button } from "@/components/ui/button";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { Skeleton } from "@/components/ui/skeleton";
import { useBrand } from "@/contexts/BrandContext";
import { useReelSheet } from "@/contexts/ReelSheetContext";
import { timeAgo, useSession } from "@/lib/session";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { ROLE_LABEL, formatDay, stageDef } from "@shared/stages";
import { Activity, AlertTriangle, BadgeCheck, Building2, CheckCircle2, Clapperboard, Inbox, ListChecks, MailPlus, Plus, Sparkles, Upload } from "lucide-react";
import * as React from "react";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { Link, useLocation } from "wouter";

const chartConfig = {
  done: { label: "Steps done", color: "var(--chart-1)" },
  atStage: { label: "Reels at stage", color: "var(--chart-3)" },
} satisfies ChartConfig;

function greeting() {
  const h = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: "Asia/Kolkata" }).format(new Date()));
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

export default function Dashboard() {
  const { brandId, brand } = useBrand();
  const { user, role, can } = useSession();
  const { openReel } = useReelSheet();
  const [, navigate] = useLocation();
  const [newBatch, setNewBatch] = React.useState(false);
  const q = trpc.dashboard.summary.useQuery({ brandId: brandId ?? 0 }, { enabled: !!brandId, refetchInterval: 8_000 });
  const d = q.data;

  if (!brandId) {
    return (
      <>
        <PageHeader title={`${greeting()}, ${user?.name.split(" ")[0]}`} />
        <EmptyState icon={Building2} title="No brand to show yet" description={role === "admin" ? "Create a brand to start." : "An admin needs to give you access to a brand."} action={role === "admin" ? <Button asChild><Link href="/brands?new=1">Create brand</Link></Button> : undefined} />
      </>
    );
  }

  const today = d ? stageDef(d.todayStage) : null;
  const canProduce = role === "admin" || role === "producer";

  return (
    <>
      <PageHeader
        eyebrow={today && <><span className="tally-dot" /> {today.dayFull} · {formatDay(d!.today, { day: "numeric", month: "long" })}</>}
        title={`${greeting()}, ${user?.name.split(" ")[0]}`}
        description={today ? <>Today is <span className="font-semibold text-foreground">{today.dayFull}: {today.name}</span> for {brand?.name}. You're signed in as {role ? ROLE_LABEL[role] : ""}.</> : undefined}
        actions={
          <div className="flex flex-wrap gap-2">
            {can("trending") && <Button variant="secondary" onClick={() => navigate("/trending")}><Sparkles className="h-4 w-4" /> Find Trends</Button>}
            {canProduce && <Button variant="secondary" onClick={() => setNewBatch(true)}><Plus className="h-4 w-4" /> New Batch</Button>}
            {role !== "client" && <Button variant="secondary" onClick={() => navigate("/library?upload=1")}><Upload className="h-4 w-4" /> Upload File</Button>}
            {can("team") && <Button onClick={() => navigate("/team?invite=1")}><MailPlus className="h-4 w-4" /> Invite Member</Button>}
          </div>
        }
      />

      {q.isLoading || !d ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">{[1, 2, 3, 4, 5].map(i => <Skeleton key={i} className="h-28" />)}</div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <StatCard label="Reels this week" value={d.stats.reelsThisWeek} hint={d.batch ? `Week of ${formatDay(d.batch.weekStart)}` : "No batch this week"} icon={Clapperboard} onClick={() => navigate(d.batch ? `/pipeline?batch=${d.batch.id}` : "/pipeline")} />
            <StatCard label="Steps done" value={<>{d.stats.stepsDone}<span className="text-base font-semibold text-muted-foreground">/{d.stats.totalSteps}</span></>} hint="This week's batch" icon={ListChecks} accent onClick={() => navigate("/pipeline")} />
            <StatCard label="Awaiting approval" value={d.stats.awaitingApproval} hint="At Captions & Approval" icon={BadgeCheck} onClick={() => navigate(can("approvals") ? "/approvals" : "/pipeline")} />
            <StatCard label="Overdue" value={<span className={cn(d.stats.overdue > 0 && "text-red-300")}>{d.stats.overdue}</span>} hint="Stage not done by its day" icon={AlertTriangle} onClick={() => navigate("/pipeline")} />
            <StatCard label="Backlog topics" value={d.stats.backlog} hint="Ready for future batches" icon={Inbox} onClick={() => navigate(can("trending") ? "/trending?tab=backlog" : "/pipeline")} />
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
            <div className="surface min-w-0 p-5">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="font-bold">My tasks today</h2>
                <span className="text-xs text-muted-foreground">{role ? ROLE_LABEL[role] : ""} · stages {role === "producer" ? "1–3, 7" : role === "editor" ? "4–6" : role === "client" ? "6" : "1–7"}</span>
              </div>
              {d.tasks.length === 0 ? (
                <EmptyState icon={CheckCircle2} title="You're all caught up" description="No Reels are waiting on your stages." action={canProduce ? <Button size="sm" variant="secondary" onClick={() => navigate("/pipeline")}>Open pipeline</Button> : undefined} className="py-8" />
              ) : (
                <div className="space-y-1.5">
                  {d.tasks.map(t => (
                    <button key={t.id} onClick={() => openReel(t.id, t.stage)} className="flex w-full items-center gap-3 rounded-lg border border-white/[0.06] px-3 py-2.5 text-left transition-colors hover:bg-white/[0.03]">
                      <span className={cn("grid h-8 w-8 shrink-0 place-items-center rounded-lg text-xs font-bold", t.dueToday ? "bg-tally text-white" : t.overdue ? "bg-red-500/15 text-red-300" : "bg-white/[0.06] text-muted-foreground")}>{stageDef(t.stage).day}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold">{t.title}</span>
                        <span className="block text-xs text-muted-foreground">{t.stageName} · {t.dueToday ? "due today" : t.overdue ? `overdue since ${formatDay(t.dueDate, { weekday: "short" })}` : `due ${formatDay(t.dueDate, { weekday: "short", day: "numeric", month: "short" })}`}{t.assignedToMe ? " · assigned to you" : ""}</span>
                      </span>
                      <StatusBadge status={t.status} />
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="surface min-w-0 p-5">
              <div className="mb-2 flex items-center justify-between">
                <h2 className="font-bold">Batch progress</h2>
                <span className="text-xs text-muted-foreground">{d.batch ? `Week of ${formatDay(d.batch.weekStart)}` : "No batch this week"}</span>
              </div>
              {d.batch ? (
                <ChartContainer config={chartConfig} className="h-[250px] w-full">
                  <BarChart data={d.stages} margin={{ left: -20, right: 4, top: 10 }}>
                    <CartesianGrid vertical={false} stroke="rgba(255,255,255,0.06)" />
                    <XAxis dataKey="day" tickLine={false} axisLine={false} tick={{ fill: "#8b8d96", fontSize: 11 }} />
                    <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fill: "#8b8d96", fontSize: 11 }} domain={[0, 7]} />
                    <ChartTooltip content={<ChartTooltipContent labelFormatter={(_, p) => (p?.[0]?.payload ? `${p[0].payload.day} · ${p[0].payload.name}` : "")} />} />
                    <Bar dataKey="done" fill="var(--color-done)" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="atStage" fill="var(--color-atStage)" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ChartContainer>
              ) : (
                <EmptyState icon={Clapperboard} title="No batch this week" description="Send 7 topics from Trending or start a batch." action={canProduce ? <Button size="sm" onClick={() => setNewBatch(true)}><Plus className="h-4 w-4" /> New Batch</Button> : undefined} className="py-8" />
              )}
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
            <div className="surface min-w-0 p-5">
              <h2 className="mb-4 flex items-center gap-2 font-bold"><Activity className="h-4 w-4 text-tally" /> Recent activity</h2>
              {d.activity.length === 0 ? <p className="text-sm text-muted-foreground">No activity yet.</p> : (
                <ol className="space-y-3">
                  {d.activity.map(a => (
                    <li key={a.id} className="flex gap-3">
                      <UserAvatar name={a.userName} src={a.userAvatar} />
                      <div className="min-w-0 flex-1 text-sm">
                        <span className="font-semibold">{a.userName}</span> <span className="text-zinc-400">{a.action}</span>
                        {a.reelId && <button onClick={() => openReel(a.reelId!)} className="ml-1 text-xs text-sky-300 hover:underline">open</button>}
                        <div className="text-xs text-muted-foreground">{timeAgo(a.createdAt)}</div>
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </div>
            <div className="surface min-w-0 p-5">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="flex items-center gap-2 font-bold"><Sparkles className="h-4 w-4 text-tally" /> Latest trends</h2>
                {d.lastRunAt && <span className="text-xs text-muted-foreground">{timeAgo(d.lastRunAt)}</span>}
              </div>
              {d.latestTrends.length === 0 ? (
                <EmptyState icon={Sparkles} title="No trend research yet" description="Run Trending to see fresh topics here." action={can("trending") ? <Button size="sm" onClick={() => navigate("/trending")}>Find Trends</Button> : undefined} className="py-8" />
              ) : (
                <div className="space-y-2">
                  {d.latestTrends.map(t => (
                    <button key={t.id} onClick={() => navigate(can("trending") ? "/trending" : "/dashboard")} className="flex w-full items-center gap-3 rounded-lg border border-white/[0.06] px-3 py-2 text-left hover:bg-white/[0.03]">
                      <span className="w-8 text-lg font-extrabold tabular-nums text-tally">{t.score}</span>
                      <span className="min-w-0 flex-1 truncate text-sm">{t.title}</span>
                      {t.factCheck === "verified" && <BadgeCheck className="h-4 w-4 text-emerald-400" />}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}
      <NewBatchDialog open={newBatch} onOpenChange={setNewBatch} brandId={brandId} onCreated={id => navigate(`/pipeline?batch=${id}`)} />
    </>
  );
}
