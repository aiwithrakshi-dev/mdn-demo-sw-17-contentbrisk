import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useBrand } from "@/contexts/BrandContext";
import { useReelSheet } from "@/contexts/ReelSheetContext";
import { errMsg, timeAgo } from "@/lib/session";
import { trpc } from "@/lib/trpc";
import type { ReelDetail } from "@/lib/types";
import { cn } from "@/lib/utils";
import {
  PLATFORMS,
  STAGES,
  extractUrls,
  formatDay,
  stageDef,
  type CommentQuestion,
  type DemoClip,
  type MediaRef,
  type ShotLine,
} from "@shared/stages";
import {
  Calendar,
  Check,
  CheckCircle2,
  CircleDashed,
  ExternalLink,
  FolderOpen,
  History,
  MessageSquare,
  Plus,
  RotateCcw,
  Send,
  Trash2,
  UserPlus,
  XCircle,
} from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { Link } from "wouter";
import { AvatarStack, ConfirmDialog, LoadingButton, StatusBadge, UserAvatar } from "./common";
import { MediaField, MediaPlayer } from "./MediaField";

type Fields = Record<string, unknown>;

function useReelMutations(reelId: number) {
  const utils = trpc.useUtils();
  const refresh = () => utils.invalidate();
  const opts = { onError: (e: unknown) => toast.error(errMsg(e)) };
  return {
    refresh,
    save: trpc.pipeline.saveStage.useMutation({ ...opts, onSuccess: refresh }),
    markDone: trpc.pipeline.markDone.useMutation({ ...opts, onSuccess: refresh }),
    reopen: trpc.pipeline.reopenStage.useMutation({ ...opts, onSuccess: () => { toast.success("Stage reopened"); void refresh(); } }),
    decide: trpc.pipeline.decide.useMutation({ ...opts, onSuccess: refresh }),
    schedule: trpc.pipeline.schedule.useMutation({ ...opts, onSuccess: () => { toast.success("Reel scheduled"); void refresh(); } }),
    unschedule: trpc.pipeline.unschedule.useMutation({ ...opts, onSuccess: () => { toast.success("Reel unscheduled"); void refresh(); } }),
    toBacklog: trpc.pipeline.sendQuestionToBacklog.useMutation({ ...opts, onSuccess: () => { toast.success("Question sent to the Trending backlog"); void refresh(); } }),
    reelId,
  };
}

type Muts = ReturnType<typeof useReelMutations>;

/** Script / voiceover / captions follow the Reel's brand language (Kannada by default). */
function useReelLanguage(brandId: number) {
  const { brands } = useBrand();
  return brands.find(b => b.id === brandId)?.language ?? "Kannada";
}

