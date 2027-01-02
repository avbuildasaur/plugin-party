import { isMainnetBoardingAddress } from "./bitcoin-address.ts";

export type AccountWalletRecord = {
  known: boolean;
  address: string;
};

type ProfileWalletRow = {
  tip_address?: string | null;
  pay_pubkey?: string | null;
  has_wallet?: boolean | null;
} | null | undefined;

/** The account remembers a wallet by its address, its pay key, or a flag. Never by the seed. */
export function accountWalletFromRow(row: ProfileWalletRow): AccountWalletRecord {
  const raw = typeof row?.tip_address === "string" ? row.tip_address.trim().toLowerCase() : "";
  const address = isMainnetBoardingAddress(raw) ? raw : "";
  const key = typeof row?.pay_pubkey === "string" && /^[0-9a-f]{64}$/.test(row.pay_pubkey);
  const marked = row?.has_wallet === true;
  return { known: Boolean(address || key || marked), address };
}

export type WalletScreen = {
  lead: "wait" | "unlock" | "restore" | "create";
  offerUnlock: boolean;
  offerRestore: boolean;
  offerCreate: boolean;
  /** Creating here would be a second wallet, not the one on the account. */
  differentWallet: boolean;
};

const BUSY = new Set(["loading", "runtimeReady", "starting", "restoring", "stopping"]);

/**
 * What this phone should offer.
 * The account flag does not unlock anything. A new phone still needs the seed.
 * `phoneHasWallet` is a direct look at this phone's storage, used when the wallet runtime itself failed to start.
 */
export function walletScreen(
  phase: string,
  accountKnown: boolean,
  accountChecked: boolean,
  phoneHasWallet: boolean | null = null,
): WalletScreen {
  if (phase === "ready" || phase === "syncing") {
    return { lead: "wait", offerUnlock: false, offerRestore: false, offerCreate: false, differentWallet: false };
  }
  if (phase === "locked" || ((phase === "error" || phase === "stopped") && phoneHasWallet === true)) {
    return { lead: "unlock", offerUnlock: true, offerRestore: true, offerCreate: false, differentWallet: false };
  }
  if (phase === "error" || phase === "stopped") {
    if (!accountChecked) {
      return { lead: "wait", offerUnlock: false, offerRestore: false, offerCreate: false, differentWallet: false };
    }
    if (accountKnown) {
      return { lead: "restore", offerUnlock: phoneHasWallet !== false, offerRestore: true, offerCreate: true, differentWallet: true };
    }
    return { lead: "create", offerUnlock: false, offerRestore: true, offerCreate: true, differentWallet: false };
  }
  if (BUSY.has(phase) || (phase === "needsWallet" && !accountChecked)) {
    return { lead: "wait", offerUnlock: false, offerRestore: false, offerCreate: false, differentWallet: false };
  }
  if (phase === "needsWallet" && accountKnown) {
    return { lead: "restore", offerUnlock: false, offerRestore: true, offerCreate: true, differentWallet: true };
  }
  if (phase === "needsWallet") {
    return { lead: "create", offerUnlock: false, offerRestore: true, offerCreate: true, differentWallet: false };
  }
  if (accountKnown && accountChecked) {
    return { lead: "restore", offerUnlock: true, offerRestore: true, offerCreate: true, differentWallet: true };
  }
  return { lead: "unlock", offerUnlock: true, offerRestore: true, offerCreate: false, differentWallet: false };
}

const WALLET_GEN_KEY = "plugin-party-wallet-gen";

/** How many times this account has replaced an empty wallet. Zero keeps the original directory. */
export function walletGeneration(userId: string): number {
  if (typeof localStorage === "undefined" || !userId.trim()) return 0;
  const value = Number(localStorage.getItem(`${WALLET_GEN_KEY}:${userId.trim()}`));
  return Number.isInteger(value) && value > 0 ? value : 0;
}

export function bumpWalletGeneration(userId: string): number {
  const next = walletGeneration(userId) + 1;
  if (typeof localStorage !== "undefined" && userId.trim()) localStorage.setItem(`${WALLET_GEN_KEY}:${userId.trim()}`, String(next));
  return next;
}

const LEGACY_WALLET_DIR = "plugin-party-mainnet";
const WALLET_OWNER_KEY = "plugin-party-wallet-owner";
const LEGACY_OWNER_KEY = "plugin-party-legacy-owner";
const WAVE_TIP_KEY = "plugin-party-wave-tip";

function publishedWalletOwner(): string | null {
  if (typeof localStorage === "undefined") return null;
  try {
    const parsed = JSON.parse(localStorage.getItem(WAVE_TIP_KEY) ?? "null") as { userId?: unknown } | null;
    const id = typeof parsed?.userId === "string" ? parsed.userId.trim() : "";
    return id || null;
  } catch {
    return null;
  }
}

