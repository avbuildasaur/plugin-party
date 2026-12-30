import { proxyAvatarRequest } from "../../src/lib/avatar-proxy.ts";

interface AvatarEvent {
  url: URL;
  req: { method?: string };
}

export default async function avatarProxy(event: AvatarEvent, next: () => unknown | Promise<unknown>): Promise<unknown> {
  if (!event.url.pathname.endsWith("/api/avatar")) return next();
  if ((event.req.method ?? "GET").toUpperCase() !== "GET") return new Response("Method not allowed", { status: 405 });
  return proxyAvatarRequest(event.url.searchParams.get("src"));
}
