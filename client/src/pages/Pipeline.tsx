import { AvatarStack, ConfirmDialog, EmptyState, PageHeader, StatusBadge } from "@/components/app/common";
import { NewBatchDialog } from "@/components/app/NewBatchDialog";
import { Button } from "@/components/ui/button";
import { KanbanBoard, type KanbanColumn } from "@/components/ui/kanban-board";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useBrand } from "@/contexts/BrandContext";
import { useReelSheet } from "@/contexts/ReelSheetContext";
import { errMsg, useSession } from "@/lib/session";
import { trpc } from "@/lib/trpc";
import type { BoardReel } from "@/lib/types";
import { cn } from "@/lib/utils";
import { STAGES, formatDay, mondayOf, stageDef, todayStr, weekdayIndex } from "@shared/stages";
import { AlertCircle, CalendarDays, ChevronLeft, ChevronRight, KanbanSquare, Plus, Sparkles, Trash2 } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { Link, useLocation, useSearch } from "wouter";

type CardItem = Omit<BoardReel, "id"> & { id: string; reelId: number };

function ReelCard({ reel, floating }: { reel: Omit<BoardReel, "id">; floating?: boolean }) {
  return (
    <div className={cn("rounded-xl border border-white/[0.08] bg-card p-3", floating ? "shadow-[0_16px_32px_-12px_rgb(0_0_0/0.7)]" : "shadow-sm")}>
      <div className="flex items-center justify-between gap-2">
        <StatusBadge status={reel.effectiveStatus} />
        <span className="text-[11px] tabular-nums text-muted-foreground">{reel.stepsDone}/7</span>
      </div>
      <p className="mt-2 line-clamp-3 text-[13.5px] font-semibold leading-snug">{reel.title}</p>
      <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-white/[0.06]">
        <div className="h-full rounded-full bg-tally transition-all" style={{ width: `${(reel.stepsDone / 7) * 100}%` }} />
      </div>
      <div className="mt-2.5 flex items-center justify-between gap-2">
        <span className={cn("inline-flex items-center gap-1 text-[11.5px]", reel.effectiveStatus === "overdue" ? "text-red-300" : "text-muted-foreground")}>
          <CalendarDays className="h-3 w-3" /> {reel.effectiveStatus === "scheduled" ? "Done" : `Due ${reel.dueDay}`}
        </span>
        {reel.assignees.length > 0 ? <AvatarStack people={reel.assignees} size="h-5 w-5" /> : <span className="text-[11px] text-muted-foreground">Unassigned</span>}
      </div>
      {reel.missing.length > 0 && reel.effectiveStatus !== "scheduled" && (
        <div className="mt-2 flex items-center gap-1 text-[11px] text-amber-300/80">
          <AlertCircle className="h-3 w-3" /> {reel.missing.length} item{reel.missing.length > 1 ? "s" : ""} left for {stageDef(reel.currentStage).name}
        </div>
      )}
    </div>
  );
}

