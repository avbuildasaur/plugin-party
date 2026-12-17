import type { User } from "@supabase/supabase-js";
import { createServerFn } from "@tanstack/react-start";
import { isAddressLike } from "./account-name";
import { supabase } from "./supabase";
import { resolveSolanaWallet, withTimeout } from "./wallet-providers";

const WALLET_ADDRESS_KEY = "plugin-party-wallet-address";
const HANDLE = /^[A-Za-z0-9]{2,40}$/;

export type PhantomConfirm =
  | { status: "match"; handle: string }
  | { status: "missing" }
  | { status: "mismatch" }
  | { status: "unreachable" };

type JsonResult = { status: number; body: string };

/** Strict chain address. The shortened "AbCd…WxYz" form is not lookupable. */
export function isWalletAddress(value: string): boolean {
  const text = value.trim();
  if (/^0x[a-fA-F0-9]{40}$/.test(text)) return true;
  if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(text)) return true;
  return false;
}

export function rememberWalletAddress(address: string) {
  if (typeof sessionStorage === "undefined" || !isWalletAddress(address)) return;
  sessionStorage.setItem(WALLET_ADDRESS_KEY, address.trim());
}

function sameAddress(left: string, right: string): boolean {
  if (left.startsWith("0x") || right.startsWith("0x")) return left.toLowerCase() === right.toLowerCase();
  return left === right;
}

function pushAddress(found: Set<string>, value: unknown) {
  if (typeof value !== "string") return;
  const text = value.trim();
  if (isWalletAddress(text)) found.add(text);
  const local = text.split("@")[0] ?? "";
  if (local !== text && isWalletAddress(local)) found.add(local);
}

function walkAddresses(found: Set<string>, value: unknown, depth: number) {
  if (depth > 5) return;
  if (!value || typeof value !== "object") {
    pushAddress(found, value);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) walkAddresses(found, item, depth + 1);
    return;
  }
  for (const item of Object.values(value as Record<string, unknown>)) walkAddresses(found, item, depth + 1);
}

export function walletAddressesFromAccount(account: User | null | undefined): string[] {
  const found = new Set<string>();
  if (typeof sessionStorage !== "undefined") pushAddress(found, sessionStorage.getItem(WALLET_ADDRESS_KEY));
  if (!account) return [...found];
  walkAddresses(found, account.user_metadata, 0);
  walkAddresses(found, account.app_metadata, 0);
  for (const identity of account.identities ?? []) walkAddresses(found, identity.identity_data, 0);
  pushAddress(found, account.email);
  return [...found];
}

function normalizeHandle(value: string): string {
  const handle = value.trim().replace(/^@+/, "");
  return HANDLE.test(handle) ? handle : "";
}

type PhantomProfile = { username: string; addresses: Record<string, string> };

function asProfile(value: unknown): PhantomProfile | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  const username = typeof record.username === "string" ? normalizeHandle(record.username) : "";
  if (!username) return null;
  const addresses: Record<string, string> = {};
  if (record.addresses && typeof record.addresses === "object") {
    for (const [key, item] of Object.entries(record.addresses as Record<string, unknown>)) {
      if (typeof item === "string" && isWalletAddress(item)) addresses[key] = item;
    }
  }
  return { username, addresses };
}

function linkedTo(profile: PhantomProfile, addresses: string[]): boolean {
  if (!addresses.length) return false;
  return Object.values(profile.addresses).some((value) => addresses.some((address) => sameAddress(value, address)));
}

function profileUrl(id: string): string {
  return `https://api.phantom.app/user/v1/profiles/${encodeURIComponent(id)}`;
}

function searchUrl(address: string): string {
  const params = new URLSearchParams({ query: address, types: "Profile", limit: "5" });
  return `https://api.phantom.app/search/v2?${params.toString()}`;
}

function usernamesFromSearch(json: unknown): string[] {
  const names: string[] = [];
  const take = (value: unknown) => {
    if (!value || typeof value !== "object") return;
    const record = value as Record<string, unknown>;
    const raw = record.username ?? record.preferredUsername;
    if (typeof raw === "string") {
      const handle = normalizeHandle(raw);
      if (handle) names.push(handle);
    }
  };
  if (!json || typeof json !== "object") return names;
  const record = json as Record<string, unknown>;
  for (const key of ["included", "profiles", "actors", "data", "results"]) {
    const list = record[key];
    if (!Array.isArray(list)) continue;
    for (const item of list) take(item);
  }
  take(record);
  return [...new Set(names)];
}

export const fetchPhantomJson = createServerFn({ method: "POST" })
  .validator((input: { url: string }) => {
    const url = new URL(input.url);
    const allowedPath = url.pathname === "/search/v2" || url.pathname.startsWith("/user/v1/profiles/");
    if (url.origin !== "https://api.phantom.app" || !allowedPath) throw new Error("Unexpected Phantom URL.");
    return { url: url.toString() };
  })
  .handler(async ({ data }): Promise<JsonResult> => {
    try {
      const response = await fetch(data.url, { headers: { accept: "application/json" } });
      const body = await response.text();
      return { status: response.status, body: body.slice(0, 20000) };
    } catch {
      return { status: 0, body: "" };
    }
  });

function parseBody(body: string): unknown {
  if (!body) return null;
  try {
    return JSON.parse(body) as unknown;
  } catch {
    return null;
  }
}

