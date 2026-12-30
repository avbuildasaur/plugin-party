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
const WALLET_DIR = "plugin-party-mainnet";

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

/** True when this phone has a wallet directory. Null when the phone cannot be asked. Does not read the seed. */
export async function thisPhoneHasWallet(): Promise<boolean | null> {
  const storage = globalThis.navigator?.storage;
  if (!storage || typeof storage.getDirectory !== "function") return null;
  try {
    const root = await storage.getDirectory();
    return await directoryHasWallet(root, 0);
  } catch {
    return null;
  }
}

type ReadableDir = {
  entries?: () => AsyncIterable<[string, { kind: string }]>;
};

async function directoryHasWallet(dir: FileSystemDirectoryHandle, depth: number): Promise<boolean> {
  const listed = dir as FileSystemDirectoryHandle & ReadableDir;
  if (depth > 3 || typeof listed.entries !== "function") return false;
  for await (const [name, handle] of listed.entries()) {
    if (name === WALLET_DIR || name.includes(WALLET_DIR)) return true;
    if (handle.kind === "directory" && (await directoryHasWallet(handle as FileSystemDirectoryHandle, depth + 1))) return true;
  }
  return false;
}

