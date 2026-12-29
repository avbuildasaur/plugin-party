const KEY = "plugin-party-return";
const MAX_AGE_MS = 30 * 60 * 1000;

function safeReturn(path: string): boolean {
  return path.startsWith("/") && !path.startsWith("//") && !path.startsWith("/sign-in") && !path.startsWith("/start");
}

/** Remember the page someone was on before they opened sign-in. */
export function rememberReturn(path?: string) {
  if (typeof window === "undefined") return;
  const next = path ?? `${window.location.pathname}${window.location.search}${window.location.hash}`;
  if (!safeReturn(next)) return;
  sessionStorage.setItem(KEY, JSON.stringify({ path: next, at: Date.now() }));
}

/** Read and clear the saved page. Empty when there isn't a fresh, safe one. */
export function takeReturn(): string | null {
  if (typeof window === "undefined") return null;
  const raw = sessionStorage.getItem(KEY);
  sessionStorage.removeItem(KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { path?: string; at?: number };
    if (!parsed.path || !safeReturn(parsed.path)) return null;
    if (!parsed.at || Date.now() - parsed.at > MAX_AGE_MS) return null;
    return parsed.path;
  } catch {
    return safeReturn(raw) ? raw : null;
  }
}
