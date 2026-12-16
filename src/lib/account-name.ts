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

function walletAddressFromAccount(account: User): string {
  const meta = (account.user_metadata ?? {}) as Record<string, unknown>;
  const claims = meta.custom_claims;
  const candidates: unknown[] = [meta.address, meta.wallet_address];
  if (claims && typeof claims === "object") {
    candidates.push((claims as Record<string, unknown>).address);
  }
  for (const identity of account.identities ?? []) {
    const data = identity.identity_data as Record<string, unknown> | undefined;
    candidates.push(data?.address);
  }
  for (const value of candidates) {
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}

export function shortWalletAddress(address: string): string {
  const value = address.trim();
  if (value.length < 12) return value;
  return `${value.slice(0, 4)}…${value.slice(-4)}`;
}

/** Discord or OAuth name, otherwise a shortened wallet address or email name. */
export function accountLabel(account: User | null | undefined): string {
  if (!account) return "";
  const named = accountDisplayName(account);
  if (named) return named;
  const wallet = walletAddressFromAccount(account);
  if (wallet) return shortWalletAddress(wallet);
  if (account.email?.includes("@")) {
    const local = account.email.split("@")[0]?.trim();
    if (local) return local;
  }
  return "";
}
