/**
 * Shared LIVE-PREVIEW OAuth client metadata (server-only — NEVER import from the client).
 *
 * The sandbox serves each live preview on a dynamic `https://*.grok-sandbox.com`
 * URL, which can't be pre-registered per app. The broker instead exposes ONE
 * shared "preview" client that accepts any
 * `https://*.grok-sandbox.com/api/auth/oauth2/callback/*`
 * (broker: `app-builder-deployer/auth/src/preview-oauth.ts`).
 *
 * The preview client **secret must never be baked into source**. When federated
 * sign-in is needed, the platform / deployer injects `GROK_AUTH_CLIENT_ID` and
 * `GROK_AUTH_CLIENT_SECRET` (see `server.ts`). Without those env vars the
 * preview-broker OAuth path stays disabled — no secret fallback in shipped code.
 * When deployed, the deployer injects a per-app `GROK_AUTH_*` that overrides
 * the preview client id default below.
 *
 * `PREVIEW_CLIENT_ID` is the public client id the broker expects for sandbox
 * callbacks (`GROK_PREVIEW_CLIENT_ID` on the broker). Rotate the secret only via
 * env (broker + this app), never by committing a new literal.
 */
export const PREVIEW_CLIENT_ID = "grok_preview";

/** The shared auth broker issuer (OIDC discovery lives under it). */
export const GROK_ISSUER_DEFAULT = "https://auth.grok.me";

/**
 * Host patterns whose callbacks the preview client accepts. Better Auth derives
 * the live preview's real origin from the request host and validates it against
 * this list (wildcard-matched), so the OAuth `redirect_uri` becomes the concrete
 * `https://<preview-host>/api/auth/oauth2/callback/...` the broker allows.
 */
export const PREVIEW_ALLOWED_HOSTS = ["*.grok-sandbox.com"] as const;
