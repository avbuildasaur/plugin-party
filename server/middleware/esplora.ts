import { esploraSuffix, proxyEsploraRequest } from "../esplora-proxy.ts";

interface EsploraEvent {
  url: URL;
  req: Request;
}

export default async function esploraProxy(
  event: EsploraEvent,
  next: () => unknown | Promise<unknown>,
): Promise<unknown> {
  const suffix = esploraSuffix(event.url.pathname, event.url.search);
  if (suffix === null) return next();
  const method = event.req.method ?? "GET";
  const body = method.toUpperCase() === "POST" ? new Uint8Array(await event.req.arrayBuffer()) : null;
  return proxyEsploraRequest({
    method,
    suffix,
    body,
    contentType: event.req.headers.get("content-type"),
  });
}
