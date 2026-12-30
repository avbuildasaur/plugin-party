import { embedderPolicy } from "../coep";

interface WaveEvent {
  url: URL;
  req: { method: string; headers: Headers };
}

export default async function waveIsolation(
  event: WaveEvent,
  next: () => unknown | Promise<unknown>,
): Promise<unknown> {
  const result = await next();
  if (!(result instanceof Response)) return result;
  const path = event.url.pathname;
  const asset = path.includes("/wavewalletdk/");
  const walletPage =
    path === "/wallet" ||
    path.startsWith("/wallet/") ||
    path.endsWith("/wallet") ||
    path === "/receive-tips" ||
    path.startsWith("/receive-tips/") ||
    path.endsWith("/receive-tips") ||
    (event.url.searchParams.get("wallet") === "1" && /\/profile\/[^/]+/.test(path));
  if (!asset && !walletPage) return result;
  const headers = new Headers(result.headers);
  if (asset) {
    // COEP has to match the page or the database worker has no shared memory.
    // COOP is for the page only. Putting it on these scripts makes Brave on iOS
    // refuse the worker, which is the "nothing happened" create failure.
    headers.set("Cross-Origin-Embedder-Policy", embedderPolicy(event.req.headers.get("user-agent")));
    headers.set("Cross-Origin-Resource-Policy", "same-origin");
    headers.delete("Cross-Origin-Opener-Policy");
    headers.delete("Access-Control-Allow-Origin");
  } else {
    headers.set("Cross-Origin-Opener-Policy", "same-origin");
    headers.set("Cross-Origin-Embedder-Policy", embedderPolicy(event.req.headers.get("user-agent")));
  }
  return new Response(result.body, { status: result.status, statusText: result.statusText, headers });
}
