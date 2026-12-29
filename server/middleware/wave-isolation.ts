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
    path === "/receive-tips" ||
    path.startsWith("/receive-tips/") ||
    (event.url.searchParams.get("wallet") === "1" && /\/profile\/[^/]+/.test(path));
  const html = (event.req.headers.get("accept") ?? "").includes("text/html");
  if (!asset && !(html && walletPage)) return result;
  const headers = new Headers(result.headers);
  headers.set("Cross-Origin-Opener-Policy", "same-origin");
  headers.set("Cross-Origin-Embedder-Policy", "credentialless");
  if (asset) {
    headers.set("Cross-Origin-Resource-Policy", "same-origin");
    headers.set("Access-Control-Allow-Origin", "*");
  }
  return new Response(result.body, { status: result.status, statusText: result.statusText, headers });
}