function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-[12.5px] font-semibold text-zinc-300">{label}</Label>
      {children}
      {hint && <p className="text-[11.5px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

function StageFooter({
  stage,
  data,
  editable,
  dirty,
  onSave,
  muts,
  reel,
}: {
  stage: number;
  data: ReelDetail["stages"][number];
  editable: boolean;
  dirty: boolean;
  onSave: () => Promise<void>;
  muts: Muts;
  reel: ReelDetail["reel"];
}) {
  const canDone = stage <= 5;
  const isCurrent = reel.currentStage === stage;
  return (
    <div className="sticky bottom-0 -mx-1 mt-6 space-y-3 border-t border-white/[0.07] bg-popover/95 px-1 pt-4 pb-1 backdrop-blur">
      {!data.done && data.missing.length > 0 && (
        <div className="rounded-lg border border-amber-500/20 bg-amber-500/[0.06] px-3 py-2 text-xs text-amber-200">
          <span className="font-semibold">Required to mark Done:</span> {data.missing.join(" · ")}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {data.done ? (
          <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-300">
            <CheckCircle2 className="h-4 w-4" /> Done {data.doneAt ? timeAgo(data.doneAt) : ""}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
            <CircleDashed className="h-4 w-4" /> {isCurrent ? "In progress" : reel.currentStage < stage ? "Upcoming" : "Not done"} · due {formatDay(data.dueDate, { weekday: "short", day: "numeric", month: "short" })}
          </span>
        )}
        <div className="ml-auto flex flex-wrap gap-2">
          {editable && (
            <LoadingButton variant="secondary" size="sm" loading={muts.save.isPending && !muts.markDone.isPending} disabled={!dirty} onClick={() => void onSave().then(() => toast.success("Saved"))}>
              Save
            </LoadingButton>
          )}
          {editable && canDone && data.done && reel.effectiveStatus !== "approved" && reel.effectiveStatus !== "scheduled" && reel.currentStage <= stage + 1 && (
            <LoadingButton variant="ghost" size="sm" loading={muts.reopen.isPending} onClick={() => muts.reopen.mutate({ reelId: reel.id, stage })}>
              <RotateCcw className="h-3.5 w-3.5" /> Reopen
            </LoadingButton>
          )}
          {editable && canDone && !data.done && (
            <LoadingButton
              size="sm"
              loading={muts.markDone.isPending}
              disabled={reel.currentStage < stage}
              onClick={async () => {
                try {
                  if (dirty) await onSave();
                  const r = await muts.markDone.mutateAsync({ reelId: reel.id, stage });
                  toast.success(`${stageDef(stage).name} done${r.currentStage > stage ? ` — moved to ${stageDef(r.currentStage).name}` : ""}`);
                } catch {
                  /* toast in onError */
                }
              }}
            >
              <Check className="h-4 w-4" /> Mark done
            </LoadingButton>
          )}
        </div>
      </div>
    </div>
  );
}

function useDraft(initial: Fields, key: string) {
  const [draft, setDraft] = React.useState<Fields>(initial);
  const [dirty, setDirty] = React.useState(false);
  React.useEffect(() => {
    setDraft(initial);
    setDirty(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const set = (k: string, v: unknown) => {
    setDraft(d => ({ ...d, [k]: v }));
    setDirty(true);
  };
  return { draft, set, dirty, setDirty };
}

function StagePanel({ detail, stage, muts, brandId }: { detail: ReelDetail; stage: number; muts: Muts; brandId: number }) {
  const lang = useReelLanguage(brandId);
  const data = detail.stages[stage - 1];
  const reel = detail.reel;
  const editable = detail.permissions.editableStages.includes(stage) && reel.effectiveStatus !== "scheduled" && (stage !== 6 || reel.currentStage === 6);
  const key = `${reel.id}:${stage}:${JSON.stringify(data.fields)}`;
  const { draft, set, dirty, setDirty } = useDraft(data.fields, key);
  const upload = { brandId, reelId: reel.id, stage };
  const save = async (extra?: Fields) => {
    await muts.save.mutateAsync({ reelId: reel.id, stage, fields: { ...draft, ...(extra ?? {}) } });
    setDirty(false);
  };
  const saveMedia = async (k: string, m: MediaRef | null) => {
    set(k, m);
    try {
      await save({ [k]: m });
    } catch {
      /* onError toast */
    }
  };
  const s = stageDef(stage);
  const str = (k: string) => (typeof draft[k] === "string" ? (draft[k] as string) : "");
  const shotList = (detail.stages[1].fields.shotList as ShotLine[] | undefined) ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <span className="day-label text-tally">{s.dayFull}</span>
        <span>·</span>
        <span>Owner: {s.owner}</span>
        {!editable && <span className="rounded bg-white/5 px-1.5 py-0.5">Read-only for your role</span>}
      </div>

      {stage === 1 && (
        <>
          {(str("whyTrending") || str("hook")) && (
            <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3 text-sm">
              {str("whyTrending") && <p><span className="font-semibold text-zinc-200">Why trending: </span><span className="text-muted-foreground">{str("whyTrending")}</span></p>}
              {str("hook") && <p className="mt-1.5"><span className="font-semibold text-zinc-200">Suggested hook: </span><span className="text-muted-foreground">{str("hook")}</span></p>}
            </div>
          )}
          <Field label="Topic">
            <Input value={str("topic")} onChange={e => set("topic", e.target.value)} disabled={!editable} />
          </Field>
          <Field label="Sources" hint="One source per line — include the URL.">
            <Textarea rows={5} value={str("sources")} onChange={e => set("sources", e.target.value)} disabled={!editable} />
          </Field>
          {extractUrls(str("sources")).length > 0 && (
            <div className="flex flex-col gap-1">
              {extractUrls(str("sources")).map(u => (
                <a key={u} href={u} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 truncate text-xs text-sky-300 hover:underline">
                  <ExternalLink className="h-3 w-3 shrink-0" /> {u}
                </a>
              ))}
            </div>
          )}
          <Field label="Fact-check notes">
            <Textarea rows={3} value={str("factCheckNotes")} onChange={e => set("factCheckNotes", e.target.value)} disabled={!editable} />
          </Field>
        </>
      )}

      {stage === 2 && (
        <>
          <Field label="Opening hook">
            <Input value={str("hook")} onChange={e => set("hook", e.target.value)} disabled={!editable} />
          </Field>
          <Field label={`${lang} script`}>
            <Textarea rows={7} value={str("script")} onChange={e => set("script", e.target.value)} disabled={!editable} className="font-[Noto_Sans_Kannada,Plus_Jakarta_Sans]" />
          </Field>
          <Field label="One takeaway">
            <Input value={str("takeaway")} onChange={e => set("takeaway", e.target.value)} disabled={!editable} />
          </Field>
          <Field label="On-screen shot list" hint="Map each script line to the visual shown on screen.">
            <div className="space-y-2">
              {((draft.shotList as ShotLine[]) ?? []).map((row, i) => (
                <div key={i} className="grid grid-cols-[22px_1fr_1fr_32px] items-center gap-2">
                  <span className="text-xs tabular-nums text-muted-foreground">{i + 1}</span>
                  <Input placeholder="Script line" value={row.line} disabled={!editable} onChange={e => set("shotList", ((draft.shotList as ShotLine[]) ?? []).map((r, j) => (j === i ? { ...r, line: e.target.value } : r)))} />
                  <Input placeholder="Visual" value={row.visual} disabled={!editable} onChange={e => set("shotList", ((draft.shotList as ShotLine[]) ?? []).map((r, j) => (j === i ? { ...r, visual: e.target.value } : r)))} />
                  {editable && (
                    <Button variant="ghost" size="icon" className="h-8 w-8" aria-label="Remove shot" onClick={() => set("shotList", ((draft.shotList as ShotLine[]) ?? []).filter((_, j) => j !== i))}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              ))}
              {editable && (
                <Button variant="secondary" size="sm" onClick={() => set("shotList", [...((draft.shotList as ShotLine[]) ?? []), { line: "", visual: "" }])}>
                  <Plus className="h-3.5 w-3.5" /> Add shot
                </Button>
              )}
              {!editable && ((draft.shotList as ShotLine[]) ?? []).length === 0 && <p className="text-xs text-muted-foreground">No shots yet.</p>}
            </div>
          </Field>
        </>
      )}

      {stage === 3 && (
        <>
          <MediaField label={`ElevenLabs ${lang} voiceover`} hint="Upload the MP3/WAV export or paste the ElevenLabs share link." kind="audio" value={draft.voiceover as MediaRef} onChange={m => void saveMedia("voiceover", m)} disabled={!editable} upload={upload} />
          <MediaField label="HeyGen presenter clip" hint="Upload the MP4 export or paste the HeyGen share link." kind="video" value={draft.presenter as MediaRef} onChange={m => void saveMedia("presenter", m)} disabled={!editable} upload={upload} />
        </>
      )}

      {stage === 4 && (
        <>
          {shotList.length === 0 && <p className="rounded-lg border border-amber-500/20 bg-amber-500/[0.06] px-3 py-2 text-xs text-amber-200">Add a shot list in the Script stage first — each clip maps to a shot-list line.</p>}
          {((draft.clips as DemoClip[]) ?? []).map((clip, i) => (
            <div key={i} className="space-y-2 rounded-xl border border-white/[0.07] p-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold">Clip {i + 1}</span>
                {editable && (
                  <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => void save({ clips: ((draft.clips as DemoClip[]) ?? []).filter((_, j) => j !== i) }).then(() => toast.success("Clip removed"))}>
                    <Trash2 className="h-3.5 w-3.5" /> Remove clip
                  </Button>
                )}
              </div>
              <Field label="Maps to shot-list line">
                <Select
                  value={typeof clip.shotIndex === "number" && clip.shotIndex >= 0 ? String(clip.shotIndex) : undefined}
                  onValueChange={v => set("clips", ((draft.clips as DemoClip[]) ?? []).map((c, j) => (j === i ? { ...c, shotIndex: Number(v) } : c)))}
                  disabled={!editable}
                >
                  <SelectTrigger className="w-full"><SelectValue placeholder="Pick a shot-list line" /></SelectTrigger>
                  <SelectContent>
                    {shotList.map((s2, idx) => (
                      <SelectItem key={idx} value={String(idx)}>{idx + 1}. {s2.line || "(empty line)"} → {s2.visual || "(no visual)"}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Input placeholder="Note (optional)" value={clip.note ?? ""} disabled={!editable} onChange={e => set("clips", ((draft.clips as DemoClip[]) ?? []).map((c, j) => (j === i ? { ...c, note: e.target.value } : c)))} />
              <MediaField
                label="Demo / supporting footage"
                kind="video"
                value={clip.media}
                disabled={!editable}
                upload={upload}
                onChange={m => {
                  const next = ((draft.clips as DemoClip[]) ?? []).map((c, j) => (j === i ? { ...c, media: m } : c));
                  set("clips", next);
                  void save({ clips: next }).catch(() => undefined);
                }}
              />
            </div>
          ))}
          {editable && (
            <Button variant="secondary" size="sm" onClick={() => set("clips", [...((draft.clips as DemoClip[]) ?? []), { media: null, shotIndex: -1 }])}>
              <Plus className="h-3.5 w-3.5" /> Add clip
            </Button>
          )}
          {!editable && ((draft.clips as DemoClip[]) ?? []).length === 0 && <p className="text-xs text-muted-foreground">No clips yet.</p>}
        </>
      )}

      {stage === 5 && (
        <>
          {reel.effectiveStatus === "changes_requested" && detail.approvals[0]?.decision === "changes_requested" && (
            <div className="rounded-lg border border-amber-500/25 bg-amber-500/[0.07] p-3 text-sm">
              <div className="font-semibold text-amber-200">Changes requested by {detail.approvals[0].reviewer}</div>
              <p className="mt-1 text-amber-100/80">{detail.approvals[0].comment}</p>
              <p className="mt-2 text-xs text-muted-foreground">Upload a new rough cut and mark this stage Done to send it back for approval.</p>
            </div>
          )}
          <MediaField label="Rough cut" hint="Presenter + voiceover + demos combined." kind="video" value={draft.roughCut as MediaRef} onChange={m => void saveMedia("roughCut", m)} disabled={!editable} upload={upload} />
        </>
      )}

      {stage === 6 && <ApprovalPanel detail={detail} draft={draft} set={set} editable={editable} muts={muts} />}

      {stage === 7 && <SchedulePanel detail={detail} draft={draft} set={set} save={save} editable={detail.permissions.editableStages.includes(7)} muts={muts} />}

      {stage !== 6 && stage !== 7 && <StageFooter stage={stage} data={data} editable={editable} dirty={dirty} onSave={() => save()} muts={muts} reel={reel} />}
      {stage === 6 && editable && (
        <div className="flex justify-end">
          <LoadingButton variant="secondary" size="sm" loading={muts.save.isPending} disabled={!dirty} onClick={() => void save().then(() => toast.success("Captions & checklist saved"))}>
            Save captions & checklist
          </LoadingButton>
        </div>
      )}
    </div>
  );
}

function ApprovalPanel({ detail, draft, set, editable, muts }: { detail: ReelDetail; draft: Fields; set: (k: string, v: unknown) => void; editable: boolean; muts: Muts }) {
  const lang = useReelLanguage(detail.batch.brandId);
  const reel = detail.reel;
  const checklist = (draft.checklist ?? {}) as Record<string, boolean>;
  const roughCut = detail.stages[4].fields.roughCut as MediaRef | undefined;
  const [mode, setMode] = React.useState<"approved" | "changes_requested" | null>(null);
  const [comment, setComment] = React.useState("");
  const atStage = reel.currentStage === 6;
  // Approval validates the saved captions/checklist, so unsaved edits must be saved first.
  const saved6 = detail.stages[5].fields;
  const dirtyApproval =
    (draft.captions ?? "") !== (saved6.captions ?? "") || JSON.stringify(draft.checklist ?? {}) !== JSON.stringify(saved6.checklist ?? {});
  const items: [string, string][] = [["pronunciation", "Pronunciation ✓"], ["demoAccuracy", "Demo accuracy ✓"], ["captions", "Captions ✓"]];
  return (
    <div className="space-y-4">
      {roughCut ? <MediaPlayer media={roughCut} kind="video" /> : <p className="text-xs text-muted-foreground">No rough cut attached yet.</p>}
      <Field label={`${lang} captions`}>
        <Textarea rows={5} value={typeof draft.captions === "string" ? draft.captions : ""} onChange={e => set("captions", e.target.value)} disabled={!editable} />
      </Field>
      <div className="space-y-2">
        <Label className="text-[12.5px] font-semibold text-zinc-300">Review checklist</Label>
        {items.map(([k, label]) => (
          <label key={k} className="flex items-center gap-2.5 text-sm">
            <Checkbox checked={!!checklist[k]} disabled={!editable} onCheckedChange={v => set("checklist", { ...checklist, [k]: v === true })} />
            {label}
          </label>
        ))}
      </div>
      {detail.stages[5].missing.length > 0 && atStage && (
        <div className="rounded-lg border border-amber-500/20 bg-amber-500/[0.06] px-3 py-2 text-xs text-amber-200">
          <span className="font-semibold">Needed before approval:</span> {detail.stages[5].missing.join(" · ")}
        </div>
      )}
      {detail.permissions.canDecide && atStage && (
        <div className="flex flex-wrap gap-2 rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
          <span className="mr-auto self-center text-sm font-semibold">Owner / client decision</span>
          <Button variant="outline" className="border-amber-500/30 text-amber-200 hover:bg-amber-500/10" onClick={() => { setMode("changes_requested"); setComment(""); }}>
            <XCircle className="h-4 w-4" /> Request changes
          </Button>
          <Button disabled={detail.stages[5].missing.length > 0 || dirtyApproval} title={detail.stages[5].missing.length ? "Finish captions and the checklist first" : dirtyApproval ? "Save captions & checklist first" : undefined} onClick={() => { setMode("approved"); setComment(""); }}>
            <CheckCircle2 className="h-4 w-4" /> Approve
          </Button>
        </div>
      )}
      {detail.approvals.length > 0 && (
        <div className="space-y-2">
          <div className="day-label">Approval history</div>
          {detail.approvals.map(a => (
            <div key={a.id} className="rounded-lg border border-white/[0.06] p-2.5 text-sm">
              <div className="flex items-center gap-2">
                {a.decision === "approved" ? <CheckCircle2 className="h-4 w-4 text-emerald-400" /> : <XCircle className="h-4 w-4 text-amber-400" />}
                <span className="font-semibold">{a.reviewer}</span>
                <span className="text-muted-foreground">{a.decision === "approved" ? "approved" : "requested changes"}</span>
                <span className="ml-auto text-xs text-muted-foreground">{timeAgo(a.createdAt)}</span>
              </div>
              {a.comment && <p className="mt-1 pl-6 text-muted-foreground">{a.comment}</p>}
            </div>
          ))}
        </div>
      )}
      <ConfirmDialog
        open={mode !== null}
        onOpenChange={o => !o && setMode(null)}
        title={mode === "approved" ? "Approve this Reel?" : "Request changes"}
        description={mode === "approved" ? "It moves to Schedule & Review." : "The Reel goes back to Rough Cut with your comment."}
        confirmLabel={mode === "approved" ? "Approve" : "Send back to Rough Cut"}
        loading={muts.decide.isPending}
        onConfirm={async () => {
          if (mode === "changes_requested" && !comment.trim()) {
            toast.error("Add a comment explaining the changes.");
            return;
          }
          try {
            await muts.decide.mutateAsync({ reelId: reel.id, decision: mode!, comment: comment.trim() || undefined });
            toast.success(mode === "approved" ? "Approved — moved to Schedule & Review" : "Changes requested — sent back to Rough Cut");
            setMode(null);
          } catch {
            /* toast via onError */
          }
        }}
      >
        <Textarea autoFocus rows={4} value={comment} onChange={e => setComment(e.target.value)} placeholder={mode === "approved" ? "Optional comment" : "What needs to change? (required)"} />
      </ConfirmDialog>
    </div>
  );
}

function SchedulePanel({ detail, draft, set, save, editable, muts }: { detail: ReelDetail; draft: Fields; set: (k: string, v: unknown) => void; save: (extra?: Fields) => Promise<void>; editable: boolean; muts: Muts }) {
  const reel = detail.reel;
  const atStage = reel.currentStage === 7;
  const scheduled = reel.effectiveStatus === "scheduled";
  const [date, setDate] = React.useState<string>(detail.schedule?.date ?? (draft.date as string) ?? detail.stages[6].dueDate);
  const [platforms, setPlatforms] = React.useState<string[]>(detail.schedule?.platforms ?? (draft.platforms as string[]) ?? []);
  const [q, setQ] = React.useState("");
  const questions = (draft.commentQuestions as CommentQuestion[]) ?? [];
  React.useEffect(() => {
    setDate(detail.schedule?.date ?? detail.stages[6].dueDate);
    setPlatforms(detail.schedule?.platforms ?? []);
  }, [detail.schedule, detail.stages]);
  return (
    <div className="space-y-5">
      {!atStage && <p className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-xs text-muted-foreground">Scheduling unlocks once the Reel is approved at Captions & Approval.</p>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Publish date" hint="One Reel per day per platform.">
          <Input type="date" value={date} onChange={e => setDate(e.target.value)} disabled={!editable || !atStage || scheduled} />
        </Field>
        <Field label="Platforms">
          <div className="flex flex-wrap gap-1.5">
            {PLATFORMS.map(p => {
              const on = platforms.includes(p);
              return (
                <button
                  key={p}
                  type="button"
                  disabled={!editable || !atStage || scheduled}
                  onClick={() => setPlatforms(on ? platforms.filter(x => x !== p) : [...platforms, p])}
                  className={cn("rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors disabled:opacity-60", on ? "border-tally/50 bg-tally/15 text-[#ffb39d]" : "border-white/10 text-muted-foreground hover:text-foreground")}
                >
                  {p}
                </button>
              );
            })}
          </div>
        </Field>
      </div>
      {editable && atStage && (
        <div className="flex flex-wrap items-center gap-2">
          {scheduled ? (
            <>
              <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#ff9b7e]"><Calendar className="h-4 w-4" /> Scheduled for {formatDay(detail.schedule!.date, { weekday: "long", day: "numeric", month: "short" })} on {detail.schedule!.platforms.join(", ")}</span>
              <LoadingButton variant="ghost" size="sm" className="ml-auto" loading={muts.unschedule.isPending} onClick={() => muts.unschedule.mutate({ reelId: reel.id })}>Unschedule</LoadingButton>
            </>
          ) : (
            <LoadingButton loading={muts.schedule.isPending} onClick={() => muts.schedule.mutate({ reelId: reel.id, date, platforms })} disabled={platforms.length === 0}>
              <Calendar className="h-4 w-4" /> Schedule Reel
            </LoadingButton>
          )}
        </div>
      )}
      {!editable && scheduled && <p className="text-sm text-[#ff9b7e]">Scheduled for {detail.schedule!.date} on {detail.schedule!.platforms.join(", ")}</p>}

      <div className="space-y-2 border-t border-white/[0.07] pt-4">
        <div className="text-sm font-semibold">Comment questions from viewers</div>
        <p className="text-xs text-muted-foreground">Log questions from the comments and send good ones to the Trending backlog as future topics.</p>
        {questions.length === 0 && <p className="text-xs text-muted-foreground">No questions logged yet.</p>}
        {questions.map((cq, i) => (
          <div key={i} className="flex items-center gap-2 rounded-lg border border-white/[0.06] px-3 py-2 text-sm">
            <MessageSquare className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            <span className="flex-1">{cq.text}</span>
            {cq.sentToBacklog ? (
              <span className="text-xs text-emerald-300">In backlog</span>
            ) : (
              editable && (
                <LoadingButton size="sm" variant="secondary" className="h-7 text-xs" loading={muts.toBacklog.isPending && muts.toBacklog.variables?.index === i} onClick={() => muts.toBacklog.mutate({ reelId: reel.id, index: i })}>
                  <Send className="h-3 w-3" /> Send to Trending backlog
                </LoadingButton>
              )
            )}
          </div>
        ))}
        {editable && (
          <div className="flex gap-2">
            <Input value={q} onChange={e => setQ(e.target.value)} placeholder="e.g. Does this work on Android?" />
            <LoadingButton
              variant="secondary"
              loading={muts.save.isPending}
              onClick={async () => {
                if (!q.trim()) return toast.error("Type a question first");
                const next = [...questions, { text: q.trim(), sentToBacklog: false }];
                set("commentQuestions", next);
                try {
                  await save({ commentQuestions: next });
                  setQ("");
                  toast.success("Question logged");
                } catch {
                  /* toast */
                }
              }}
            >
              Log question
            </LoadingButton>
          </div>
        )}
      </div>
    </div>
  );
}

function AssigneePicker({ detail }: { detail: ReelDetail }) {
  const members = trpc.team.members.useQuery();
  const utils = trpc.useUtils();
  const m = trpc.pipeline.setAssignees.useMutation({
    onSuccess: () => { toast.success("Assignees updated"); void utils.invalidate(); },
    onError: e => toast.error(errMsg(e)),
  });
  const ids = detail.reel.assignees.map(a => a.id);
  if (!detail.permissions.canAssign) return <AvatarStack people={detail.reel.assignees} />;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="sm" className="h-8 gap-2 px-2">
          {detail.reel.assignees.length ? <AvatarStack people={detail.reel.assignees} /> : <span className="text-xs text-muted-foreground">Unassigned</span>}
          <UserPlus className="h-3.5 w-3.5" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-64 p-1.5">
        <div className="day-label px-2 py-1.5">Assign people</div>
        {(members.data ?? []).filter(p => p.role !== "client").map(p => {
          const on = ids.includes(p.userId);
          return (
            <button
              key={p.userId}
              disabled={m.isPending}
              onClick={() => m.mutate({ reelId: detail.reel.id, userIds: on ? ids.filter(i => i !== p.userId) : [...ids, p.userId] })}
              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-white/5"
            >
              <UserAvatar name={p.name} src={p.avatarUrl} className="h-6 w-6" />
              <span className="flex-1 truncate">{p.name}</span>
              <span className="text-[10px] text-muted-foreground">{p.role}</span>
              {on && <Check className="h-4 w-4 text-tally" />}
            </button>
          );
        })}
      </PopoverContent>
    </Popover>
  );
}

function CommentsPanel({ detail }: { detail: ReelDetail }) {
  const [body, setBody] = React.useState("");
  const utils = trpc.useUtils();
  const add = trpc.pipeline.addComment.useMutation({
    onSuccess: () => { setBody(""); toast.success("Comment added"); void utils.invalidate(); },
    onError: e => toast.error(errMsg(e)),
  });
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Textarea rows={3} value={body} onChange={e => setBody(e.target.value)} placeholder="Write a comment for the team…" />
        <div className="flex justify-end">
          <LoadingButton size="sm" loading={add.isPending} disabled={!body.trim()} onClick={() => add.mutate({ reelId: detail.reel.id, body })}>
            Comment
          </LoadingButton>
        </div>
      </div>
      {detail.comments.length === 0 && <p className="text-center text-xs text-muted-foreground">No comments yet. Start the conversation above.</p>}
      {detail.comments.map(c => (
        <div key={c.id} className="flex gap-3">
          <UserAvatar name={c.userName} src={c.userAvatar} />
          <div className="min-w-0 flex-1 rounded-lg border border-white/[0.06] bg-white/[0.02] p-2.5">
            <div className="flex items-center gap-2 text-xs">
              <span className="font-semibold text-zinc-200">{c.userName}</span>
              {c.stage && <span className="text-muted-foreground">· {stageDef(c.stage).name}</span>}
              <span className="ml-auto text-muted-foreground">{timeAgo(c.createdAt)}</span>
            </div>
            <p className="mt-1 whitespace-pre-wrap text-sm text-zinc-300">{c.body}</p>
          </div>
        </div>
      ))}
    </div>
  );
}

function HistoryPanel({ detail }: { detail: ReelDetail }) {
  if (detail.history.length === 0) return <p className="text-center text-xs text-muted-foreground">No activity yet.</p>;
  return (
    <ol className="relative space-y-3 border-l border-white/10 pl-4">
      {detail.history.map(h => (
        <li key={h.id} className="relative text-sm">
          <span className="absolute -left-[21px] top-1.5 h-2 w-2 rounded-full bg-tally" />
          <span className="font-semibold text-zinc-200">{h.userName}</span> <span className="text-zinc-400">{h.action}</span>
          <div className="text-xs text-muted-foreground">{new Date(h.createdAt).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</div>
        </li>
      ))}
    </ol>
  );
}

export function ReelSheet() {
  const { reelId, stage, closeReel } = useReelSheet();
  const open = reelId !== null;
  const q = trpc.pipeline.reel.useQuery({ id: reelId ?? 0 }, { enabled: open, refetchInterval: open ? 10_000 : false });
  const muts = useReelMutations(reelId ?? 0);
  const { brandId: selected } = useBrand();
  const [tab, setTab] = React.useState("1");
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const utils = trpc.useUtils();
  const del = trpc.pipeline.deleteReel.useMutation({
    onSuccess: () => { toast.success("Reel deleted"); setConfirmDelete(false); closeReel(); void utils.invalidate(); },
    onError: e => toast.error(errMsg(e)),
  });
  const detail = q.data;

  React.useEffect(() => {
    if (open) setTab(String(stage ?? detail?.reel.currentStage ?? 1));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reelId, stage, open, detail?.reel.id]);

  return (
    <Sheet open={open} onOpenChange={o => !o && closeReel()}>
      <SheetContent side="right" className="w-full gap-0 border-l border-white/10 p-0 sm:max-w-[760px]">
        {!detail ? (
          <div className="space-y-4 p-6">
            <SheetHeader className="p-0">
              <SheetTitle>{q.isError ? "Couldn't load this Reel" : "Loading Reel…"}</SheetTitle>
              <SheetDescription>{q.isError ? errMsg(q.error) : "Fetching stages, files and history."}</SheetDescription>
            </SheetHeader>
            {!q.isError && [1, 2, 3].map(i => <Skeleton key={i} className="h-16 w-full" />)}
          </div>
        ) : (
          <div className="flex h-full min-h-0 flex-col">
            <SheetHeader className="gap-3 border-b border-white/[0.07] p-5 pb-4">
              <div className="flex flex-wrap items-center gap-2 pr-8">
                <StatusBadge status={detail.reel.effectiveStatus} />
                <span className="text-xs tabular-nums text-muted-foreground">{detail.reel.stepsDone}/7 steps</span>
                <span className="text-xs text-muted-foreground">· Week of {formatDay(detail.batch.weekStart, { day: "numeric", month: "short" })}</span>
                <span className="text-xs text-muted-foreground">· Due {detail.reel.dueDay}</span>
              </div>
              <SheetTitle className="text-left text-lg leading-snug font-bold">{detail.reel.title}</SheetTitle>
              <SheetDescription className="sr-only">Reel detail with one tab per pipeline stage.</SheetDescription>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-muted-foreground">Now at</span>
                <span className="rounded-md bg-tally/15 px-2 py-0.5 text-xs font-semibold text-[#ffb39d]">{detail.reel.currentStage}. {stageDef(detail.reel.currentStage).name}</span>
                <div className="ml-auto flex items-center gap-1">
                  <AssigneePicker detail={detail} />
                  <Button asChild variant="ghost" size="sm" className="h-8 px-2 text-xs">
                    <Link href={`/library?brand=${detail.reel.brandId}&reel=${detail.reel.id}`} onClick={() => closeReel()}>
                      <FolderOpen className="h-3.5 w-3.5" /> Files ({detail.files.length})
                    </Link>
                  </Button>
                  {detail.permissions.editableStages.length === 7 && (
                    <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-red-400" aria-label="Delete Reel" onClick={() => setConfirmDelete(true)}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              </div>
            </SheetHeader>
            <Tabs value={tab} onValueChange={setTab} className="flex min-h-0 flex-1 flex-col gap-0">
              <div className="border-b border-white/[0.07] px-3 py-2">
                <ScrollArea className="w-full">
                  <TabsList className="h-auto w-max gap-1 bg-transparent p-0">
                    {STAGES.map(s => {
                      const st = detail.stages[s.n - 1];
                      return (
                        <TabsTrigger key={s.n} value={String(s.n)} className="h-8 gap-1.5 rounded-md px-2.5 text-xs data-[state=active]:bg-white/[0.08]">
                          {st.done ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" /> : detail.reel.currentStage === s.n ? <span className="tally-dot" /> : <span className="h-1.5 w-1.5 rounded-full bg-white/20" />}
                          {s.n}. {s.name}
                        </TabsTrigger>
                      );
                    })}
                    <TabsTrigger value="comments" className="h-8 gap-1.5 rounded-md px-2.5 text-xs data-[state=active]:bg-white/[0.08]">
                      <MessageSquare className="h-3.5 w-3.5" /> Comments ({detail.comments.length})
                    </TabsTrigger>
                    <TabsTrigger value="history" className="h-8 gap-1.5 rounded-md px-2.5 text-xs data-[state=active]:bg-white/[0.08]">
                      <History className="h-3.5 w-3.5" /> History
                    </TabsTrigger>
                  </TabsList>
                </ScrollArea>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
                {STAGES.map(s => (
                  <TabsContent key={s.n} value={String(s.n)} className="mt-0">
                    <StagePanel detail={detail} stage={s.n} muts={muts} brandId={detail.reel.brandId ?? selected ?? 0} />
                  </TabsContent>
                ))}
                <TabsContent value="comments" className="mt-0"><CommentsPanel detail={detail} /></TabsContent>
                <TabsContent value="history" className="mt-0"><HistoryPanel detail={detail} /></TabsContent>
              </div>
            </Tabs>
            <ConfirmDialog
              open={confirmDelete}
              onOpenChange={setConfirmDelete}
              destructive
              title="Delete this Reel?"
              description="Its stage data, comments and approvals are removed. Uploaded files stay in the Library and its topic returns to the backlog."
              confirmLabel="Delete Reel"
              loading={del.isPending}
              onConfirm={() => del.mutate({ reelId: detail.reel.id })}
            />
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
