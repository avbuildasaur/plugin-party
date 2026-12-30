import { supabase } from "@/lib/supabase";
import { magicMatches } from "@/lib/media-bytes";

export { magicMatches } from "@/lib/media-bytes";

export const SOUND_EXTENSIONS = ["wav", "mp3", "ogg", "oga", "flac", "m4a", "aac", "aiff", "aif", "opus", "webm"] as const;
export const CLIP_EXTENSIONS = ["mp4", "webm", "mov"] as const;
export const SOUND_MAX_BYTES = 44040192;
export const CLIP_MAX_BYTES = 12582912;
export const ZIP_MAX_BYTES = 52428800;

export type MediaKind = "sound" | "clip" | "song" | "job-hear";

const SOUND_EXT = new Set<string>(SOUND_EXTENSIONS);
const CLIP_EXT = new Set<string>(CLIP_EXTENSIONS);

const MIME: Record<string, string> = {
  wav: "audio/wav",
  mp3: "audio/mpeg",
  ogg: "audio/ogg",
  oga: "audio/ogg",
  flac: "audio/flac",
  m4a: "audio/mp4",
  aac: "audio/aac",
  aiff: "audio/aiff",
  aif: "audio/aiff",
  opus: "audio/opus",
  webm: "video/webm",
  mp4: "video/mp4",
  mov: "video/quicktime",
  zip: "application/zip",
};

export function fileExtension(name: string): string {
  return name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") ?? "";
}

export function displayTitle(name: string): string {
  const base = name.replace(/\.[^.]+$/, "").replace(/[_]+/g, " ").trim();
  return (base || "Sound").slice(0, 80);
}

async function headBytes(file: File): Promise<Uint8Array> {
  const blob = file.slice(0, 16);
  return new Uint8Array(await blob.arrayBuffer());
}

export async function checkUpload(file: File, kind: "sound" | "clip" | "zip"): Promise<{ ext: string; contentType: string } | { error: string }> {
  const ext = fileExtension(file.name);
  const allowed = kind === "zip" ? ext === "zip" : kind === "clip" ? CLIP_EXT.has(ext) : SOUND_EXT.has(ext);
  const cap = kind === "zip" ? ZIP_MAX_BYTES : kind === "clip" ? CLIP_MAX_BYTES : SOUND_MAX_BYTES;
  if (!allowed) return { error: kind === "zip" ? "Upload a .zip file." : "That file type is not allowed." };
  if (file.size <= 0 || file.size > cap) {
    const mb = Math.round(cap / (1024 * 1024));
    return { error: `That file is over ${mb} MB.` };
  }
  const bytes = await headBytes(file);
  if (!magicMatches(ext, bytes)) return { error: "That file does not match its extension." };
  return { ext, contentType: MIME[ext] || (kind === "zip" ? "application/zip" : "application/octet-stream") };
}

export function objectPath(userId: string, ext: string): string {
  return `${userId}/${crypto.randomUUID()}.${ext}`;
}

const signedCache = new Map<string, { url: string; expiresAt: number }>();

async function readFunctionError(error: unknown, payload: { error?: string } | null): Promise<string> {
  if (payload?.error) return payload.error;
  const context = (error as { context?: Response } | null)?.context;
  const reader = typeof context?.clone === "function" ? context.clone() : context;
  if (reader && typeof reader.json === "function") {
    try {
      const body = (await reader.json()) as { error?: unknown };
      if (typeof body?.error === "string" && body.error) return body.error;
    } catch {
      // Non-JSON failure from the signer.
    }
  }
  return "Couldn't open that file.";
}

export async function signedMediaUrl(
  kind: MediaKind,
  id: string,
  force = false,
): Promise<{ url: string; expiresAt: number } | { error: string }> {
  const key = `${kind}:${id}`;
  const cached = signedCache.get(key);
  if (!force && cached && cached.expiresAt - Date.now() > 30_000) return cached;
  const { data, error } = await supabase.functions.invoke("media-url", { body: { kind, id } });
  const payload = data as { url?: string; error?: string; expiresIn?: number } | null;
  if (error || !payload?.url) return { error: await readFunctionError(error, payload) };
  const seconds = typeof payload.expiresIn === "number" ? Math.min(Math.max(payload.expiresIn, 30), 900) : 300;
  const next = { url: payload.url, expiresAt: Date.now() + seconds * 1000 };
  signedCache.set(key, next);
  return next;
}

export async function registerMedia(kind: "song" | "job-hear", mediaId: string, objectPathValue: string): Promise<string | null> {
  const { error } = await supabase.rpc("register_media", {
    kind,
    media_id: mediaId,
    object_path: objectPathValue,
  });
  return error?.message ?? null;
}
