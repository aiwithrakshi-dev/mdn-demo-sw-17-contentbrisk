import { BrandFields, brandToDraft, draftToInput, emptyBrand, type BrandDraft } from "@/components/app/BrandFields";
import { BrandLogo } from "@/components/app/AppLayout";
import { ConfirmDialog, EmptyState, LoadingButton, PageHeader } from "@/components/app/common";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useBrand } from "@/contexts/BrandContext";
import { errMsg } from "@/lib/session";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { Building2, Clapperboard, Layers, Pencil, Plus, Sparkles, Trash2 } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { useLocation, useSearch } from "wouter";

function NicheDialog({ open, onOpenChange, brandId, niche }: { open: boolean; onOpenChange: (o: boolean) => void; brandId: number; niche: { id: number; name: string; instructions: string | null } | null }) {
  const [name, setName] = React.useState("");
  const [instructions, setInstructions] = React.useState("");
  const [err, setErr] = React.useState<string | null>(null);
  const utils = trpc.useUtils();
  React.useEffect(() => {
    if (open) {
      setName(niche?.name ?? "");
      setInstructions(niche?.instructions ?? "");
      setErr(null);
    }
  }, [open, niche]);
  const onDone = (msg: string) => {
    toast.success(msg);
    onOpenChange(false);
    void utils.invalidate();
  };
  const create = trpc.brands.niches.create.useMutation({ onSuccess: () => onDone("Niche added"), onError: e => toast.error(errMsg(e)) });
  const update = trpc.brands.niches.update.useMutation({ onSuccess: () => onDone("Niche saved"), onError: e => toast.error(errMsg(e)) });
  const submit = () => {
    if (name.trim().length < 2) return setErr("Niche name is required");
    if (niche) update.mutate({ id: niche.id, name: name.trim(), instructions: instructions.trim() });
    else create.mutate({ brandId, name: name.trim(), instructions: instructions.trim() });
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{niche ? "Edit niche" : "Add niche"}</DialogTitle>
          <DialogDescription>Instructions are saved and sent to the AI on every Trending run for this niche.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="niche-name">Name</Label>
            <Input id="niche-name" value={name} onChange={e => { setName(e.target.value); setErr(null); }} className={cn(err && "border-red-500/60")} />
            {err && <p className="text-xs text-red-400">{err}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="niche-ins">AI instructions</Label>
            <Textarea id="niche-ins" rows={6} value={instructions} onChange={e => setInstructions(e.target.value)} placeholder="What to look for, what to avoid, preferred sources…" />
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <LoadingButton loading={create.isPending || update.isPending} onClick={submit}>{niche ? "Save niche" : "Add niche"}</LoadingButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function NichesPanel({ brandId }: { brandId: number }) {
  const q = trpc.brands.niches.list.useQuery({ brandId });
  const [dialog, setDialog] = React.useState<{ open: boolean; niche: { id: number; name: string; instructions: string | null } | null }>({ open: false, niche: null });
  const [toDelete, setToDelete] = React.useState<{ id: number; name: string } | null>(null);
  const utils = trpc.useUtils();
  const del = trpc.brands.niches.delete.useMutation({
    onSuccess: () => { toast.success("Niche deleted"); setToDelete(null); void utils.invalidate(); },
    onError: e => toast.error(errMsg(e)),
  });
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">Each niche keeps its own saved AI instructions.</p>
        <Button size="sm" onClick={() => setDialog({ open: true, niche: null })}><Plus className="h-4 w-4" /> Add niche</Button>
      </div>
      {q.isLoading && <Skeleton className="h-20 w-full" />}
      {q.data?.length === 0 && <EmptyState icon={Layers} title="No niches yet" description="Add a niche to focus trend research." action={<Button size="sm" onClick={() => setDialog({ open: true, niche: null })}><Plus className="h-4 w-4" /> Add niche</Button>} />}
      {q.data?.map(n => (
        <div key={n.id} className="surface p-4">
          <div className="flex items-start gap-3">
            <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-tally" />
            <div className="min-w-0 flex-1">
              <div className="font-semibold">{n.name}</div>
              <p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">{n.instructions || "No instructions yet."}</p>
            </div>
            <Button variant="ghost" size="icon" className="h-8 w-8" aria-label="Edit niche" onClick={() => setDialog({ open: true, niche: n })}><Pencil className="h-3.5 w-3.5" /></Button>
            <Button variant="ghost" size="icon" className="h-8 w-8 hover:text-red-400" aria-label="Delete niche" onClick={() => setToDelete(n)}><Trash2 className="h-3.5 w-3.5" /></Button>
          </div>
        </div>
      ))}
      <NicheDialog open={dialog.open} onOpenChange={o => setDialog(d => ({ ...d, open: o }))} brandId={brandId} niche={dialog.niche} />
      <ConfirmDialog open={!!toDelete} onOpenChange={o => !o && setToDelete(null)} destructive title={`Delete “${toDelete?.name}”?`} description="Its saved AI instructions are removed. Existing topics stay." confirmLabel="Delete niche" loading={del.isPending} onConfirm={() => del.mutate({ id: toDelete!.id })} />
    </div>
  );
}

function BrandSheet({ open, onOpenChange, brandId, initialTab }: { open: boolean; onOpenChange: (o: boolean) => void; brandId: number | null; initialTab?: string }) {
  const q = trpc.brands.get.useQuery({ id: brandId ?? 0 }, { enabled: open && !!brandId });
  const [draft, setDraft] = React.useState<BrandDraft>(emptyBrand());
  const [nameErr, setNameErr] = React.useState<string | null>(null);
  const [tab, setTab] = React.useState(initialTab ?? "profile");
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const { setBrandId } = useBrand();
  const utils = trpc.useUtils();
  const [createdId, setCreatedId] = React.useState<number | null>(null);
  const id = brandId ?? createdId;

  React.useEffect(() => {
    if (!open) return;
    setTab(initialTab ?? "profile");
    setNameErr(null);
    if (!brandId) {
      setDraft(emptyBrand());
      setCreatedId(null);
    }
  }, [open, brandId, initialTab]);
  React.useEffect(() => {
    if (q.data && open) setDraft(brandToDraft(q.data));
  }, [q.data, open]);

  const create = trpc.brands.create.useMutation({
    onSuccess: r => { toast.success("Brand created — now add a niche"); setCreatedId(r.id); setBrandId(r.id); setTab("niches"); void utils.invalidate(); },
    onError: e => toast.error(errMsg(e)),
  });
  const update = trpc.brands.update.useMutation({
    onSuccess: r => { toast.success(`Brand saved — profile ${r.profileComplete}%`); void utils.invalidate(); },
    onError: e => toast.error(errMsg(e)),
  });
  const del = trpc.brands.delete.useMutation({
    onSuccess: () => { toast.success("Brand deleted"); setConfirmDelete(false); onOpenChange(false); localStorage.removeItem("cb_brand"); void utils.invalidate(); },
    onError: e => toast.error(errMsg(e)),
  });

  const save = () => {
    if (draft.name.trim().length < 2) {
      setNameErr("Brand name is required");
      setTab("profile");
      return;
    }
    const input = draftToInput({ ...draft, name: draft.name.trim() });
    if (id) update.mutate({ id, ...input });
    else create.mutate(input);
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full gap-0 p-0 sm:max-w-[580px]">
        <SheetHeader className="border-b border-white/[0.07] p-5">
          <SheetTitle>{id ? draft.name || "Edit brand" : "New brand"}</SheetTitle>
          <SheetDescription>Brand profile and niches. Trending unlocks when the profile is 100% complete.</SheetDescription>
        </SheetHeader>
        <Tabs value={tab} onValueChange={setTab} className="flex min-h-0 flex-1 flex-col">
          <TabsList className="mx-5 mt-4 w-fit">
            <TabsTrigger value="profile">Profile</TabsTrigger>
            <TabsTrigger value="niches" disabled={!id}>Niches</TabsTrigger>
          </TabsList>
          <div className="min-h-0 flex-1 overflow-y-auto p-5">
            <TabsContent value="profile" className="mt-0">
              {brandId && q.isLoading ? <Skeleton className="h-96 w-full" /> : <BrandFields value={draft} onChange={v => { setDraft(v); setNameErr(null); }} brandId={id ?? undefined} nameError={nameErr} />}
            </TabsContent>
            <TabsContent value="niches" className="mt-0">{id && <NichesPanel brandId={id} />}</TabsContent>
          </div>
        </Tabs>
        <SheetFooter className="flex-row justify-between border-t border-white/[0.07] p-4">
          {id ? <Button variant="ghost" className="text-red-400 hover:text-red-300" onClick={() => setConfirmDelete(true)}><Trash2 className="h-4 w-4" /> Delete</Button> : <span />}
          <div className="flex gap-2">
            <Button variant="ghost" onClick={() => onOpenChange(false)}>Close</Button>
            {tab === "profile" && <LoadingButton loading={create.isPending || update.isPending} onClick={save}>{id ? "Save brand" : "Create brand"}</LoadingButton>}
          </div>
        </SheetFooter>
        <ConfirmDialog open={confirmDelete} onOpenChange={setConfirmDelete} destructive title={`Delete ${draft.name}?`} description="Niches and topics for this brand are removed. Brands with pipeline batches can't be deleted." confirmLabel="Delete brand" loading={del.isPending} onConfirm={() => { if (id) del.mutate({ id }); }} />
      </SheetContent>
    </Sheet>
  );
}

export default function Brands() {
  const q = trpc.brands.list.useQuery();
  const search = new URLSearchParams(useSearch());
  const [, navigate] = useLocation();
  const [sheet, setSheet] = React.useState<{ open: boolean; id: number | null; tab?: string }>({ open: false, id: null });

  React.useEffect(() => {
    if (search.get("new") === "1") {
      setSheet({ open: true, id: null });
      navigate("/brands", { replace: true });
    } else if (search.get("edit")) {
      setSheet({ open: true, id: Number(search.get("edit")) });
      navigate("/brands", { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <>
      <PageHeader title="Brands" description="Every brand has its own profile, niches, pipeline and library." actions={<Button onClick={() => setSheet({ open: true, id: null })}><Plus className="h-4 w-4" /> New brand</Button>} />
      {q.isLoading && <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{[1, 2, 3].map(i => <Skeleton key={i} className="h-44" />)}</div>}
      {q.data?.length === 0 && <EmptyState icon={Building2} title="No brands yet" description="Create a brand to start researching and producing Reels." action={<Button onClick={() => setSheet({ open: true, id: null })}><Plus className="h-4 w-4" /> New brand</Button>} />}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {q.data?.map(b => (
          <button key={b.id} onClick={() => setSheet({ open: true, id: b.id })} className="surface group flex flex-col p-5 text-left transition-colors hover:border-white/15">
            <div className="flex items-start gap-3">
              <BrandLogo name={b.name} src={b.logoUrl} size="lg" />
              <div className="min-w-0 flex-1">
                <div className="truncate font-bold">{b.name}</div>
                <div className="mt-0.5 text-xs text-muted-foreground">{b.language ?? "No language"} · {(b.platforms ?? []).join(", ") || "No platforms"}</div>
              </div>
              <Pencil className="h-4 w-4 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
            </div>
            <div className="mt-5 grid grid-cols-2 gap-2 text-sm">
              <div className="rounded-lg bg-white/[0.03] px-3 py-2"><div className="flex items-center gap-1.5 text-xs text-muted-foreground"><Layers className="h-3.5 w-3.5" /> Niches</div><div className="mt-0.5 text-lg font-bold tabular-nums">{b.nicheCount}</div></div>
              <div className="rounded-lg bg-white/[0.03] px-3 py-2"><div className="flex items-center gap-1.5 text-xs text-muted-foreground"><Clapperboard className="h-3.5 w-3.5" /> Active Reels</div><div className="mt-0.5 text-lg font-bold tabular-nums">{b.activeReels}</div></div>
            </div>
            <div className="mt-4">
              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground">Profile</span>
                {b.completion.percent === 100 ? <Badge variant="outline" className="border-emerald-500/30 text-emerald-300">Complete</Badge> : <span className="font-semibold text-tally">{b.completion.percent}%</span>}
              </div>
              <Progress value={b.completion.percent} className="mt-1.5 h-1.5" />
            </div>
          </button>
        ))}
      </div>
      <BrandSheet open={sheet.open} onOpenChange={o => setSheet(s => ({ ...s, open: o }))} brandId={sheet.id} initialTab={sheet.tab} />
    </>
  );
}
