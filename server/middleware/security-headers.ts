import { SECURITY_HEADERS } from "../security-headers.mjs";

export default async function securityHeaders(_event: unknown, next: () => unknown | Promise<unknown>): Promise<unknown> {
  const result = await next();
  if (!(result instanceof Response)) return result;
  const headers = new Headers(result.headers);
  for (const [key, value] of Object.entries(SECURITY_HEADERS)) headers.set(key, value);
  return new Response(result.body, { status: result.status, statusText: result.statusText, headers });
}
