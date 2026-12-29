/**
 * The Wavelength mainnet preset reads chain data from Lightning Labs' Esplora.
 * That host answers, but its CORS header only allows terminal.lightning.engineering,
 * so a browser wallet dies with "Failed to fetch" while starting. This proxy is
 * same-origin. The wallet talks to us. We talk to their explorer.
 */
export const ESPLORA_UPSTREAM = "https://mempool.staging.lightningcluster.com/api";

const ROOTS = new Set([
  "block",
  "block-height",
  "blocks",
  "tx",
  "address",
  "scripthash",
  "mempool",
  "fee-estimates",
]);

export function esploraSuffix(pathname: string, search = ""): string | null {
  const at = pathname.indexOf("/api/esplora");
  if (at < 0) return null;
  const rest = pathname.slice(at + "/api/esplora".length);
  if (rest !== "" && !rest.startsWith("/")) return null;
  return `${rest || "/"}${search}`;
}

/** Absolute upstream URL, or null when the path is not an Esplora read we forward. */
export function esploraUpstreamUrl(suffix: string): string | null {
  if (!suffix.startsWith("/")) return null;
  let url: URL;
  try {
    url = new URL(suffix, "https://esplora.invalid");
  } catch {
    return null;
  }
  if (url.origin !== "https://esplora.invalid") return null;
  const path = url.pathname;
  if (path.length > 300 || path.includes("..") || path.includes("//") || path.includes("\\")) return null;
  if (!/^\/[a-zA-Z0-9/_-]+$/.test(path)) return null;
  const root = path.split("/")[1] ?? "";
  if (!ROOTS.has(root)) return null;
  if (url.search && !/^\?[a-zA-Z0-9_=&%.-]+$/.test(url.search)) return null;
  return `${ESPLORA_UPSTREAM}${path}${url.search}`;
}

export async function proxyEsploraRequest(input: {
  method: string;
  suffix: string;
  body?: Uint8Array | null;
  contentType?: string | null;
}): Promise<Response> {
  const method = input.method.toUpperCase();
  if (method !== "GET" && method !== "HEAD" && method !== "POST") {
    return new Response("Method not allowed", { status: 405 });
  }
  const target = esploraUpstreamUrl(input.suffix);
  if (!target) return new Response("Not found", { status: 404 });
  const pathOnly = target.slice(ESPLORA_UPSTREAM.length).split("?")[0] ?? "";
  if (method === "POST" && pathOnly !== "/tx") return new Response("Method not allowed", { status: 405 });
  if (method === "POST" && (input.body?.byteLength ?? 0) > 100_000) {
    return new Response("Too large", { status: 413 });
  }
  const headers = new Headers();
  if (input.contentType) headers.set("content-type", input.contentType);
  headers.set("accept", "application/json, text/plain, */*");
  const payload =
    method === "POST" && input.body
      ? (() => {
          const copy = new Uint8Array(input.body.byteLength);
          copy.set(input.body);
          return copy.buffer;
        })()
      : undefined;
  let upstream: Response;
  try {
    upstream = await fetch(target, {
      method,
      headers,
      body: payload,
      redirect: "follow",
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    return new Response("The bitcoin network did not answer.", { status: 502 });
  }
  const out = new Headers();
  const type = upstream.headers.get("content-type");
  if (type) out.set("content-type", type);
  out.set("cache-control", upstream.headers.get("cache-control") ?? "no-store");
  return new Response(method === "HEAD" ? null : upstream.body, {
    status: upstream.status,
    headers: out,
  });
}
