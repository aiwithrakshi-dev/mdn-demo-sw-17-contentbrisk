import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { errMsg } from "@/lib/session";
import { uploadAsset, uploadToLibrary } from "@/lib/upload";
import { cn } from "@/lib/utils";
import { PLATFORMS, brandCompletion } from "@shared/stages";
import { ImagePlus, Loader2, X } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";

export type BrandDraft = {
  name: string;
  logoUrl: string | null;
  colors: { primary: string; secondary: string; accent: string };
  fonts: { heading: string; body: string };
  language: "Kannada" | "English" | "Hindi" | null;
  platforms: string[];
  audience: string;
  tone: string;
  description: string;
};

export const emptyBrand = (): BrandDraft => ({
  name: "",
  logoUrl: null,
  colors: { primary: "#FF5B2E", secondary: "#111318", accent: "#FFD166" },
  fonts: { heading: "", body: "" },
  language: null,
  platforms: [],
  audience: "",
  tone: "",
  description: "",
});

export const FONT_OPTIONS = ["Plus Jakarta Sans", "Inter", "Poppins", "Montserrat", "Space Grotesk", "Noto Sans Kannada", "Noto Sans Devanagari", "DM Sans", "Playfair Display", "Roboto"];

export function brandToDraft(b: {
  name: string;
  logoUrl: string | null;
  colors: BrandDraft["colors"] | null;
  fonts: BrandDraft["fonts"] | null;
  language: BrandDraft["language"];
  platforms: string[] | null;
  audience: string | null;
  tone: string | null;
  description: string | null;
}): BrandDraft {
  const e = emptyBrand();
  return {
    name: b.name,
    logoUrl: b.logoUrl,
    colors: b.colors ?? e.colors,
    fonts: b.fonts ?? e.fonts,
    language: b.language,
    platforms: b.platforms ?? [],
    audience: b.audience ?? "",
    tone: b.tone ?? "",
    description: b.description ?? "",
  };
}

export function draftToInput(d: BrandDraft) {
  return {
    ...d,
    fonts: d.fonts.heading || d.fonts.body ? d.fonts : null,
  };
}

function L({ children, htmlFor }: { children: React.ReactNode; htmlFor?: string }) {
  return <Label htmlFor={htmlFor} className="text-[12.5px] font-semibold text-zinc-300">{children}</Label>;
}

