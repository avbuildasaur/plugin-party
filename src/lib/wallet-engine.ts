import { createWebWalletEngine, defaultConfig } from "@lightninglabs/wavelength-web";
import type { WalletEngine } from "@lightninglabs/wavelength-core";
import { previewPathPrefix } from "./preview-path-prefix";

const PORT_ID_PREFIX = /^\/hds-[a-z0-9]+-\d+-[a-z0-9]+(?=\/|$)/i;
const MAINNET_DIR = "plugin-party-mainnet";

let engine: WalletEngine | null = null;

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

/** One mainnet wallet for this tab. The profile screen and a payment share it. */
export function walletEngine(): WalletEngine {
  if (!engine) {
    engine = createWebWalletEngine({
      ...runtimeUrls(),
      config: defaultConfig("mainnet", {
        allowMainnet: true,
        dataDir: MAINNET_DIR,
        walletEsploraUrl: esploraBaseUrl(),
      }),
      autoStart: true,
    });
  }
  return engine;
}
