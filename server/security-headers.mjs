export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "script-src 'self' 'wasm-unsafe-eval' https://grok.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data: blob: https://hwghhvhmwwhjbbfsnqqz.supabase.co",
  "media-src 'self' blob: https://hwghhvhmwwhjbbfsnqqz.supabase.co",
  "connect-src 'self' https://hwghhvhmwwhjbbfsnqqz.supabase.co wss://hwghhvhmwwhjbbfsnqqz.supabase.co https://wavelength-rest.lightning.finance https://swapd-rest.lightning.finance https://mempool.staging.lightningcluster.com https://api.mainnet-beta.solana.com https://discoveryprovider.audius.co https://discord.com",
  "frame-src https://w.soundcloud.com https://bandcamp.com https://*.bandcamp.com https://audius.co",
  "worker-src 'self' blob:",
  "child-src 'self' blob:",
].join("; ");

export const SECURITY_HEADERS = {
  "Content-Security-Policy": CONTENT_SECURITY_POLICY,
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
};
