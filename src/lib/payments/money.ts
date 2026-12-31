/** Permanent amounts are dollars. Sats are computed when someone pays. */

export const MIN_SAT = 1_000;
export const MAX_SAT = 50_000;
export const MAX_OPEN_PER_PAYEE = 8;
export const JOB_OPEN_RESERVE = 2;
export const MAX_PER_PAYEE_30D = 600;
export const TIP_SLOWDOWN_AT = 450;
export const MAX_NEW_PER_PAYER_HOUR = 10;
export const MAX_UNPAID_PER_PAIR_HOUR = 3;
export const PRICE_DRIFT = 0.02;
export const REUSE_MIN_LEFT_MS = 15 * 60 * 1000;

export function satsForCents(cents: number, usdPerBtc: number): number | null {
  if (!Number.isSafeInteger(cents) || cents <= 0) return null;
  if (!Number.isFinite(usdPerBtc) || usdPerBtc <= 0) return null;
  const sats = Math.round((cents / 100 / usdPerBtc) * 100_000_000);
  if (!Number.isSafeInteger(sats) || sats <= 0) return null;
  return sats;
}

export function amountAgrees(cents: number, amountSat: number, usdPerBtc: number, drift = PRICE_DRIFT): boolean {
  const expected = satsForCents(cents, usdPerBtc);
  if (expected === null) return false;
  const gap = Math.abs(expected - amountSat);
  return gap <= 1 || gap / expected <= drift;
}

export function withinSendLimits(amountSat: number): boolean {
  return Number.isSafeInteger(amountSat) && amountSat >= MIN_SAT && amountSat <= MAX_SAT;
}
