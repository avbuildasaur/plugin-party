/**
 * Mainnet boarding addresses and Lightning invoices.
 * A signet or testnet string must never be published as a payable address.
 * Caps are the public Wavelength mainnet limits from Lightning Labs, October 2026:
 * 300,000 sats in one account, 50,000 sats in one VTXO.
 */
export const MAINNET_ACCOUNT_CAP_SAT = 300_000;
export const MAINNET_VTXO_CAP_SAT = 50_000;

const CHARSET = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";
const GENERATORS = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];

function polymod(values: number[]): number {
  let chk = 1;
  for (const value of values) {
    const top = chk >> 25;
    chk = ((chk & 0x1ffffff) << 5) ^ value;
    for (let i = 0; i < 5; i += 1) {
      if ((top >> i) & 1) chk ^= GENERATORS[i];
    }
  }
  return chk >>> 0;
}

function hrpExpand(hrp: string): number[] {
  const out: number[] = [];
  for (const char of hrp) out.push(char.charCodeAt(0) >> 5);
  out.push(0);
  for (const char of hrp) out.push(char.charCodeAt(0) & 31);
  return out;
}

function checksumKind(hrp: string, data: number[]): "bech32" | "bech32m" | null {
  const value = polymod(hrpExpand(hrp).concat(data));
  if (value === 1) return "bech32";
  if (value === 0x2bc830a3) return "bech32m";
  return null;
}

function convertBits(data: number[], from: number, to: number, pad: boolean): number[] | null {
  let acc = 0;
  let bits = 0;
  const out: number[] = [];
  const max = (1 << to) - 1;
  const limit = (1 << (from + to - 1)) - 1;
  for (const value of data) {
    if (value < 0 || value >> from !== 0) return null;
    acc = ((acc << from) | value) & limit;
    bits += from;
    while (bits >= to) {
      bits -= to;
      out.push((acc >> bits) & max);
    }
  }
  if (pad) {
    if (bits > 0) out.push((acc << (to - bits)) & max);
  } else if (bits >= from || ((acc << (to - bits)) & max) !== 0) {
    return null;
  }
  return out;
}

/** True for a lowercase mainnet native SegWit or Taproot address with a valid checksum. */
export function isMainnetBoardingAddress(address: string): boolean {
  if (!address || address !== address.trim() || address !== address.toLowerCase()) return false;
  if (address.length < 14 || address.length > 90) return false;
  const split = address.lastIndexOf("1");
  if (split < 1 || split + 7 > address.length) return false;
  const hrp = address.slice(0, split);
  if (hrp !== "bc") return false;
  const data: number[] = [];
  for (const char of address.slice(split + 1)) {
    const value = CHARSET.indexOf(char);
    if (value === -1) return false;
    data.push(value);
  }
  const kind = checksumKind(hrp, data);
  if (!kind || data.length < 7) return false;
  const version = data[0];
  if (version === undefined || version > 16) return false;
  if (version === 0 && kind !== "bech32") return false;
  if (version !== 0 && kind !== "bech32m") return false;
  const program = convertBits(data.slice(1, -6), 5, 8, false);
  if (!program) return false;
  if (version === 0 && program.length !== 20 && program.length !== 32) return false;
  if (version === 1 && program.length !== 32) return false;
  if (version > 1) return false;
  return true;
}

/** True for a mainnet BOLT-11 invoice. Signet (`lntbs`) and testnet (`lntb`) are rejected. */
export function isMainnetLightningInvoice(raw: string): boolean {
  const invoice = raw.replace(/\s+/g, "").toLowerCase();
  if (!invoice.startsWith("lnbc")) return false;
  if (invoice.startsWith("lntb")) return false;
  if (invoice.length < 20 || invoice.length > 2048) return false;
  return /^lnbc[0-9a-z]+$/.test(invoice);
}

export function normalizeLightningInvoice(raw: string): string {
  return raw.replace(/\s+/g, "").toLowerCase();
}