export default function Pipeline() {
  const { brandId, brand } = useBrand();
  const { role } = useSession();
  const { openReel } = useReelSheet();
  const search = new URLSearchParams(useSearch());
  const [, navigate] = useLocation();
  const batches = trpc.pipeline.batches.useQuery({ brandId: brandId ?? 0 }, { enabled: !!brandId, refetchInterval: 15_000 });
  const [batchId, setBatchId] = React.useState<number | null>(null);
  const [newOpen, setNewOpen] = React.useState(false);
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const utils = trpc.useUtils();

  // URL params: ?batch= & ?reel=
  React.useEffect(() => {
    const b = Number(search.get("batch"));
    const r = Number(search.get("reel"));
    if (b) setBatchId(b);
    if (r) openReel(r);
    if (b || r) navigate("/pipeline", { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  React.useEffect(() => {
    if (!batches.data) return;
    if (batchId && batches.data.some(b => b.id === batchId)) return;
    const current = batches.data.find(b => b.weekStart === mondayOf(todayStr()));
    setBatchId(current?.id ?? batches.data[0]?.id ?? null);
  }, [batches.data, batchId]);

  const prevBrand = React.useRef(brandId);
  React.useEffect(() => {
    if (prevBrand.current !== brandId) {
      prevBrand.current = brandId;
      setBatchId(null);
    }
  }, [brandId]);

  const board = trpc.pipeline.board.useQuery({ batchId: batchId ?? 0 }, { enabled: !!batchId, refetchInterval: 10_000 });
  const move = trpc.pipeline.move.useMutation();
  const del = trpc.pipeline.deleteBatch.useMutation({
    onSuccess: () => { toast.success("Batch deleted"); setConfirmDelete(false); setBatchId(null); void utils.invalidate(); },
    onError: e => toast.error(errMsg(e)),
  });

  const today = todayStr();
  const todayStage = weekdayIndex(today);
  const isCurrentWeek = board.data?.batch.weekStart === mondayOf(today);
  const list = batches.data ?? [];
  const idx = list.findIndex(b => b.id === batchId);
  const canCreate = role === "admin" || role === "producer";

  const columns: KanbanColumn<CardItem>[] = React.useMemo(
    () =>
      STAGES.map(s => {
        const items = (board.data?.reels ?? []).filter(r => r.currentStage === s.n).map(r => ({ ...r, id: String(r.id), reelId: r.id }));
        const highlight = isCurrentWeek && s.n === todayStage;
        return {
          id: String(s.n),
          highlight,
          items,
          empty: <div className="rounded-lg border border-dashed border-white/[0.07] px-3 py-5 text-center text-[11.5px] text-muted-foreground">No Reels at this stage</div>,
          header: (
            <div className="px-1">
              <div className="flex items-center gap-2">
                <span className={cn("day-label", highlight && "text-tally")}>{s.day}{board.data ? ` · ${formatDay(addDaysSafe(board.data.batch.weekStart, s.n - 1), { day: "numeric", month: "short" })}` : ""}</span>
                {highlight && <span className="tally-dot" />}
                <span className="ml-auto grid h-5 min-w-5 place-items-center rounded-md bg-white/[0.07] px-1 text-[11px] font-semibold tabular-nums">{items.length}</span>
              </div>
              <div className="mt-1 text-[13.5px] font-bold">{s.n}. {s.name}</div>
              <div className="text-[11px] text-muted-foreground">{s.owner}</div>
            </div>
          ),
        };
      }),
    [board.data, isCurrentWeek, todayStage],
  );

  if (!brandId) {
    return <EmptyState icon={KanbanSquare} title="No brand selected" description="Create or pick a brand to see its pipeline." action={<Button asChild><Link href="/brands?new=1">Create brand</Link></Button>} />;
  }

  return (
    <>
      <PageHeader
        eyebrow={<><span className="tally-dot" /> {stageDef(todayStage).dayFull}: {stageDef(todayStage).name}</>}
        title="Pipeline"
        description={`${brand?.name} · 7 Reels move through 7 stages, one day each.`}
        actions={
          <>
            {canCreate && <Button onClick={() => setNewOpen(true)}><Plus className="h-4 w-4" /> New Batch</Button>}
            {role === "admin" && batchId && <Button variant="ghost" size="icon" aria-label="Delete batch" className="hover:text-red-400" onClick={() => setConfirmDelete(true)}><Trash2 className="h-4 w-4" /></Button>}
          </>
        }
      />

      {batches.isLoading && <Skeleton className="h-96 w-full" />}
      {batches.data && list.length === 0 && (
        <EmptyState
          icon={KanbanSquare}
          title="No batches yet"
          description="Run Trending and send 7 topics to the pipeline, or start a batch from your backlog."
          action={
            canCreate ? (
              <div className="flex flex-wrap justify-center gap-2">
                <Button asChild variant="secondary"><Link href="/trending"><Sparkles className="h-4 w-4" /> Find Trends</Link></Button>
                <Button onClick={() => setNewOpen(true)}><Plus className="h-4 w-4" /> New Batch</Button>
              </div>
            ) : undefined
          }
        />
      )}

      {list.length > 0 && (
        <>
          <div className="surface mb-4 flex flex-col gap-4 p-4 lg:flex-row lg:items-center">
            <div className="flex items-center gap-2">
              <Button variant="secondary" size="icon" className="h-9 w-9" aria-label="Previous week" disabled={idx === -1 || idx >= list.length - 1} onClick={() => setBatchId(list[idx + 1].id)}><ChevronLeft className="h-4 w-4" /></Button>
              <Select value={batchId ? String(batchId) : undefined} onValueChange={v => setBatchId(Number(v))}>
                <SelectTrigger className="h-9 w-[230px]"><SelectValue placeholder="Pick a week" /></SelectTrigger>
                <SelectContent>
                  {list.map(b => (
                    <SelectItem key={b.id} value={String(b.id)}>
                      Week of {formatDay(b.weekStart, { day: "numeric", month: "short", year: "numeric" })}{b.isCurrent ? " · this week" : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button variant="secondary" size="icon" className="h-9 w-9" aria-label="Next week" disabled={idx <= 0} onClick={() => setBatchId(list[idx - 1].id)}><ChevronRight className="h-4 w-4" /></Button>
            </div>
            <div className="flex-1 lg:px-4">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold">Batch progress</span>
                {board.data ? (
                  <span className="tabular-nums text-muted-foreground"><span className="font-bold text-foreground">{board.data.stepsDone}</span> / {board.data.totalSteps} steps · {board.data.reels.length} Reels</span>
                ) : (
                  <Skeleton className="h-3.5 w-28" />
                )}
              </div>
              <Progress value={board.data?.totalSteps ? (board.data.stepsDone / board.data.totalSteps) * 100 : 0} className="mt-2 h-1.5" />
            </div>
            {board.data ? (
              <div className={cn("flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold", isCurrentWeek ? "bg-tally/12 text-[#ffb39d]" : "bg-white/[0.04] text-muted-foreground")}>
                <span className={cn(isCurrentWeek ? "tally-dot" : "h-2 w-2 rounded-full bg-white/20")} />
                {isCurrentWeek ? `${stageDef(todayStage).dayFull}: ${stageDef(todayStage).name}` : "Not the current week"}
              </div>
            ) : (
              <Skeleton className="h-9 w-44 rounded-lg" />
            )}
          </div>

          {board.isLoading ? (
            <div className="flex gap-3 overflow-hidden">{STAGES.map(s => <Skeleton key={s.n} className="h-80 w-[272px] shrink-0" />)}</div>
          ) : board.data && board.data.reels.length === 0 ? (
            <EmptyState icon={KanbanSquare} title="This batch has no Reels" description="Add topics from the Trending backlog to fill it." action={canCreate ? <Button asChild><Link href="/trending?tab=backlog">Open backlog</Link></Button> : undefined} />
          ) : (
            <KanbanBoard<CardItem>
              label="Week board"
              columns={columns}
              canDrag={() => role !== "client"}
              onOpen={id => openReel(Number(id))}
              renderCard={(item, st) => <ReelCard reel={item} floating={st.floating} />}
              onMove={async (id, from, to) => {
                const t = toast.loading(`Moving to ${stageDef(Number(to)).name}…`);
                try {
                  await move.mutateAsync({ reelId: Number(id), toStage: Number(to) });
                  toast.success(`Moved to ${stageDef(Number(to)).name}`, { id: t });
                  await utils.invalidate();
                  return true;
                } catch (e) {
                  toast.error(errMsg(e), { id: t });
                  void from;
                  return false;
                }
              }}
            />
          )}
          <p className="mt-3 text-xs text-muted-foreground">Drag a card to move it. Cards only move forward when the current stage's required fields are done. Click a card to open it.</p>
        </>
      )}

      {brandId && <NewBatchDialog open={newOpen} onOpenChange={setNewOpen} brandId={brandId} onCreated={id => setBatchId(id)} />}
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        destructive
        title="Delete this batch?"
        description="All Reels in this week, their stage data, comments, approvals and schedules are deleted. Files stay in the Library; topics return to the backlog."
        confirmLabel="Delete batch"
        loading={del.isPending}
        onConfirm={() => { if (batchId) del.mutate({ batchId }); }}
      />
    </>
  );
}

function addDaysSafe(date: string, days: number) {
  const d = new Date(date + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
