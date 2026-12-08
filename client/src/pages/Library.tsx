import { ConfirmDialog, EmptyState, LoadingButton, PageHeader } from "@/components/app/common";
import { Breadcrumb, BreadcrumbItem, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from "@/components/ui/breadcrumb";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useBrand } from "@/contexts/BrandContext";
import { useReelSheet } from "@/contexts/ReelSheetContext";
import { errMsg, useSession } from "@/lib/session";
import { trpc } from "@/lib/trpc";
import type { LibraryFile } from "@/lib/types";
import { uploadToLibrary, validateFile } from "@/lib/upload";
import { cn } from "@/lib/utils";
import { ACCEPT_ATTR, FILE_TYPES, formatBytes, stageDef, type FileType } from "@shared/stages";
import {
  CheckCircle2,
  Download,
  File as FileIcon,
  FileText,
  Film,
  Folder,
  FolderInput,
  FolderPlus,
  Image as ImageIcon,
  LayoutGrid,
  List,
  Loader2,
  MoreHorizontal,
  Music,
  Pencil,
  Search,
  Trash2,
  Upload,
  X,
  XCircle,
} from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { useLocation, useSearch } from "wouter";

const TYPE_ICON: Record<FileType, typeof FileIcon> = { image: ImageIcon, video: Film, audio: Music, pdf: FileText, doc: FileText, text: FileText };

type FolderRow = { id: number; name: string; parentId: number | null; brandId: number };

