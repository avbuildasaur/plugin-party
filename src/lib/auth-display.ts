import type { User } from "@supabase/supabase-js";

/** Shorten a wallet address for UI: 7xK4…9f2a */
export function shortWalletAddress(address: string): string {
  const value = address.trim();
  if (value.length < 12) return value;
  return `${value.slice(0, 4)}…${value.slice(-4)}`;
}

function identityAddresses(user: User): string[] {
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const custom = (meta.custom_claims ?? {}) as Record<string, unknown>;
  const fromMeta = [meta.address, meta.wallet_address, custom.address]
    .filter((value): value is string => typeof value === "string" && value.length > 0);
  const fromIdentities = (user.identities ?? [])
    .map((identity) => {
      const data = (identity.identity_data ?? {}) as Record<string, unknown>;
      return typeof data.address === "string" ? data.address : null;
    })
    .filter((value): value is string => Boolean(value));
  return [...fromMeta, ...fromIdentities];
}

/** Best-effort wallet address from a Supabase auth user. */
export function walletAddressFromUser(user: User): string | null {
  const addresses = identityAddresses(user);
  return addresses[0] ?? null;
}

/**
 * Display name for signed-in users. Prefer OAuth names; fall back to a
 * shortened wallet address. Never invent "Ankit" or other seed names.
 */
export function displayNameFromAuth(user: User): string {
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  for (const key of ["full_name", "name", "user_name", "preferred_username"] as const) {
    const value = meta[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }

  const address = walletAddressFromUser(user);
  if (address) return shortWalletAddress(address);

  if (user.email?.includes("@")) {
    const local = user.email.split("@")[0]?.trim();
    if (local) return local;
  }

  return `Producer ${user.id.slice(0, 6)}`;
}

/** Stable party-store id for a real Supabase auth user. */
export function partyIdFromAuth(user: User): string {
  return `auth-${user.id}`;
}