/** The account that already owns the original shared wallet directory. Sticky once known. */
export function legacyWalletOwner(): string | null {
  if (typeof localStorage === "undefined") return null;
  try {
    const saved = localStorage.getItem(LEGACY_OWNER_KEY)?.trim() ?? "";
    if (saved) return saved;
    const published = publishedWalletOwner();
    if (published) localStorage.setItem(LEGACY_OWNER_KEY, published);
    return published;
  } catch {
    return null;
  }
}

/** The account id that created or unlocked the wallet stored in this browser. */
export function readWalletOwner(): string | null {
  if (typeof localStorage === "undefined") return null;
  try {
    const direct = localStorage.getItem(WALLET_OWNER_KEY)?.trim() ?? "";
    if (direct) return direct;
    return publishedWalletOwner();
  } catch {
    return null;
  }
}

export function rememberWalletOwner(userId: string): void {
  if (typeof localStorage === "undefined" || !userId.trim()) return;
  localStorage.setItem(WALLET_OWNER_KEY, userId.trim());
}

/** Whether the signed-in account may see the wallet already stored on this browser. */
export function walletHold(signedInUserId: string | null, ownerId: string | null): "same" | "other" | "unset" {
  if (!ownerId) return "unset";
  if (signedInUserId && signedInUserId === ownerId) return "same";
  return "other";
}

/** The directory for this account. The original shared directory stays with the account that already owns it. */
export function dataDirFor(userId: string, ownerId: string | null = legacyWalletOwner()): string {
  const id = userId.trim();
  const generation = walletGeneration(id);
  if (ownerId && ownerId === id && generation === 0) return LEGACY_WALLET_DIR;
  const safe = id.toLowerCase().replace(/[^a-z0-9-]/g, "");
  return generation > 0 ? `plugin-party-${safe}-g${generation}` : `plugin-party-${safe}`;
}

/** True when this phone has a wallet directory for this account. Null when the phone cannot be asked. Does not read the seed. */
export async function thisPhoneHasWallet(userId?: string | null): Promise<boolean | null> {
  const storage = globalThis.navigator?.storage;
  if (!storage || typeof storage.getDirectory !== "function") return null;
  const wanted = userId ? dataDirFor(userId) : LEGACY_WALLET_DIR;
  try {
    const root = await storage.getDirectory();
    return await directoryHasWallet(root, wanted, 0);
  } catch {
    return null;
  }
}

type ReadableDir = {
  entries?: () => AsyncIterable<[string, { kind: string }]>;
};

async function directoryHasWallet(dir: FileSystemDirectoryHandle, wanted: string, depth: number): Promise<boolean> {
  const listed = dir as FileSystemDirectoryHandle & ReadableDir;
  if (depth > 3 || typeof listed.entries !== "function") return false;
  for await (const [name, handle] of listed.entries()) {
    if (name === wanted || name.includes(wanted)) return true;
    if (handle.kind === "directory" && (await directoryHasWallet(handle as FileSystemDirectoryHandle, wanted, depth + 1))) return true;
  }
  return false;
}

/** A new seed may replace a wallet only when it is empty, or it never reported a balance. */
export function walletReplaceDecision(input: {
  phase: string;
  balanceSat: number | null;
  activitySat: number;
  chainSat: number | null;
}): "replace" | "keep" | "wait" {
  const funded = (input.balanceSat ?? 0) > 0 || input.activitySat > 0 || (input.chainSat ?? 0) > 0;
  if (funded) return "keep";
  if (input.phase !== "ready" || input.chainSat === null) return "wait";
  if (input.balanceSat === 0 || input.balanceSat === null) return "replace";
  return "wait";
}
export async function deleteWalletDirectory(userId: string): Promise<void> {
  const storage = globalThis.navigator?.storage;
  if (!storage || typeof storage.getDirectory !== "function") {
    throw new Error("This browser cannot replace the wallet.");
  }
  const root = await storage.getDirectory();
  const wanted = userId ? dataDirFor(userId) : LEGACY_WALLET_DIR;
  await removeNamedDirectory(root, wanted, 0);
}

async function removeNamedDirectory(dir: FileSystemDirectoryHandle, wanted: string, depth: number): Promise<void> {
  const listed = dir as FileSystemDirectoryHandle & ReadableDir;
  if (depth > 4 || typeof listed.entries !== "function") return;
  const names: string[] = [];
  const nested: FileSystemDirectoryHandle[] = [];
  for await (const [name, handle] of listed.entries()) {
    if (name === wanted) names.push(name);
    else if (handle.kind === "directory") nested.push(handle as FileSystemDirectoryHandle);
  }
  for (const name of names) {
    try {
      await dir.removeEntry(name, { recursive: true });
    } catch (error) {
      if (!(error instanceof DOMException) || error.name !== "NotFoundError") throw error;
    }
  }
  for (const child of nested) await removeNamedDirectory(child, wanted, depth + 1);
}