async function readJson(url: string): Promise<JsonResult> {
  try {
    const response = await fetch(url, { headers: { accept: "application/json" } });
    if (response.status === 401 || response.status === 403) throw new Error("blocked");
    const body = await response.text();
    return { status: response.status, body };
  } catch {
    try {
      return await fetchPhantomJson({ data: { url } });
    } catch {
      return { status: 0, body: "" };
    }
  }
}

function usernameFromValue(value: unknown, depth = 0): string {
  if (!value || typeof value !== "object" || depth > 3) return "";
  const record = value as Record<string, unknown>;
  for (const key of ["username", "preferredUsername", "handle"]) {
    if (typeof record[key] === "string") {
      const handle = normalizeHandle(record[key] as string);
      if (handle) return handle;
    }
  }
  for (const item of Object.values(record)) {
    const nested = usernameFromValue(item, depth + 1);
    if (nested) return nested;
  }
  return "";
}

async function liveWallet(): Promise<{ addresses: string[]; handle: string }> {
  const addresses: string[] = [];
  const solana = resolveSolanaWallet() as {
    publicKey?: { toBase58?: () => string; toString?: () => string };
    isPhantom?: boolean;
    request?: (args: { method: string; params?: unknown }) => Promise<unknown>;
  } | null;
  const key = solana?.publicKey?.toBase58?.() ?? solana?.publicKey?.toString?.() ?? "";
  if (isWalletAddress(key)) addresses.push(key);
  const phantomEth = (window as unknown as { phantom?: { ethereum?: { request?: (args: { method: string }) => Promise<unknown> } } }).phantom?.ethereum;
  if (typeof phantomEth?.request === "function") {
    try {
      const accounts = await phantomEth.request({ method: "eth_accounts" });
      if (Array.isArray(accounts)) {
        for (const account of accounts) if (typeof account === "string" && isWalletAddress(account)) addresses.push(account);
      }
    } catch {
      // Phantom may not be unlocked for Ethereum.
    }
  }
  if (!solana?.isPhantom || typeof solana.request !== "function") return { addresses, handle: "" };
  try {
    const result = await withTimeout(
      solana.request({ method: "phantom_getUser", params: {} }),
      4000,
      "Phantom user lookup timed out.",
    );
    const found = new Set(addresses);
    walkAddresses(found, result, 0);
    return { addresses: [...found], handle: usernameFromValue(result) };
  } catch {
    return { addresses, handle: "" };
  }
}

async function loadProfile(id: string): Promise<{ profile: PhantomProfile | null; unreachable: boolean; missing: boolean }> {
  const result = await readJson(profileUrl(id));
  const json = parseBody(result.body);
  if (result.status === 0) return { profile: null, unreachable: true, missing: false };
  if (result.status === 404) return { profile: null, unreachable: false, missing: true };
  return { profile: result.status === 200 ? asProfile(json) : null, unreachable: false, missing: false };
}

export async function confirmPhantomHandle(value: string, addresses: string[]): Promise<PhantomConfirm> {
  const handle = normalizeHandle(value);
  if (!handle) return { status: "missing" };
  const loaded = await loadProfile(handle);
  if (loaded.unreachable) return { status: "unreachable" };
  if (loaded.missing || !loaded.profile) return { status: "missing" };
  if (!linkedTo(loaded.profile, addresses)) return { status: "mismatch" };
  return { status: "match", handle: `@${loaded.profile.username}` };
}

/** Confirm the @handle the user typed against the connected wallet. */
export async function confirmTypedPhantomHandle(value: string, account: User | null | undefined): Promise<PhantomConfirm> {
  const live = await liveWallet();
  const addresses = [...walletAddressesFromAccount(account), ...live.addresses];
  if (live.handle && normalizeHandle(value) === live.handle) return { status: "match", handle: `@${live.handle}` };
  return confirmPhantomHandle(value, addresses);
}

/** The @handle Phantom shows beside the profile picture, when this address is linked to it. */
export async function lookupPhantomHandle(addresses: string[], injectedHandle = ""): Promise<string | null> {
  const chain = [...new Set(addresses.filter((address) => isWalletAddress(address)))];
  const injected = normalizeHandle(injectedHandle);
  if (injected) {
    const confirmed = await confirmPhantomHandle(injected, chain);
    if (confirmed.status === "match") return confirmed.handle;
    if (!chain.length) return `@${injected}`;
  }
  for (const address of chain) {
    const direct = await loadProfile(address);
    if (direct.profile && linkedTo(direct.profile, [address])) return `@${direct.profile.username}`;
    const search = await readJson(searchUrl(address));
    if (search.status !== 200) continue;
    for (const name of usernamesFromSearch(parseBody(search.body))) {
      const confirmed = await confirmPhantomHandle(name, [address]);
      if (confirmed.status === "match") return confirmed.handle;
    }
  }
  return null;
}

export async function adoptPhantomHandle(
  userId: string,
  account: User,
  save: (name: string) => Promise<string | null>,
): Promise<"saved" | "missing" | "kept"> {
  const { data } = await supabase.from("profiles").select("name").eq("id", userId).maybeSingle();
  const existing = data && typeof data.name === "string" ? data.name.trim() : "";
  if (existing.startsWith("@") && normalizeHandle(existing)) return "kept";
  const live = await liveWallet();
  const addresses = [...walletAddressesFromAccount(account), ...live.addresses];
  const handle = await lookupPhantomHandle(addresses, live.handle);
  if (!handle) return existing && !isAddressLike(existing) && existing !== "You" ? "kept" : "missing";
  const error = await save(handle);
  return error ? "missing" : "saved";
}
