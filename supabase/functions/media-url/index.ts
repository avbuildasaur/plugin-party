import { createClient } from "jsr:@supabase/supabase-js@2";

const TTL_SECONDS = 300;
const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, x-client-info, apikey, content-type",
  "access-control-allow-methods": "POST, OPTIONS",
};

const KINDS = new Set(["sound", "clip", "song", "job-hear"]);

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "content-type": "application/json" },
  });
}

function safePath(path: string): boolean {
  return /^[^/]+\/[^/]+\.[a-z0-9]+$/i.test(path) && !path.includes("..") && !path.includes("\\");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return json({ error: "Use POST." }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey) return json({ error: "Playback is not ready." }, 503);

  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
  const body = (await req.json().catch(() => null)) as { kind?: string; id?: string } | null;
  const kind = body?.kind ?? "";
  const id = (body?.id ?? "").trim();
  if (!KINDS.has(kind) || !id || id.length > 80) return json({ error: "That file isn't available." }, 400);

  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  let userId = "";
  if (token.split(".").length === 3) {
    const { data } = await admin.auth.getUser(token);
    userId = data.user?.id ?? "";
  }
  const forwarded = req.headers.get("x-forwarded-for") ?? "";
  const hops = forwarded.split(",").map((part) => part.trim()).filter(Boolean);
  const ip = hops[hops.length - 1] || "unknown";
  const actor = userId ? `user:${userId}` : `ip:${ip.slice(0, 80)}`;
  const limit = userId ? 600 : 120;
  const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const counted = await admin
    .from("media_mints")
    .select("id", { count: "exact", head: true })
    .eq("actor", actor)
    .gte("created_at", since);
  if (counted.error) return json({ error: "Playback is not ready." }, 503);
  if ((counted.count ?? 0) >= limit) {
    return json({ error: "Too many plays. Try again in a little while." }, 429);
  }
  await admin.from("media_mints").insert({ actor });

  const located = await locate(admin, kind, id);
  if (!located || !safePath(located.path)) return json({ error: "That file isn't available." }, 404);

  const signed = await admin.storage.from(located.bucket).createSignedUrl(located.path, TTL_SECONDS);
  if (signed.error || !signed.data?.signedUrl) return json({ error: "Couldn't open that file." }, 404);

  await admin.from("media_mints").delete().lt("created_at", new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString());
  return json({ url: signed.data.signedUrl, expiresIn: TTL_SECONDS });
});

async function locate(
  admin: ReturnType<typeof createClient>,
  kind: string,
  id: string,
): Promise<{ bucket: string; path: string } | null> {
  if (kind === "sound" || kind === "clip") {
    const table = kind === "sound" ? "sounds" : "clips";
    const { data } = await admin.from(table).select("storage_path").eq("id", id).maybeSingle();
    const path = data?.storage_path;
    if (typeof path !== "string") return null;
    return { bucket: kind === "sound" ? "sounds" : "clips", path };
  }
  const { data } = await admin.from("media_objects").select("bucket, path, owner_id").eq("kind", kind).eq("media_id", id).maybeSingle();
  if (typeof data?.path === "string" && typeof data.bucket === "string") {
    if (!data.owner_id || folderOf(data.path) !== String(data.owner_id).toLowerCase()) return null;
    return { bucket: data.bucket, path: data.path };
  }
  if (kind === "song") {
    const { data: note } = await admin.from("notes").select("body, user_id").eq("id", id).eq("plugin_id", "song-of-the-day").maybeSingle();
    const path = readPath(note?.body);
    if (path && note?.user_id && folderOf(path) === String(note.user_id).toLowerCase()) return { bucket: "sounds", path };
    return null;
  }
  const { data: job } = await admin.from("jobs").select("hear, poster_id").eq("id", id).maybeSingle();
  const hear = job?.hear as { path?: string } | null;
  if (typeof hear?.path === "string" && job?.poster_id && folderOf(hear.path) === String(job.poster_id).toLowerCase()) {
    return { bucket: "sounds", path: hear.path };
  }
  return null;
}

function folderOf(path: string): string {
  return (path.split("/")[0] ?? "").toLowerCase();
}

function readPath(body: unknown): string | null {
  if (typeof body !== "string" || !body.startsWith("{")) return null;
  try {
    const parsed = JSON.parse(body) as { path?: unknown };
    return typeof parsed.path === "string" ? parsed.path : null;
  } catch {
    return null;
  }
}