function FilePreview({ file, onClose }: { file: LibraryFile | null; onClose: () => void }) {
  const [text, setText] = React.useState<string | null>(null);
  const { openReel } = useReelSheet();
  React.useEffect(() => {
    setText(null);
    if (file?.type === "text") {
      fetch(file.url)
        .then(r => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
        .then(t => setText(t.slice(0, 200_000)))
        .catch(() => setText("Couldn't load this file's text."));
    }
  }, [file]);
  return (
    <Dialog open={!!file} onOpenChange={o => !o && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
        {file && (
          <>
            <DialogHeader>
              <DialogTitle className="truncate pr-6">{file.name}</DialogTitle>
              <DialogDescription>
                {file.brandName} · {formatBytes(file.size)} · {file.type.toUpperCase()}
                {file.reel && <> · Reel “{file.reel.title}”{file.stage ? ` · ${stageDef(file.stage).name}` : ""}</>}
              </DialogDescription>
            </DialogHeader>
            <div className="min-h-[120px]">
              {file.type === "image" && <img src={file.url} alt={file.name} className="mx-auto max-h-[65vh] rounded-lg object-contain" />}
              {file.type === "video" && <video src={file.url} controls playsInline className="max-h-[65vh] w-full rounded-lg bg-black" />}
              {file.type === "audio" && <audio src={file.url} controls className="w-full" />}
              {file.type === "text" && <pre className="max-h-[60vh] overflow-auto whitespace-pre-wrap rounded-lg border border-white/10 bg-black/40 p-4 text-sm">{text ?? "Loading…"}</pre>}
              {file.type === "pdf" && <iframe src={file.url} title={file.name} className="h-[65vh] w-full rounded-lg border border-white/10 bg-white" />}
              {file.type === "doc" && <p className="rounded-lg border border-white/10 p-6 text-center text-sm text-muted-foreground">Office documents can't be previewed in the browser. Download to open it.</p>}
            </div>
            <DialogFooter className="gap-2">
              {file.reel && (
                <Button variant="secondary" onClick={() => { onClose(); openReel(file.reel!.id, file.stage ?? undefined); }}>
                  Open Reel{file.stage ? ` · ${stageDef(file.stage).name}` : ""}
                </Button>
              )}
              <Button asChild><a href={file.url} target="_blank" rel="noreferrer" download={file.name}><Download className="h-4 w-4" /> Download</a></Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function FolderPicker({ open, onOpenChange, brandId, excludeId, title, onPick, loading }: { open: boolean; onOpenChange: (o: boolean) => void; brandId: number; excludeId?: number; title: string; onPick: (folderId: number) => void; loading?: boolean }) {
  const q = trpc.library.folders.useQuery({ brandId }, { enabled: open });
  const [sel, setSel] = React.useState<number | null>(null);
  React.useEffect(() => setSel(null), [open]);
  const list = q.data?.folders ?? [];
  const excluded = new Set<number>();
  if (excludeId) {
    excluded.add(excludeId);
    let changed = true;
    while (changed) {
      changed = false;
      for (const f of list) if (f.parentId && excluded.has(f.parentId) && !excluded.has(f.id)) { excluded.add(f.id); changed = true; }
    }
  }
  const render = (parentId: number | null, depth: number): React.ReactNode =>
    list
      .filter(f => f.parentId === parentId && !excluded.has(f.id))
      .map(f => (
        <React.Fragment key={f.id}>
          <button onClick={() => setSel(f.id)} className={cn("flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-white/5", sel === f.id && "bg-tally/15 text-[#ffb39d]")} style={{ paddingLeft: 8 + depth * 16 }}>
            <Folder className="h-4 w-4 shrink-0" /> <span className="truncate">{f.name}</span>
          </button>
          {render(f.id, depth + 1)}
        </React.Fragment>
      ));
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>Choose the destination folder.</DialogDescription>
        </DialogHeader>
        <div className="max-h-80 overflow-y-auto rounded-lg border border-white/10 p-1.5">{q.isLoading ? <Skeleton className="h-24" /> : render(null, 0)}</div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <LoadingButton loading={loading} disabled={!sel} onClick={() => sel && onPick(sel)}>Move here</LoadingButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function NameDialog({ open, onOpenChange, title, initial, onSubmit, loading, label }: { open: boolean; onOpenChange: (o: boolean) => void; title: string; initial: string; onSubmit: (v: string) => void; loading?: boolean; label: string }) {
  const [v, setV] = React.useState(initial);
  const [err, setErr] = React.useState<string | null>(null);
  React.useEffect(() => { if (open) { setV(initial); setErr(null); } }, [open, initial]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{label}</DialogDescription>
        </DialogHeader>
        <form onSubmit={e => { e.preventDefault(); if (!v.trim()) return setErr("Name is required"); onSubmit(v.trim()); }} className="space-y-2">
          <Input autoFocus value={v} onChange={e => { setV(e.target.value); setErr(null); }} className={cn(err && "border-red-500/60")} />
          {err && <p className="text-xs text-red-400">{err}</p>}
          <DialogFooter className="pt-3">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
            <LoadingButton type="submit" loading={loading}>Save</LoadingButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

type UploadItem = { key: string; name: string; size: number; progress: number; status: "uploading" | "done" | "error"; error?: string };

export default function Library() {
  const { brandId: selectedBrand, brands } = useBrand();
  const { role } = useSession();
  const { openReel } = useReelSheet();
  const readOnly = role === "client";
  const search = new URLSearchParams(useSearch());
  const [, navigate] = useLocation();
  const [brandFilter, setBrandFilter] = React.useState<string>(search.get("brand") ?? "current");
  const [folderId, setFolderId] = React.useState<number | null>(null);
  const [typeFilter, setTypeFilter] = React.useState<string>("all");
  const [reelFilter, setReelFilter] = React.useState<string>(search.get("reel") ?? "all");
  const [q, setQ] = React.useState("");
  const [debounced, setDebounced] = React.useState("");
  const [view, setView] = React.useState<"grid" | "list">(() => (localStorage.getItem("cb_lib_view") as "grid" | "list") ?? "grid");
  const [preview, setPreview] = React.useState<LibraryFile | null>(null);
  const [uploads, setUploads] = React.useState<UploadItem[]>([]);
  const [dragOver, setDragOver] = React.useState(false);
  const [nameDialog, setNameDialog] = React.useState<{ mode: "new" | "renameFolder" | "renameFile"; id?: number; initial: string } | null>(null);
  const [moveDialog, setMoveDialog] = React.useState<{ kind: "folder" | "file"; id: number; name: string } | null>(null);
  const [delDialog, setDelDialog] = React.useState<{ kind: "folder" | "file"; id: number; name: string } | null>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const utils = trpc.useUtils();

  React.useEffect(() => {
    const t = setTimeout(() => setDebounced(q), 250);
    return () => clearTimeout(t);
  }, [q]);
  React.useEffect(() => {
    if (search.get("brand") || search.get("reel") || search.get("upload")) {
      if (search.get("upload") === "1") setTimeout(() => inputRef.current?.click(), 300);
      navigate("/library", { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const brandId: number | null = brandFilter === "all" ? null : brandFilter === "current" ? selectedBrand : Number(brandFilter);
  React.useEffect(() => setFolderId(null), [brandId]);
  React.useEffect(() => localStorage.setItem("cb_lib_view", view), [view]);

  const list = trpc.library.list.useQuery(
    { brandId, folderId, search: debounced || undefined, type: typeFilter === "all" ? null : (typeFilter as FileType), reelId: reelFilter === "all" ? null : Number(reelFilter) },
    { enabled: brandFilter === "all" || !!brandId, refetchInterval: 15_000 },
  );
  const reels = trpc.library.reels.useQuery({ brandId });
  const currentFolder = list.data?.mode === "folder" ? list.data.folderId : null;
  const path = trpc.library.folderPath.useQuery({ id: currentFolder ?? 0 }, { enabled: !!currentFolder });

  const done = (msg: string) => () => {
    toast.success(msg);
    void utils.library.invalidate();
  };
  const onErr = (e: unknown) => toast.error(errMsg(e));
  const createFolder = trpc.library.createFolder.useMutation({ onSuccess: () => { setNameDialog(null); done("Folder created")(); }, onError: onErr });
  const renameFolder = trpc.library.renameFolder.useMutation({ onSuccess: () => { setNameDialog(null); done("Folder renamed")(); }, onError: onErr });
  const renameFile = trpc.library.renameFile.useMutation({ onSuccess: () => { setNameDialog(null); done("File renamed")(); }, onError: onErr });
  const moveFolder = trpc.library.moveFolder.useMutation({ onSuccess: () => { setMoveDialog(null); done("Folder moved")(); }, onError: onErr });
  const moveFile = trpc.library.moveFile.useMutation({ onSuccess: () => { setMoveDialog(null); done("File moved")(); }, onError: onErr });
  const deleteFolder = trpc.library.deleteFolder.useMutation({ onSuccess: () => { setDelDialog(null); done("Folder deleted")(); }, onError: onErr });
  const deleteFile = trpc.library.deleteFile.useMutation({ onSuccess: () => { setDelDialog(null); done("File deleted")(); }, onError: onErr });

  const startUploads = async (files: FileList | File[]) => {
    if (readOnly) return;
    if (!brandId) {
      toast.error("Pick a single brand to upload into.");
      return;
    }
    const arr = Array.from(files);
    const items: UploadItem[] = arr.map((f, i) => ({ key: `${Date.now()}-${i}-${f.name}`, name: f.name, size: f.size, progress: 0, status: "uploading" }));
    setUploads(u => [...items, ...u]);
    let ok = 0;
    await Promise.all(
      arr.map(async (f, i) => {
        const key = items[i].key;
        const invalid = validateFile(f);
        if (invalid) {
          setUploads(u => u.map(x => (x.key === key ? { ...x, status: "error", error: invalid } : x)));
          return;
        }
        try {
          await uploadToLibrary(f, { brandId, folderId: currentFolder }, p => setUploads(u => u.map(x => (x.key === key ? { ...x, progress: p } : x))));
          ok++;
          setUploads(u => u.map(x => (x.key === key ? { ...x, progress: 100, status: "done" } : x)));
        } catch (e) {
          setUploads(u => u.map(x => (x.key === key ? { ...x, status: "error", error: errMsg(e) } : x)));
        }
      }),
    );
    if (ok) toast.success(`${ok} file${ok > 1 ? "s" : ""} uploaded`);
    if (ok < arr.length) toast.error(`${arr.length - ok} file(s) failed — see the upload list`);
    void utils.library.invalidate();
    if (inputRef.current) inputRef.current.value = "";
  };

  const folders = (list.data?.folders ?? []) as FolderRow[];
  const files = list.data?.files ?? [];
  const isSearch = list.data?.mode === "search";
  const empty = !list.isLoading && folders.length === 0 && files.length === 0;

  const FileMenu = ({ f }: { f: LibraryFile }) =>
    readOnly ? null : (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="File actions" onClick={e => e.stopPropagation()}><MoreHorizontal className="h-4 w-4" /></Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" onClick={e => e.stopPropagation()}>
          <DropdownMenuItem onClick={() => setNameDialog({ mode: "renameFile", id: f.id, initial: f.name })}><Pencil className="h-4 w-4" /> Rename</DropdownMenuItem>
          <DropdownMenuItem onClick={() => setMoveDialog({ kind: "file", id: f.id, name: f.name })}><FolderInput className="h-4 w-4" /> Move</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem className="text-red-400" onClick={() => setDelDialog({ kind: "file", id: f.id, name: f.name })}><Trash2 className="h-4 w-4" /> Delete</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    );
  const FolderMenu = ({ f }: { f: FolderRow }) =>
    readOnly || f.parentId === null ? null : (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Folder actions" onClick={e => e.stopPropagation()}><MoreHorizontal className="h-4 w-4" /></Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" onClick={e => e.stopPropagation()}>
          <DropdownMenuItem onClick={() => setNameDialog({ mode: "renameFolder", id: f.id, initial: f.name })}><Pencil className="h-4 w-4" /> Rename</DropdownMenuItem>
          <DropdownMenuItem onClick={() => setMoveDialog({ kind: "folder", id: f.id, name: f.name })}><FolderInput className="h-4 w-4" /> Move</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem className="text-red-400" onClick={() => setDelDialog({ kind: "folder", id: f.id, name: f.name })}><Trash2 className="h-4 w-4" /> Delete</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    );

  const ReelLink = ({ f }: { f: LibraryFile }) =>
    f.reel ? (
      <button onClick={e => { e.stopPropagation(); openReel(f.reel!.id, f.stage ?? undefined); }} className="truncate text-left text-[11px] text-sky-300 hover:underline">
        Reel #{f.reel.id}{f.stage ? ` · ${stageDef(f.stage).name}` : ""}
      </button>
    ) : null;

  return (
    <div
      onDragOver={e => { if (!readOnly && brandId) { e.preventDefault(); setDragOver(true); } }}
      onDragLeave={e => { if (e.currentTarget === e.target) setDragOver(false); }}
      onDrop={e => { e.preventDefault(); setDragOver(false); if (e.dataTransfer.files.length) void startUploads(e.dataTransfer.files); }}
      className="relative"
    >
      <PageHeader
        title="Library"
        description="Every file, auto-filed into Brand → Week → Reel → Stage."
        actions={
          !readOnly && (
            <>
              <Button variant="secondary" disabled={!brandId || isSearch} onClick={() => setNameDialog({ mode: "new", initial: "" })}><FolderPlus className="h-4 w-4" /> New folder</Button>
              <input ref={inputRef} type="file" multiple accept={ACCEPT_ATTR} className="hidden" onChange={e => e.target.files && void startUploads(e.target.files)} />
              <Button disabled={!brandId} onClick={() => inputRef.current?.click()}><Upload className="h-4 w-4" /> Upload</Button>
            </>
          )
        }
      />

      <div className="surface mb-4 flex flex-col gap-2 p-3 lg:flex-row lg:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input value={q} onChange={e => setQ(e.target.value)} placeholder="Search files and folders" className="h-9 pl-8" />
        </div>
        <Select value={brandFilter} onValueChange={v => { setBrandFilter(v); setReelFilter("all"); }}>
          <SelectTrigger className="h-9 w-full lg:w-56"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="current">Current brand</SelectItem>
            <SelectItem value="all">All brands</SelectItem>
            {brands.map(b => <SelectItem key={b.id} value={String(b.id)}>{b.name}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={typeFilter} onValueChange={setTypeFilter}>
          <SelectTrigger className="h-9 w-full lg:w-36"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All types</SelectItem>
            {FILE_TYPES.map(t => <SelectItem key={t} value={t} className="capitalize">{t}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={reelFilter} onValueChange={setReelFilter}>
          <SelectTrigger className="h-9 w-full lg:w-56"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Reels</SelectItem>
            {reels.data?.map(r => <SelectItem key={r.id} value={String(r.id)}>#{r.id} {r.title.slice(0, 40)}</SelectItem>)}
          </SelectContent>
        </Select>
        <ToggleGroup type="single" value={view} onValueChange={v => v && setView(v as "grid" | "list")} className="shrink-0">
          <ToggleGroupItem value="grid" aria-label="Grid view"><LayoutGrid className="h-4 w-4" /></ToggleGroupItem>
          <ToggleGroupItem value="list" aria-label="List view"><List className="h-4 w-4" /></ToggleGroupItem>
        </ToggleGroup>
      </div>

      {!isSearch && path.data && (
        <Breadcrumb className="mb-4">
          <BreadcrumbList>
            {path.data.map((f, i) => (
              <React.Fragment key={f.id}>
                {i > 0 && <BreadcrumbSeparator />}
                <BreadcrumbItem>
                  {i === path.data.length - 1 ? <BreadcrumbPage className="font-semibold">{f.name}</BreadcrumbPage> : <button className="hover:text-foreground" onClick={() => setFolderId(f.id)}>{f.name}</button>}
                </BreadcrumbItem>
              </React.Fragment>
            ))}
          </BreadcrumbList>
        </Breadcrumb>
      )}
      {isSearch && <p className="mb-4 text-xs text-muted-foreground">Showing filtered results{brandId === null ? " across all brands" : ""}. Clear filters to browse folders.</p>}

      {uploads.length > 0 && (
        <div className="surface mb-4 p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-sm font-semibold">Uploads</span>
            <Button variant="ghost" size="sm" className="h-7 text-xs" disabled={uploads.some(u => u.status === "uploading")} onClick={() => setUploads([])}><X className="h-3.5 w-3.5" /> Clear</Button>
          </div>
          <div className="space-y-2">
            {uploads.map(u => (
              <div key={u.key} className="flex items-center gap-3 text-sm">
                {u.status === "uploading" ? <Loader2 className="h-4 w-4 shrink-0 animate-spin text-tally" /> : u.status === "done" ? <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" /> : <XCircle className="h-4 w-4 shrink-0 text-red-400" />}
                <span className="w-40 truncate sm:w-64">{u.name}</span>
                {u.status === "error" ? <span className="flex-1 truncate text-xs text-red-300">{u.error}</span> : <Progress value={u.progress} className="h-1.5 flex-1" />}
                <span className="w-16 text-right text-xs tabular-nums text-muted-foreground">{u.status === "error" ? "" : `${u.progress}%`}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {list.isLoading && <div className="grid grid-cols-2 gap-3 md:grid-cols-4">{[1, 2, 3, 4].map(i => <Skeleton key={i} className="h-28" />)}</div>}
      {list.isError && <p className="text-sm text-red-300">{errMsg(list.error)}</p>}
      {empty && (
        <EmptyState
          icon={Folder}
          title={isSearch ? "No matching files" : "This folder is empty"}
          description={isSearch ? "Try a different search or filter." : readOnly ? "Files appear here as the team uploads them." : "Drop files here or upload. Pipeline uploads land here automatically."}
          action={!readOnly && !isSearch ? <Button onClick={() => inputRef.current?.click()}><Upload className="h-4 w-4" /> Upload files</Button> : isSearch ? <Button variant="secondary" onClick={() => { setQ(""); setTypeFilter("all"); setReelFilter("all"); setBrandFilter("current"); }}>Clear filters</Button> : undefined}
        />
      )}

      {view === "grid" ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {folders.map(f => (
            <div key={`f${f.id}`} data-folder-card role="button" tabIndex={0} onKeyDown={e => e.key === "Enter" && (setFolderId(f.id), setQ(""))} onClick={() => { setFolderId(f.id); setQ(""); if (isSearch) { setTypeFilter("all"); setReelFilter("all"); } }} className="surface group flex cursor-pointer items-center gap-3 p-3 hover:border-white/15">
              <Folder className="h-8 w-8 shrink-0 text-tally" />
              <span className="min-w-0 flex-1 truncate text-sm font-semibold">{f.name}</span>
              <FolderMenu f={f} />
            </div>
          ))}
          {files.map(f => {
            const Icon = TYPE_ICON[f.type];
            return (
              <div key={f.id} role="button" tabIndex={0} onKeyDown={e => e.key === "Enter" && setPreview(f)} onClick={() => setPreview(f)} className="surface group flex cursor-pointer flex-col overflow-hidden hover:border-white/15">
                <div className="grid aspect-video place-items-center overflow-hidden bg-black/40">
                  {f.type === "image" ? <img src={f.url} alt={f.name} className="h-full w-full object-cover" loading="lazy" /> : f.type === "video" ? <video src={f.url} muted preload="metadata" className="h-full w-full object-cover" /> : <Icon className="h-8 w-8 text-muted-foreground" />}
                </div>
                <div className="flex items-start gap-1 p-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px] font-semibold">{f.name}</div>
                    <div className="text-[11px] text-muted-foreground">{formatBytes(f.size)}{brandId === null ? ` · ${f.brandName}` : ""}</div>
                    <ReelLink f={f} />
                  </div>
                  <FileMenu f={f} />
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="surface divide-y divide-white/[0.06]">
          {folders.map(f => (
            <div key={`f${f.id}`} data-folder-card role="button" tabIndex={0} onClick={() => { setFolderId(f.id); setQ(""); }} className="flex cursor-pointer items-center gap-3 px-3 py-2.5 hover:bg-white/[0.03]">
              <Folder className="h-4 w-4 text-tally" />
              <span className="flex-1 truncate text-sm font-semibold">{f.name}</span>
              <FolderMenu f={f} />
            </div>
          ))}
          {files.map(f => {
            const Icon = TYPE_ICON[f.type];
            return (
              <div key={f.id} role="button" tabIndex={0} onClick={() => setPreview(f)} className="flex cursor-pointer items-center gap-3 px-3 py-2.5 hover:bg-white/[0.03]">
                <Icon className="h-4 w-4 text-muted-foreground" />
                <span className="min-w-0 flex-1 truncate text-sm">{f.name}</span>
                <span className="hidden w-48 sm:block"><ReelLink f={f} /></span>
                <span className="hidden w-20 text-xs capitalize text-muted-foreground md:block">{f.type}</span>
                <span className="w-20 text-right text-xs tabular-nums text-muted-foreground">{formatBytes(f.size)}</span>
                <FileMenu f={f} />
              </div>
            );
          })}
        </div>
      )}

      {dragOver && (
        <div className="pointer-events-none fixed inset-0 z-50 grid place-items-center bg-black/60 backdrop-blur-sm">
          <div className="rounded-2xl border-2 border-dashed border-tally px-10 py-8 text-center">
            <Upload className="mx-auto h-8 w-8 text-tally" />
            <p className="mt-2 font-semibold">Drop to upload into this folder</p>
          </div>
        </div>
      )}

      <FilePreview file={preview} onClose={() => setPreview(null)} />
      <NameDialog
        open={!!nameDialog}
        onOpenChange={o => !o && setNameDialog(null)}
        title={nameDialog?.mode === "new" ? "New folder" : "Rename"}
        label={nameDialog?.mode === "new" ? "Folders can be nested to any depth." : "Enter a new name."}
        initial={nameDialog?.initial ?? ""}
        loading={createFolder.isPending || renameFolder.isPending || renameFile.isPending}
        onSubmit={v => {
          if (!nameDialog) return;
          if (nameDialog.mode === "new") createFolder.mutate({ brandId: brandId!, parentId: currentFolder, name: v });
          else if (nameDialog.mode === "renameFolder") renameFolder.mutate({ id: nameDialog.id!, name: v });
          else renameFile.mutate({ id: nameDialog.id!, name: v });
        }}
      />
      {moveDialog && (
        <FolderPicker
          open
          onOpenChange={o => !o && setMoveDialog(null)}
          brandId={(moveDialog.kind === "file" ? files.find(f => f.id === moveDialog.id)?.brandId : folders.find(f => f.id === moveDialog.id)?.brandId) ?? brandId ?? 0}
          excludeId={moveDialog.kind === "folder" ? moveDialog.id : undefined}
          title={`Move “${moveDialog.name}”`}
          loading={moveFolder.isPending || moveFile.isPending}
          onPick={target => (moveDialog.kind === "folder" ? moveFolder.mutate({ id: moveDialog.id, parentId: target }) : moveFile.mutate({ id: moveDialog.id, folderId: target }))}
        />
      )}
      <ConfirmDialog
        open={!!delDialog}
        onOpenChange={o => !o && setDelDialog(null)}
        destructive
        title={`Delete “${delDialog?.name}”?`}
        description={delDialog?.kind === "folder" ? "The folder, its subfolders and all files inside are removed from the Library." : "The file is removed from the Library."}
        confirmLabel="Delete"
        loading={deleteFolder.isPending || deleteFile.isPending}
        onConfirm={() => { if (!delDialog) return; if (delDialog.kind === "folder") deleteFolder.mutate({ id: delDialog.id }); else deleteFile.mutate({ id: delDialog.id }); }}
      />
    </div>
  );
}