export function BrandFields({ value, onChange, brandId, nameError }: { value: BrandDraft; onChange: (v: BrandDraft) => void; brandId?: number; nameError?: string | null }) {
  const [uploading, setUploading] = React.useState<number | null>(null);
  const fileRef = React.useRef<HTMLInputElement>(null);
  const set = <K extends keyof BrandDraft>(k: K, v: BrandDraft[K]) => onChange({ ...value, [k]: v });
  const completion = brandCompletion({ ...value, fonts: value.fonts });

  const onLogo = async (file?: File) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) return toast.error("Please choose an image for the logo.");
    setUploading(0);
    try {
      const url = brandId ? (await uploadToLibrary(file, { brandId, purpose: "brand" }, setUploading)).url : await uploadAsset(file, setUploading);
      set("logoUrl", url);
      toast.success("Logo uploaded");
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setUploading(null);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold">Profile completion</span>
          <span className={cn("font-bold tabular-nums", completion.percent === 100 ? "text-emerald-400" : "text-tally")}>{completion.percent}%</span>
        </div>
        <Progress value={completion.percent} className="mt-2 h-1.5" />
        {completion.missing.length > 0 && <p className="mt-2 text-[11.5px] text-muted-foreground">Missing: {completion.missing.join(", ")}</p>}
      </div>

      <div className="flex items-start gap-4">
        <div className="relative">
          {value.logoUrl ? (
            <img src={value.logoUrl} alt="Brand logo" className="h-20 w-20 rounded-2xl border border-white/10 object-cover" />
          ) : (
            <div className="grid h-20 w-20 place-items-center rounded-2xl border border-dashed border-white/15 text-muted-foreground"><ImagePlus className="h-6 w-6" /></div>
          )}
          {uploading !== null && <div className="absolute inset-0 grid place-items-center rounded-2xl bg-black/60 text-xs"><Loader2 className="h-4 w-4 animate-spin" /></div>}
        </div>
        <div className="flex-1 space-y-2">
          <L>Logo</L>
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={e => void onLogo(e.target.files?.[0])} />
          <div className="flex gap-2">
            <Button type="button" variant="secondary" size="sm" disabled={uploading !== null} onClick={() => fileRef.current?.click()}>
              {uploading !== null ? `Uploading ${uploading}%` : value.logoUrl ? "Replace logo" : "Upload logo"}
            </Button>
            {value.logoUrl && <Button type="button" variant="ghost" size="sm" onClick={() => set("logoUrl", null)}><X className="h-3.5 w-3.5" /> Remove</Button>}
          </div>
          <p className="text-[11px] text-muted-foreground">PNG, JPG, WebP or SVG. Compressed automatically.</p>
        </div>
      </div>

      <div className="space-y-1.5">
        <L htmlFor="brand-name">Brand name</L>
        <Input id="brand-name" value={value.name} onChange={e => set("name", e.target.value)} placeholder="AI with Rakshith – Kannada" className={cn(nameError && "border-red-500/60")} />
        {nameError && <p className="text-xs text-red-400">{nameError}</p>}
      </div>

      <div className="space-y-1.5">
        <L>Colors</L>
        <div className="grid grid-cols-3 gap-2">
          {(["primary", "secondary", "accent"] as const).map(k => (
            <label key={k} className="flex items-center gap-2 rounded-lg border border-white/10 px-2 py-1.5">
              <input type="color" value={value.colors[k]} onChange={e => set("colors", { ...value.colors, [k]: e.target.value })} className="h-7 w-7 cursor-pointer rounded-md bg-transparent" aria-label={`${k} color`} />
              <span className="min-w-0">
                <span className="block text-[11px] capitalize text-muted-foreground">{k}</span>
                <span className="block font-mono text-[11px] uppercase">{value.colors[k]}</span>
              </span>
            </label>
          ))}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {(["heading", "body"] as const).map(k => (
          <div key={k} className="space-y-1.5">
            <L>{k === "heading" ? "Heading font" : "Body font"}</L>
            <Select value={value.fonts[k] || undefined} onValueChange={v => set("fonts", { ...value.fonts, [k]: v })}>
              <SelectTrigger className="w-full"><SelectValue placeholder="Choose a font" /></SelectTrigger>
              <SelectContent>{FONT_OPTIONS.map(f => <SelectItem key={f} value={f}>{f}</SelectItem>)}</SelectContent>
            </Select>
          </div>
        ))}
      </div>

      <div className="space-y-1.5">
        <L>Language</L>
        <div className="flex gap-2">
          {(["Kannada", "English", "Hindi"] as const).map(l => (
            <button key={l} type="button" onClick={() => set("language", l)} className={cn("flex-1 rounded-lg border px-3 py-2 text-sm font-semibold transition-colors", value.language === l ? "border-tally/50 bg-tally/15 text-[#ffb39d]" : "border-white/10 text-muted-foreground hover:text-foreground")}>
              {l}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-1.5">
        <L>Platforms</L>
        <div className="flex flex-wrap gap-2">
          {PLATFORMS.map(p => {
            const on = value.platforms.includes(p);
            return (
              <button key={p} type="button" onClick={() => set("platforms", on ? value.platforms.filter(x => x !== p) : [...value.platforms, p])} className={cn("rounded-lg border px-3 py-1.5 text-sm font-semibold transition-colors", on ? "border-tally/50 bg-tally/15 text-[#ffb39d]" : "border-white/10 text-muted-foreground hover:text-foreground")}>
                {p}
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-1.5">
        <L htmlFor="brand-audience">Audience</L>
        <Textarea id="brand-audience" rows={2} value={value.audience} onChange={e => set("audience", e.target.value)} placeholder="Who watches? Age, region, interests…" />
      </div>
      <div className="space-y-1.5">
        <L htmlFor="brand-tone">Tone</L>
        <Input id="brand-tone" value={value.tone} onChange={e => set("tone", e.target.value)} placeholder="Friendly, energetic, practical" />
      </div>
      <div className="space-y-1.5">
        <L htmlFor="brand-desc">Description</L>
        <Textarea id="brand-desc" rows={3} value={value.description} onChange={e => set("description", e.target.value)} placeholder="What the channel is about, in a sentence or two." />
      </div>
    </div>
  );
}
