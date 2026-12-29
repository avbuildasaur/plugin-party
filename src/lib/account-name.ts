import type { User, UserIdentity } from "@supabase/supabase-js";

const NAME_KEYS = ["preferred_username", "username", "user_name", "global_name", "full_name", "name"];

function readName(source: unknown): string {
  const names = readNames(source);
  return names[0] ?? "";
}

function readNames(source: unknown): string[] {
  if (!source || typeof source !== "object") return [];
  const record = source as Record<string, unknown>;
  const names: string[] = [];
  for (const key of NAME_KEYS) {
    const value = record[key];
    if (typeof value !== "string") continue;
    const trimmed = value.trim();
    if (trimmed && trimmed !== "You" && trimmed !== "your account") names.push(trimmed);
  }
  const claims = record.custom_claims;
  if (claims && typeof claims === "object") names.push(...readNames(claims));
  return names;
}

function identityTime(identity: UserIdentity): number {
  const time = Date.parse(identity.last_sign_in_at || identity.updated_at || identity.created_at || "");
  return Number.isFinite(time) ? time : 0;
}

/** How this session was created, from the access token. Magic links are "otp". */
function tokenMethod(accessToken?: string | null): string {
  if (!accessToken) return "";
  const part = accessToken.split(".")[1];
  if (!part) return "";
  try {
    const json = JSON.parse(atob(part.replace(/-/g, "+").replace(/_/g, "/"))) as { amr?: { method?: string }[] };
    const last = json.amr?.[json.amr.length - 1];
    return typeof last?.method === "string" ? last.method : "";
  } catch {
    return "";
  }
}

/** The identity used for this session, not an older linked login. */
export function currentIdentity(account: User | null | undefined, accessToken?: string | null): UserIdentity | null {
  const list = account?.identities ?? [];
  if (!list.length) return null;
  const method = tokenMethod(accessToken);
  const pool =
    method === "otp" || method === "magiclink" || method === "email"
      ? list.filter((identity) => identity.provider === "email")
      : method === "web3"
        ? list.filter((identity) => identity.provider === "web3")
        : method === "oauth"
          ? list.filter((identity) => identity.provider !== "email" && identity.provider !== "web3")
          : list;
  const candidates = pool.length ? pool : list;
  return [...candidates].sort((a, b) => identityTime(b) - identityTime(a))[0] ?? null;
}

/** Names that belong to a different login on the same account, such as an older Discord link. */
export function namesFromOtherSignIns(account: User | null | undefined, accessToken?: string | null): string[] {
  if (!account) return [];
  const current = currentIdentity(account, accessToken);
  const names: string[] = [];
  for (const identity of account.identities ?? []) {
    if (current && identity.identity_id === current.identity_id && identity.provider === current.provider) continue;
    names.push(...readNames(identity.identity_data));
  }
  if (!current || current.provider === "email") names.push(...readNames(account.user_metadata));
  return names;
}

/** Display name from the login used for this session. */
export function accountDisplayName(account: User | null | undefined, accessToken?: string | null): string {
  if (!account) return "";
  const current = currentIdentity(account, accessToken);
  if (!current || current.provider === "email") return "";
  return readName(current.identity_data);
}

export function accountAvatar(account: User | null | undefined, accessToken?: string | null): string {
  const current = currentIdentity(account, accessToken);
  if (!current || current.provider === "email") return "";
  const data = (current.identity_data ?? {}) as Record<string, unknown>;
  for (const key of ["avatar_url", "picture", "avatar"]) {
    const value = data[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}

export function signInMethodLabel(account: User | null | undefined, accessToken?: string | null): string {
  const current = currentIdentity(account, accessToken);
  const provider = current?.provider || "";
  if (provider === "email") return "Email";
  if (provider === "discord") return "Discord";
  if (provider === "web3") {
    const chain = String((current?.identity_data as { chain?: string } | undefined)?.chain ?? "").toLowerCase();
    if (chain === "solana") return "Solana";
    if (chain === "ethereum") return "Ethereum";
    return "Wallet";
  }
  if (!provider) return "";
  return provider.slice(0, 1).toUpperCase() + provider.slice(1);
}

/** True for a raw wallet address or the shortened form we used to show. */
export function isAddressLike(value: string): boolean {
  const text = value.trim();
  if (!text) return false;
  if (/^0x[a-fA-F0-9]{40}$/.test(text)) return true;
  if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(text)) return true;
  if (/^.{3,8}[\u2026.\u2026]{1,3}.{3,8}$/.test(text) && !text.includes(" ")) return true;
  return false;
}

/** A name people chose. Empty when it is missing, "You", or a wallet address. */
export function usableName(value: string | null | undefined): string {
  const text = value?.trim() ?? "";
  if (!text || text === "You" || text === "your account" || isAddressLike(text)) return "";
  return text;
}

export function usernameError(value: string): string | null {
  const name = value.trim();
  if (name.length < 2) return "Use at least 2 characters.";
  if (name.length > 24) return "Keep it to 24 characters.";
  if (isAddressLike(name)) return "That looks like a wallet address. Pick a name instead.";
  if (!/^[A-Za-z0-9][A-Za-z0-9 _.-]*$/.test(name)) return "Use letters, numbers, spaces, or _ . -";
  return null;
}

export function accountLabel(account: User | null | undefined, accessToken?: string | null): string {
  if (!account) return "";
  const named = usableName(accountDisplayName(account, accessToken));
  if (named) return named;
  const current = currentIdentity(account, accessToken);
  if (!current || current.provider === "email") {
    const email = account.email ?? "";
    if (email.includes("@")) {
      const local = email.split("@")[0]?.trim() ?? "";
      if (usableName(local) && !/wallet/i.test(email)) return local;
    }
  }
  return "";
}

/** Profile name, unless it was copied from a different login than this session. */
export function sessionLabel(
  account: User | null | undefined,
  accessToken: string | null | undefined,
  profileName: string | null | undefined,
): string {
  const fromAuth = usableName(accountLabel(account, accessToken));
  const stored = usableName(profileName);
  const foreign = new Set(namesFromOtherSignIns(account, accessToken).map((name) => name.toLowerCase()));
  if (stored && !foreign.has(stored.toLowerCase())) return stored;
  return fromAuth;
}
