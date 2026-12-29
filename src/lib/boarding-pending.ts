import { isMainnetBoardingAddress } from "./bitcoin-address.ts";

export type BoardingPending = {
  incomingSat: number;
  outgoingSat: number;
  confirmedUnspentSat: number;
};

type Stats = { funded_txo_sum?: unknown; spent_txo_sum?: unknown };

function sat(value: unknown): number {
  const amount = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  return Math.floor(amount);
}

const EMPTY: BoardingPending = { incomingSat: 0, outgoingSat: 0, confirmedUnspentSat: 0 };

const P2TR = /bc1p[qpzry9x8gf2tvdw0s3jn54khce6mua7l]{20,90}/g;

/** Boarding addresses mentioned in one wallet deposit record. Other people's change is not a bc1p output we issued. */
export function boardingAddressesInText(text: string): string[] {
  const found = new Set<string>();
  for (const match of text.toLowerCase().match(P2TR) ?? []) {
    if (isMainnetBoardingAddress(match)) found.add(match);
  }
  return [...found];
}

/** Taproot outputs of one transaction. Used to recover a receive address the wallet already linked to a deposit. */
export async function boardingAddressesInTx(explorerBase: string, txid: string): Promise<string[]> {
  if (!/^[a-f0-9]{64}$/.test(txid)) return [];
  const base = explorerBase.replace(/\/$/, "");
  try {
    const response = await fetch(`${base}/tx/${txid}`);
    if (!response.ok) return [];
    const body = (await response.json()) as { vout?: Array<{ scriptpubkey_address?: unknown }> };
    const found = new Set<string>();
    for (const output of body.vout ?? []) {
      if (typeof output.scriptpubkey_address !== "string") continue;
      const address = output.scriptpubkey_address.trim().toLowerCase();
      if (address.startsWith("bc1p") && isMainnetBoardingAddress(address)) found.add(address);
    }
    return [...found];
  } catch {
    return [];
  }
}

/** Unconfirmed mempool payments, kept apart from coins already confirmed on the address. */
export function pendingFromAddressStats(body: unknown): BoardingPending {
  if (!body || typeof body !== "object") return EMPTY;
  const record = body as { mempool_stats?: Stats; chain_stats?: Stats };
  const confirmedUnspentSat = Math.max(0, sat(record.chain_stats?.funded_txo_sum) - sat(record.chain_stats?.spent_txo_sum));
  return {
    incomingSat: sat(record.mempool_stats?.funded_txo_sum),
    outgoingSat: sat(record.mempool_stats?.spent_txo_sum),
    confirmedUnspentSat,
  };
}

async function readStats(url: string): Promise<BoardingPending | null> {
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    return pendingFromAddressStats(await response.json());
  } catch {
    return null;
  }
}

/**
 * Coins the explorer can see on these addresses: still in the mempool,
 * or confirmed and not yet spent. A Lightning invoice is not included.
 * `explorerBase` is this app's same-origin proxy. The wallet page is
 * cross-origin isolated, so the browser must not call a public explorer itself.
 */
export async function boardingPending(addresses: string[], explorerBase: string): Promise<BoardingPending> {
  const base = explorerBase.replace(/\/$/, "");
  if (!base) throw new Error("The public explorer did not answer.");
  const unique = [...new Set(addresses.map((item) => item.trim()).filter(isMainnetBoardingAddress))];
  if (unique.length === 0) return EMPTY;
  let incomingSat = 0;
  let outgoingSat = 0;
  let confirmedUnspentSat = 0;
  await Promise.all(
    unique.map(async (address) => {
      const reading = await readStats(`${base}/address/${encodeURIComponent(address)}`);
      if (!reading) throw new Error("The public explorer did not answer.");
      incomingSat += reading.incomingSat;
      outgoingSat += reading.outgoingSat;
      confirmedUnspentSat += reading.confirmedUnspentSat;
    }),
  );
  return { incomingSat, outgoingSat, confirmedUnspentSat };
}
