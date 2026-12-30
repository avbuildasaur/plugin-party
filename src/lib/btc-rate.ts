/** USD per bitcoin, 26 Dec 2026. Used whenever the live price cannot be fetched. */
export const BTC_USD_FALLBACK = 49300;
const TEN_MINUTES = 10 * 60 * 1000;
const ENDPOINT = "https://mempool.space/api/v1/prices";
const SATS_PER_BTC = 100_000_000;

let rate = BTC_USD_FALLBACK;
let approximate = true;
let attemptedAt = 0;
let inflight: Promise<void> | null = null;
const listeners = new Set<() => void>();

function publish(): void {
  for (const listener of listeners) listener();
}

function useFallback(): void {
  rate = BTC_USD_FALLBACK;
  approximate = true;
  publish();
}

export function readBtcUsd(payload: unknown): number | null {
  if (!payload || typeof payload !== "object") return null;
  const usd = (payload as { USD?: unknown }).USD;
  const value = typeof usd === "number" ? usd : typeof usd === "string" ? Number(usd) : NaN;
  if (!Number.isFinite(value) || value < 1_000 || value > 10_000_000) return null;
  return value;
}

export function currentBtcUsd(): number {
  return rate;
}

export function usdRateIsApproximate(): boolean {
  return approximate;
}

export function satsFromUsdAt(usd: number, usdPerBtc = rate): number {
  if (!Number.isFinite(usd) || !Number.isFinite(usdPerBtc) || usdPerBtc <= 0) return 0;
  return Math.round((usd / usdPerBtc) * SATS_PER_BTC);
}

export function usdFromSats(sats: number, usdPerBtc = rate): number {
  return (sats / SATS_PER_BTC) * usdPerBtc;
}

export function rememberBtcUsd(usd: number): void {
  if (!Number.isFinite(usd) || usd < 1_000 || usd > 10_000_000) return;
  rate = usd;
  approximate = false;
  attemptedAt = Date.now();
  publish();
}

/** Test hook. Production code uses the fallback on its own when a fetch fails. */
export function testingResetBtcRate(): void {
  rate = BTC_USD_FALLBACK;
  approximate = true;
  attemptedAt = 0;
  inflight = null;
}

export function subscribeBtcRate(listener: () => void): () => void {
  listeners.add(listener);
  void ensureBtcRate();
  return () => listeners.delete(listener);
}

export function ensureBtcRate(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (attemptedAt !== 0 && Date.now() - attemptedAt < TEN_MINUTES) return Promise.resolve();
  if (inflight) return inflight;
  attemptedAt = Date.now();
  inflight = fetch(ENDPOINT, { headers: { accept: "application/json" } })
    .then((res) => (res.ok ? res.json() : Promise.reject(new Error("rate"))))
    .then((payload) => {
      const usd = readBtcUsd(payload);
      if (usd) rememberBtcUsd(usd);
      else useFallback();
    })
    .catch(() => {
      useFallback();
    })
    .finally(() => {
      inflight = null;
    });
  return inflight;
}
