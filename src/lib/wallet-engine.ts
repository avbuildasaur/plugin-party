import { createWebWalletEngine, defaultConfig } from "@lightninglabs/wavelength-web";
import type { WalletEngine } from "@lightninglabs/wavelength-core";
import { bumpWalletGeneration, dataDirFor, deleteWalletDirectory } from "./account-wallet";
import { previewPathPrefix } from "./preview-path-prefix";

const PORT_ID_PREFIX = /^\/hds-[a-z0-9]+-\d+-[a-z0-9]+(?=\/|$)/i;

let engine: WalletEngine | null = null;
let engineUser: string | null = null;
let switching: Promise<void> = Promise.resolve();
const listeners = new Set<(next: WalletEngine | null) => void>();

function runtimeUrls() {
  const known = previewPathPrefix(window.location.hostname, window.location.pathname);
  const prefix = known ?? PORT_ID_PREFIX.exec(window.location.pathname)?.[0] ?? "";
  const runtimeBaseUrl = new URL(`${prefix}/wavewalletdk/v0.2.1/`, window.location.origin).href;
  return {
    runtimeBaseUrl,
    workerURL: new URL("wavewalletdk-worker.js", runtimeBaseUrl).href,
  };
}

export function esploraBaseUrl(): string {
  const runtime = new URL(runtimeUrls().runtimeBaseUrl);
  const prefix = runtime.pathname.replace(/\/wavewalletdk\/v0\.2\.1\/?$/, "");
  return new URL(`${prefix}/api/esplora`, runtime.origin).href.replace(/\/$/, "");
}

function publishEngine(next: WalletEngine | null) {
  for (const listener of listeners) listener(next);
}

export function subscribeWalletEngine(listener: (next: WalletEngine | null) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function startEngine(userId: string): WalletEngine {
  engineUser = userId;
  engine = createWebWalletEngine({
    ...runtimeUrls(),
    config: defaultConfig("mainnet", {
      allowMainnet: true,
      dataDir: dataDirFor(userId),
      walletEsploraUrl: esploraBaseUrl(),
    }),
    autoStart: true,
  });
  return engine;
}

/** The wallet for this account. A different account stops the previous session first. */
export function walletEngineFor(userId: string): Promise<WalletEngine> {
  const run = switching.then(async () => {
    if (engine && engineUser === userId) return engine;
    await endWalletSession();
    return startEngine(userId);
  });
  switching = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

/** Stop the empty wallet, leave it behind, and start a new directory that has no seed yet. */
export function replaceUnconfirmedWallet(userId: string): Promise<void> {
  const run = switching.then(async () => {
    publishEngine(null);
    await endWalletSession();
    bumpWalletGeneration(userId);
    try {
      await deleteWalletDirectory(userId);
    } catch {
      // The old directory can stay. The new wallet uses the next directory.
    }
    publishEngine(startEngine(userId));
  });
  switching = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

/** End the open session and drop it from memory. The account's encrypted wallet stays on this browser. */
export async function endWalletSession(): Promise<void> {
  const current = engine;
  engine = null;
  engineUser = null;
  if (!current) return;
  try {
    await current.stop();
  } catch {
    // The session is already gone. The next account must not see it.
  }
}