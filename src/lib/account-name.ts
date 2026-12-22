import type { User } from "@supabase/supabase-js";

const NAME_KEYS = ["preferred_username", "username", "user_name", "global_name", "full_name", "name"];

function readName(source: unknown): string {
  if (!source || typeof source !== "object") return "";
  const record = source as Record<string, unknown>;
  for (const key of NAME_KEYS) {
    const value = record[key];
    if (typeof value === "string") {
      const trimmed = value.trim();
      if (trimmed && trimmed !== "You" && trimmed !== "your account") return trimmed;
    }
  }
  const claims = record.custom_claims;
  if (claims && typeof claims === "object") return readName(claims);
  return "";
}

/** Discord username, then display name, from either metadata or the identity payload. */
export function accountDisplayName(account: User | null | undefined): string {
  if (!account) return "";
  const fromMeta = readName(account.user_metadata);
  if (fromMeta) return fromMeta;
  for (const identity of account.identities ?? []) {
    const fromIdentity = readName(identity.identity_data);
    if (fromIdentity) return fromIdentity;
  }
  return "";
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

export function accountLabel(account: User | null | undefined): string {
  if (!account) return "";
  const named = usableName(accountDisplayName(account));
  if (named) return named;
  if (account.email?.includes("@")) {
    const local = account.email.split("@")[0]?.trim() ?? "";
    if (usableName(local) && !/wallet/i.test(account.email)) return local;
  }
  return "";
}
