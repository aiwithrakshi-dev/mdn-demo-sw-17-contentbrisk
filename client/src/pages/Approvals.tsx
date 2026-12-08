import { ConfirmDialog, EmptyState, PageHeader, StatusBadge } from "@/components/app/common";
import { MediaPlayer } from "@/components/app/MediaField";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useBrand } from "@/contexts/BrandContext";
import { useReelSheet } from "@/contexts/ReelSheetContext";
import { errMsg } from "@/lib/session";
import { trpc } from "@/lib/trpc";
import { formatDay } from "@shared/stages";
import { CheckCircle2, CircleDashed, Inbox, XCircle } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";

export default function Approvals() {
  const { brandId } = useBrand();
  const [scope, setScope] = React.useState<"brand" | "all">("all");
  const q = trpc.team.approvals.useQuery({ brandId: scope === "brand" ? brandId : null }, { refetchInterval: 8_000 });
  const { openReel } = useReelSheet();
  const [decision, setDecision] = React.useState<{ reelId: number; title: string; mode: "approved" | "changes_requested" } | null>(null);
  const [comment, setComment] = React.useState("");
  const utils = trpc.useUtils();
  const decide = trpc.pipeline.decide.useMutation({
    onSuccess: (_r, v) => {
      toast.success(v.decision === "approved" ? "Approved — moved to Schedule & Review" : "Changes requested — sent back to Rough Cut");
      setDecision(null);
      void utils.invalidate();
    },
    onError: e => toast.error(errMsg(e)),
  });

  return (
    <>
      <PageHeader
        title="Approvals"
        description="Reels waiting at Captions & Approval. Approve to move them to scheduling, or request changes with a comment."
        actions={
          <ToggleGroup type="single" value={scope} onValueChange={v => v && setScope(v as "brand" | "all")}>
            <ToggleGroupItem value="all" className="px-3 text-xs">All my brands</ToggleGroupItem>
            <ToggleGroupItem value="brand" className="px-3 text-xs">Current brand</ToggleGroupItem>
          </ToggleGroup>
        }
      />
      {q.isLoading && <div className="grid gap-4 lg:grid-cols-2">{[1, 2].map(i => <Skeleton key={i} className="h-96" />)}</div>}
      {q.data?.length === 0 && <EmptyState icon={Inbox} title="Nothing to review" description="When the editor finishes a rough cut and captions, it shows up here." action={<Button variant="secondary" onClick={() => void q.refetch()}>Refresh</Button>} />}
      <div className="grid gap-4 lg:grid-cols-2">
        {q.data?.map(r => {
          const items: [string, string][] = [["pronunciation", "Pronunciation"], ["demoAccuracy", "Demo accuracy"], ["captions", "Captions"]];
          return (
            <div key={r.id} className="surface flex flex-col p-4">
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <StatusBadge status={r.effectiveStatus} />
                <span>{r.brandName}</span>
                <span>· Week of {formatDay(r.weekStart)}</span>
              </div>
              <h3 className="mt-2 font-bold leading-snug">{r.title}</h3>
              <div className="mt-3">{r.roughCut ? <MediaPlayer media={r.roughCut} kind="video" /> : <p className="text-xs text-muted-foreground">No rough cut attached.</p>}</div>
              <div className="mt-3 rounded-lg border border-white/[0.06] bg-white/[0.02] p-3">
                <div className="day-label mb-1">{r.language} captions</div>
                <p className="whitespace-pre-wrap text-sm text-zinc-300">{r.captions || <span className="text-muted-foreground">Captions not added yet.</span>}</p>
              </div>
              <div className="mt-3 flex flex-wrap gap-3 text-xs">
                {items.map(([k, label]) => (
                  <span key={k} className={r.checklist[k] ? "inline-flex items-center gap-1 text-emerald-300" : "inline-flex items-center gap-1 text-muted-foreground"}>
                    {r.checklist[k] ? <CheckCircle2 className="h-3.5 w-3.5" /> : <CircleDashed className="h-3.5 w-3.5" />} {label}
                  </span>
                ))}
              </div>
              {r.missing.length > 0 && (
                <div className="mt-3 rounded-lg border border-amber-500/20 bg-amber-500/[0.06] px-3 py-2 text-xs text-amber-200">
                  <span className="font-semibold">Waiting for the editor before approval:</span> {r.missing.join(" · ")}. You can still request changes.
                </div>
              )}
              <div className="mt-4 flex flex-wrap gap-2 border-t border-white/[0.06] pt-4">
                <Button variant="ghost" size="sm" onClick={() => openReel(r.id, 6)}>Open Reel</Button>
                <div className="ml-auto flex gap-2">
                  <Button size="sm" variant="outline" className="border-amber-500/30 text-amber-200 hover:bg-amber-500/10" onClick={() => { setComment(""); setDecision({ reelId: r.id, title: r.title, mode: "changes_requested" }); }}>
                    <XCircle className="h-4 w-4" /> Request changes
                  </Button>
                  <Button size="sm" disabled={r.missing.length > 0} title={r.missing.length ? "The editor must finish captions and the checklist first" : undefined} onClick={() => { setComment(""); setDecision({ reelId: r.id, title: r.title, mode: "approved" }); }}>
                    <CheckCircle2 className="h-4 w-4" /> Approve
                  </Button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
      <ConfirmDialog
        open={!!decision}
        onOpenChange={o => !o && setDecision(null)}
        title={decision?.mode === "approved" ? `Approve “${decision?.title}”?` : "Request changes"}
        description={decision?.mode === "approved" ? "It moves to Schedule & Review." : "The Reel goes back to Rough Cut with your comment."}
        confirmLabel={decision?.mode === "approved" ? "Approve" : "Send back to Rough Cut"}
        loading={decide.isPending}
        onConfirm={() => {
          if (!decision) return;
          if (decision.mode === "changes_requested" && !comment.trim()) {
            toast.error("Add a comment explaining the changes.");
            return;
          }
          decide.mutate({ reelId: decision.reelId, decision: decision.mode, comment: comment.trim() || undefined });
        }}
      >
        <Textarea autoFocus rows={4} value={comment} onChange={e => setComment(e.target.value)} placeholder={decision?.mode === "approved" ? "Optional comment" : "What needs to change? (required)"} />
      </ConfirmDialog>
    </>
  );
}
