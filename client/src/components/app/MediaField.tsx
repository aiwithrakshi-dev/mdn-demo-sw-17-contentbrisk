import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { errMsg } from "@/lib/session";
import { uploadToLibrary } from "@/lib/upload";
import type { MediaRef } from "@shared/stages";
import { ExternalLink, Link2, Loader2, Music2, Upload, Video, X } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";

export function MediaPlayer({ media, kind }: { media: MediaRef; kind: "audio" | "video" | "any" }) {
  const isAudio = kind === "audio" || /audio|\.mp3|\.wav|\.m4a|\.ogg/i.test(media.mimeType ?? media.url);
  const isVideo = !isAudio && (kind === "video" || /video|\.mp4|\.webm|\.mov/i.test(media.mimeType ?? media.url));
  const external = /^https?:\/\//.test(media.url) && !/\.(mp4|webm|mov|mp3|wav|m4a|ogg)(\?|$)/i.test(media.url);
  if (external) {
    return (
      <a href={media.url} target="_blank" rel="noreferrer" className="flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2.5 text-sm text-sky-300 hover:underline">
        <ExternalLink className="h-4 w-4 shrink-0" />
        <span className="truncate">{media.name || media.url}</span>
      </a>
    );
  }
  if (isAudio) return <audio controls src={media.url} className="w-full" preload="metadata" />;
  if (isVideo) return <video controls src={media.url} className="max-h-[420px] w-full rounded-lg border border-white/10 bg-black" preload="metadata" playsInline />;
  return (
    <a href={media.url} target="_blank" rel="noreferrer" className="text-sm text-sky-300 hover:underline">
      {media.name || media.url}
    </a>
  );
}

export function MediaField({
  label,
  hint,
  kind,
  value,
  onChange,
  disabled,
  upload,
}: {
  label: string;
  hint?: string;
  kind: "audio" | "video";
  value: MediaRef | null | undefined;
  onChange: (m: MediaRef | null) => void;
  disabled?: boolean;
  upload: { brandId: number; reelId: number; stage: number };
}) {
  const [progress, setProgress] = React.useState<number | null>(null);
  const [linkMode, setLinkMode] = React.useState(false);
  const [link, setLink] = React.useState("");
  const inputRef = React.useRef<HTMLInputElement>(null);
  const Icon = kind === "audio" ? Music2 : Video;

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    const okType = kind === "audio" ? file.type.startsWith("audio/") : file.type.startsWith("video/");
    if (!okType) {
      toast.error(`Please choose ${kind === "audio" ? "an audio" : "a video"} file.`);
      return;
    }
    setProgress(0);
    try {
      const f = await uploadToLibrary(file, upload, setProgress);
      onChange({ url: f.url, name: f.name, fileId: f.id, mimeType: f.mimeType });
      toast.success(`${file.name} uploaded and saved to the Library`);
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setProgress(null);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  return (
    <div className="space-y-2 rounded-xl border border-white/[0.07] bg-white/[0.015] p-3.5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Icon className="h-4 w-4 text-tally" /> {label}
          </div>
          {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
        </div>
        {value && !disabled && (
          <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => onChange(null)}>
            <X className="h-3.5 w-3.5" /> Remove
          </Button>
        )}
      </div>
      {value ? (
        <MediaPlayer media={value} kind={kind} />
      ) : (
        <div className="rounded-lg border border-dashed border-white/10 px-3 py-4 text-center text-xs text-muted-foreground">Nothing attached yet</div>
      )}
      {progress !== null && (
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Uploading… {progress}%
          <Progress value={progress} className="h-1.5 flex-1" />
        </div>
      )}
      {!disabled && progress === null && (
        <div className="flex flex-wrap items-center gap-2">
          <input ref={inputRef} type="file" accept={kind === "audio" ? "audio/*" : "video/*"} className="hidden" onChange={e => void onFile(e.target.files?.[0])} />
          <Button type="button" size="sm" variant="secondary" onClick={() => inputRef.current?.click()}>
            <Upload className="h-3.5 w-3.5" /> {value ? "Replace" : "Upload"} {kind}
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setLinkMode(v => !v)}>
            <Link2 className="h-3.5 w-3.5" /> Paste link
          </Button>
        </div>
      )}
      {linkMode && !disabled && (
        <div className="flex gap-2">
          <Input value={link} onChange={e => setLink(e.target.value)} placeholder="https://…" className="h-8 text-sm" />
          <Button
            size="sm"
            onClick={() => {
              if (!/^https?:\/\/\S+$/.test(link.trim())) {
                toast.error("Enter a valid http(s) link");
                return;
              }
              onChange({ url: link.trim(), name: link.trim() });
              setLink("");
              setLinkMode(false);
            }}
          >
            Attach
          </Button>
        </div>
      )}
    </div>
  );
}
