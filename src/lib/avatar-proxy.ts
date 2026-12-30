const AVATAR_HOSTS = new Set(["cdn.discordapp.com", "media.discordapp.net"]);

/** Same-origin path for a Discord avatar, or null when the URL is not one we will fetch. */
export function proxiedAvatarPath(src: string): string | null {
  let url: URL;
  try {
    url = new URL(src);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password || !AVATAR_HOSTS.has(url.hostname)) return null;
  return `/api/avatar?src=${encodeURIComponent(url.href)}`;
}

export function avatarUpstream(src: string | null): URL | null {
  if (!src) return null;
  let url: URL;
  try {
    url = new URL(src);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password || !AVATAR_HOSTS.has(url.hostname)) return null;
  return url;
}

export async function proxyAvatarRequest(src: string | null): Promise<Response> {
  const url = avatarUpstream(src);
  if (!url) return new Response("Not found", { status: 404 });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const upstream = await fetch(url, {
      redirect: "manual",
      signal: controller.signal,
      headers: { accept: "image/avif,image/webp,image/png,image/jpeg,image/*" },
    });
    if (upstream.status >= 300 && upstream.status < 400) return new Response("Not found", { status: 404 });
    if (!upstream.ok) return new Response("Not found", { status: 404 });
    const type = (upstream.headers.get("content-type") ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
    if (!type.startsWith("image/")) return new Response("Not found", { status: 404 });
    const bytes = new Uint8Array(await upstream.arrayBuffer());
    if (bytes.byteLength === 0 || bytes.byteLength > 1_500_000) return new Response("Not found", { status: 404 });
    return new Response(bytes, {
      status: 200,
      headers: {
        "content-type": type,
        "cache-control": "public, max-age=86400",
        "cross-origin-resource-policy": "same-origin",
        "x-content-type-options": "nosniff",
      },
    });
  } catch {
    return new Response("Not found", { status: 502 });
  } finally {
    clearTimeout(timer);
  }
}
