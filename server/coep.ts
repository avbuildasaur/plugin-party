/**
 * Which Cross-Origin-Embedder-Policy this browser will actually honor.
 * `credentialless` isolates Chrome, Edge, Opera, Samsung Internet, Vivaldi,
 * desktop Firefox, and Brave on Android or desktop (those are Chromium).
 * `require-corp` is required everywhere the engine is WebKit, and in Firefox
 * on Android, because those ignore `credentialless` and stay non-isolated.
 * Brave on an iPhone is WebKit, the same engine as Safari.
 */
export function embedderPolicy(userAgent: string | null | undefined): "require-corp" | "credentialless" {
  const ua = userAgent ?? "";
  if (/iPhone|iPad|iPod/.test(ua)) return "require-corp";
  if (/Android/.test(ua)) return /Firefox\//.test(ua) ? "require-corp" : "credentialless";
  if (/Safari\//.test(ua) && !/Chrom(e|ium)|Edg\/|OPR\//.test(ua)) return "require-corp";
  return "credentialless";
}

