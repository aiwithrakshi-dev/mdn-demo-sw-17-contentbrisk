import { LoadingButton } from "@/components/app/common";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { errMsg } from "@/lib/session";
import { trpc } from "@/lib/trpc";
import { addDays, formatDay, mondayOf, todayStr } from "@shared/stages";
import { Minus, Plus } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { Link } from "wouter";

export function NewBatchDialog({ open, onOpenChange, brandId, onCreated }: { open: boolean; onOpenChange: (o: boolean) => void; brandId: number; onCreated?: (batchId: number) => void }) {
  const backlog = trpc.trending.topics.useQuery({ brandId, view: "backlog" }, { enabled: open });
  const batches = trpc.pipeline.batches.useQuery({ brandId }, { enabled: open });
  const [week, setWeek] = React.useState(mondayOf(todayStr()));
  const [picked, setPicked] = React.useState<number[]>([]);
  const [blank, setBlank] = React.useState(0);
  const utils = trpc.useUtils();
  const taken = new Set((batches.data ?? []).map(b => b.weekStart));

  React.useEffect(() => {
    if (!open) return;
    setPicked([]);
    setBlank(0);
    let w = mondayOf(todayStr());
    const used = new Set((batches.data ?? []).map(b => b.weekStart));
    while (used.has(w)) w = addDays(w, 7);
    setWeek(w);
  }, [open, batches.data]);

  const create = trpc.pipeline.createBatch.useMutation({
    onSuccess: r => {
      toast.success(`Batch for the week of ${formatDay(r.weekStart)} created`);
      onOpenChange(false);
      void utils.invalidate();
      onCreated?.(r.id);
    },
    onError: e => toast.error(errMsg(e)),
  });

  const total = picked.length + blank;
  const monday = mondayOf(week || todayStr());
  const weekTaken = taken.has(monday);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>New batch</DialogTitle>
          <DialogDescription>One batch = one week = up to 7 Reels. Pick backlog topics and/or add blank Reels.</DialogDescription>
        </DialogHeader>
        <div className="space-y-5">
          <div className="space-y-1.5">
            <Label htmlFor="week">Week starting (Monday)</Label>
            <Input id="week" type="date" value={week} onChange={e => setWeek(e.target.value)} />
            <p className="text-xs text-muted-foreground">Week of {formatDay(monday, { weekday: "short", day: "numeric", month: "short", year: "numeric" })}{weekTaken && <span className="text-red-400"> — a batch already exists for this week</span>}</p>
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Backlog topics</Label>
              <span className="text-xs tabular-nums text-muted-foreground">{total} / 7 Reels</span>
            </div>
            <div className="max-h-56 space-y-1 overflow-y-auto rounded-lg border border-white/[0.07] p-1.5">
              {backlog.data?.length === 0 && (
                <p className="p-3 text-center text-xs text-muted-foreground">
                  No backlog topics. <Link href="/trending" onClick={() => onOpenChange(false)} className="font-semibold text-tally hover:underline">Find trends</Link> or add blank Reels below.
                </p>
              )}
              {backlog.data?.map(t => {
                const on = picked.includes(t.id);
                return (
                  <label key={t.id} className="flex cursor-pointer items-start gap-2.5 rounded-md px-2 py-2 text-sm hover:bg-white/[0.04]">
                    <Checkbox checked={on} disabled={!on && total >= 7} onCheckedChange={v => setPicked(p => (v === true ? [...p, t.id] : p.filter(x => x !== t.id)))} className="mt-0.5" />
                    <span className="flex-1">{t.title}</span>
                    <span className="text-xs tabular-nums text-muted-foreground">{t.score}</span>
                  </label>
                );
              })}
            </div>
          </div>
          <div className="flex items-center justify-between rounded-lg border border-white/[0.07] px-3 py-2">
            <span className="text-sm">Blank Reels</span>
            <div className="flex items-center gap-2">
              <Button size="icon" variant="secondary" className="h-7 w-7" aria-label="Fewer blank Reels" disabled={blank === 0} onClick={() => setBlank(b => b - 1)}><Minus className="h-3.5 w-3.5" /></Button>
              <span className="w-5 text-center tabular-nums">{blank}</span>
              <Button size="icon" variant="secondary" className="h-7 w-7" aria-label="More blank Reels" disabled={total >= 7} onClick={() => setBlank(b => b + 1)}><Plus className="h-3.5 w-3.5" /></Button>
              <Button size="sm" variant="ghost" className="h-7 text-xs" disabled={total >= 7} onClick={() => setBlank(7 - picked.length)}>Fill to 7</Button>
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <LoadingButton loading={create.isPending} disabled={total === 0 || weekTaken} onClick={() => create.mutate({ brandId, weekStart: monday, topicIds: picked, blankCount: blank })}>
            Create batch ({total})
          </LoadingButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
