/**
 * Read the amount and expiry from a mainnet BOLT 11 invoice.
 * The signature is not checked. A bad checksum, a non-mainnet prefix, or a malformed amount returns null.
 * Nothing in here is logged.
 */

const CHARSET = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";
const GENERATORS = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
const DEFAULT_EXPIRY_SECONDS = 3600;
const MAX_EXPIRY_SECONDS = 365 * 24 * 3600;

export type Bolt11 = {
  amountSat: number | null;
  timestamp: number;
  expirySeconds: number;
  expiresAt: number;
  paymentHash: string | null;
};

function polymod(values: number[]): number {
  let chk = 1;
  for (const value of values) {
    const top = chk >> 25;
    chk = ((chk & 0x1ffffff) << 5) ^ value;
    for (let i = 0; i < 5; i += 1) {
      if ((top >> i) & 1) chk ^= GENERATORS[i]!;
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

function readGroups(data: number[], start: number, count: number): number | null {
  if (count < 0 || count > 10) return null;
  let value = 0;
  for (let index = 0; index < count; index += 1) {
    const group = data[start + index];
    if (group === undefined || group > 31) return null;
    value = value * 32 + group;
  }
  return value;
}

function bytesFromGroups(groups: number[]): number[] | null {
  let acc = 0;
  let bits = 0;
  const out: number[] = [];
  for (const value of groups) {
    if (value < 0 || value > 31) return null;
    acc = (acc << 5) | value;
    bits += 5;
    while (bits >= 8) {
      bits -= 8;
      out.push((acc >> bits) & 255);
    }
  }
  if (bits > 0 && (acc << (8 - bits)) & 255) return null;
  return out;
}

function hexHash(groups: number[]): string | null {
  const bytes = bytesFromGroups(groups);
  if (!bytes || bytes.length !== 32) return null;
  return bytes.map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Sats encoded in the human-readable part, null when the invoice has no amount, undefined when the amount is malformed. */
function amountFromHrp(hrp: string): number | null | undefined {
  if (!hrp.startsWith("lnbc")) return undefined;
  const rest = hrp.slice(4);
  if (!rest) return null;
  const match = /^(\d+)([munp]?)$/.exec(rest);
  if (!match) return undefined;
  const digits = match[1]!;
  const unit = match[2] ?? "";
  if (digits.length > 12) return undefined;
  const value = Number(digits);
  if (!Number.isSafeInteger(value)) return undefined;
  if (unit === "m") return value * 100_000;
  if (unit === "u") return value * 100;
  if (unit === "n") return value % 10 === 0 ? value / 10 : undefined;
  if (unit === "p") return value % 10_000 === 0 ? value / 10_000 : undefined;
  const whole = value * 100_000_000;
  return Number.isSafeInteger(whole) ? whole : undefined;
}

export function readBolt11(raw: string): Bolt11 | null {
  const invoice = raw.replace(/\s+/g, "").toLowerCase();
  if (!invoice.startsWith("lnbc") || invoice.startsWith("lntb")) return null;
  const sep = invoice.lastIndexOf("1");
  if (sep < 4) return null;
  const hrp = invoice.slice(0, sep);
  const dataPart = invoice.slice(sep + 1);
  if (dataPart.length < 7 + 104 + 6) return null;
  const groups: number[] = [];
  for (const char of dataPart) {
    const value = CHARSET.indexOf(char);
    if (value < 0) return null;
    groups.push(value);
  }
  if (polymod(hrpExpand(hrp).concat(groups)) !== 1) return null;
  const amountSat = amountFromHrp(hrp);
  if (amountSat === undefined) return null;
  const payload = groups.slice(0, -6);
  if (payload.length < 7 + 104) return null;
  const body = payload.slice(0, -104);
  const timestamp = readGroups(body, 0, 7);
  if (timestamp === null || timestamp <= 0) return null;
  let expirySeconds = DEFAULT_EXPIRY_SECONDS;
  let paymentHash: string | null = null;
  let pos = 7;
  while (pos < body.length) {
    if (pos + 3 > body.length) return null;
    const tag = body[pos]!;
    const len = body[pos + 1]! * 32 + body[pos + 2]!;
    pos += 3;
    if (pos + len > body.length) return null;
    if (tag === 1) {
      if (len !== 52) return null;
      paymentHash = hexHash(body.slice(pos, pos + len));
      if (!paymentHash) return null;
    }
    if (tag === 6) {
      const seconds = len === 0 ? 0 : readGroups(body, pos, len);
      if (seconds === null || seconds > MAX_EXPIRY_SECONDS) return null;
      expirySeconds = seconds;
    }
    pos += len;
  }
  return { amountSat, timestamp, expirySeconds, expiresAt: timestamp + expirySeconds, paymentHash };
}

/** The invoice a sender is allowed to pay: mainnet, exact sats, and still before its expiry. */
export function payableInvoice(raw: string, amountSat: number, nowMs: number): { invoice: string; expiresAtMs: number } | null {
  if (!Number.isSafeInteger(amountSat) || amountSat <= 0) return null;
  const parsed = readBolt11(raw);
  if (!parsed || parsed.amountSat !== amountSat) return null;
  const expiresAtMs = parsed.expiresAt * 1000;
  if (expiresAtMs <= nowMs) return null;
  return { invoice: raw.replace(/\s+/g, "").toLowerCase(), expiresAtMs };
}
