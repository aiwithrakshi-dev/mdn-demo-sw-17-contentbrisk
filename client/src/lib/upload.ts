import { MAX_FILE_BYTES, classifyFile } from "@shared/stages";
import { authHeaders } from "./token";

export type UploadedFile = {
  id: number;
  brandId: number;
  folderId: number | null;
  reelId: number | null;
  stage: number | null;
  name: string;
  mimeType: string;
  type: "image" | "video" | "audio" | "pdf" | "doc" | "text";
  size: number;
  url: string;
};

/** Downscale and re-encode images before upload (skips SVG/GIF). */
export async function compressImage(file: File, maxSide = 1920, quality = 0.82): Promise<File> {
  if (!file.type.startsWith("image/") || /svg|gif/.test(file.type)) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const w = Math.round(bitmap.width * scale);
    const h = Math.round(bitmap.height * scale);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, w, h);
    const keepPng = file.type === "image/png" && file.size < 300 * 1024;
    const type = keepPng ? "image/png" : "image/webp";
    const blob: Blob | null = await new Promise(res => canvas.toBlob(res, type, quality));
    if (!blob || blob.size >= file.size) return file;
    const base = file.name.replace(/\.[^.]+$/, "");
    return new File([blob], keepPng ? file.name : `${base}.webp`, { type });
  } catch {
    return file;
  }
}

export function validateFile(file: File): string | null {
  if (!classifyFile(file.name, file.type)) return `“${file.name}” isn't an allowed type (images, video, audio, PDF, documents, text only).`;
  if (file.size > MAX_FILE_BYTES) return `“${file.name}” is larger than 200 MB.`;
  if (file.size === 0) return `“${file.name}” is empty.`;
  return null;
}

type Params = Record<string, string | number | null | undefined>;

function send(file: File, params: Params, onProgress?: (pct: number) => void): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const qs = new URLSearchParams();
    Object.entries({ ...params, name: file.name }).forEach(([k, v]) => {
      if (v !== null && v !== undefined && v !== "") qs.set(k, String(v));
    });
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `/api/files/upload?${qs.toString()}`);
    xhr.withCredentials = true;
    Object.entries(authHeaders()).forEach(([k, v]) => xhr.setRequestHeader(k, v));
    xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");
    xhr.upload.onprogress = e => {
      if (e.lengthComputable) onProgress?.(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () => {
      let body: Record<string, unknown> = {};
      try {
        body = JSON.parse(xhr.responseText);
      } catch {
        /* not json */
      }
      if (xhr.status >= 200 && xhr.status < 300) resolve(body);
      else reject(new Error((body.error as string) ?? `Upload failed (${xhr.status})`));
    };
    xhr.onerror = () => reject(new Error("Network error during upload"));
    xhr.send(file);
  });
}

export async function uploadToLibrary(
  file: File,
  params: { brandId: number; folderId?: number | null; reelId?: number | null; stage?: number | null; purpose?: "library" | "brand" },
  onProgress?: (pct: number) => void,
): Promise<UploadedFile> {
  const err = validateFile(file);
  if (err) throw new Error(err);
  const prepared = await compressImage(file);
  const body = await send(prepared, params, onProgress);
  return body.file as UploadedFile;
}

/** Image upload to storage only (avatars, logos before a studio exists). */
export async function uploadAsset(file: File, onProgress?: (pct: number) => void): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("Please choose an image file.");
  const prepared = await compressImage(file, 512);
  const body = await send(prepared, { purpose: "asset" }, onProgress);
  return body.url as string;
}
