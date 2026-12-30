import type { PayoutKind, PayoutMethod } from "./types.ts";
import { MAINNET_ACCOUNT_CAP_SAT, MAINNET_VTXO_CAP_SAT, isMainnetBoardingAddress } from "./bitcoin-address.ts";
import { isSolanaAddress } from "./solana.ts";

export interface PayableProfile {
  tipAddress?: string;
  tippingEnabled?: boolean;
  solanaAddress?: string;
  payouts?: PayoutMethod[];
  preferredPayout?: string;
}

export interface PayTarget {
  id: string;
  name: string;
  /** Value encoded in the QR. A link, or a bitcoin address. */
  href: string;
  /** Handle, cashtag, link, or address shown next to the code. */
  display: string;
  note: string;
}

const KINDS: PayoutKind[] = ["venmo", "cashapp", "other"];

export function payoutDestination(kind: PayoutKind, detail: string): { href: string; display: string } {
  const raw = detail.trim();
  if (kind === "venmo") {
    const fromUrl = raw.match(/https?:\/\/(?:www\.)?venmo\.com\/(?:u\/)?([A-Za-z0-9_-]+)/i);
    if (fromUrl) {
      const handle = fromUrl[1];
      return { href: `https://venmo.com/u/${handle}`, display: `@${handle}` };
    }
    if (/^https?:\/\//i.test(raw)) return { href: raw, display: raw };
    const handle = raw.replace(/^@+/, "").replace(/\s+/g, "");
    return { href: `https://venmo.com/u/${handle}`, display: `@${handle}` };
  }
  if (kind === "cashapp") {
    const fromUrl = raw.match(/https?:\/\/(?:www\.)?cash\.app\/\$?([A-Za-z0-9_]+)/i);
    if (fromUrl) {
      const tag = fromUrl[1];
      return { href: `https://cash.app/$${tag}`, display: `$${tag}` };
    }
    if (/^https?:\/\//i.test(raw)) return { href: raw, display: raw };
    const tag = raw.replace(/^\$+/, "").replace(/\s+/g, "");
    return { href: `https://cash.app/$${tag}`, display: `$${tag}` };
  }
  return { href: raw, display: raw };
}

export function describePayout(method: PayoutMethod): PayTarget {
  const dest = payoutDestination(method.kind, method.detail);
  const name = method.kind === "venmo" ? "Venmo" : method.kind === "cashapp" ? "Cash App" : method.label || "Other";
  const note =
    method.kind === "venmo"
      ? "Venmo profile. Open the link, or scan the code."
      : method.kind === "cashapp"
        ? "Cash App profile. Open the link, or scan the code."
        : `${name}. Open the link, or scan the code.`;
  return { id: method.id, name, href: dest.href, display: dest.display, note };
}

export function payTargets(person: PayableProfile | null | undefined): { preferred: PayTarget | null; others: PayTarget[] } {
  if (!person) return { preferred: null, others: [] };
  const all: PayTarget[] = [];
  const address = person.tipAddress?.trim() ?? "";
  if (person.tippingEnabled && isMainnetBoardingAddress(address)) {
    all.push({
      id: "bitcoin",
      name: "Bitcoin",
      href: address,
      display: address,
      note: `Mainnet bitcoin. Send on-chain to this address, at most ${MAINNET_VTXO_CAP_SAT.toLocaleString("en-US")} sats at a time. This wallet holds at most ${MAINNET_ACCOUNT_CAP_SAT.toLocaleString("en-US")} sats. A larger send can fail to arrive. You pay the miner fee. This is not a Lightning invoice.`,
    });
  }
  for (const method of person.payouts ?? []) {
    if (!method.detail?.trim()) continue;
    all.push(describePayout(method));
  }
  const solana = person.solanaAddress?.trim() ?? "";
  if (isSolanaAddress(solana)) {
    all.push({
      id: "solana",
      name: "Solana",
      href: solana,
      display: solana,
      note: "Solana address from the wallet they signed in with. Scan it, or copy it. Plugin Party never holds the SOL.",
    });
  }
  if (!all.length) return { preferred: null, others: [] };
  const preferred = all.find((item) => item.id === person.preferredPayout) ?? all[0];
  return { preferred, others: all.filter((item) => item.id !== preferred.id) };
}

export function cleanPayouts(methods: PayoutMethod[], preferred: string): { methods: PayoutMethod[]; preferred: string } {
  const seen = new Set<string>();
  const next: PayoutMethod[] = [];
  for (const method of methods) {
    if (!method || seen.has(method.id) || !KINDS.includes(method.kind)) continue;
    const detail = method.detail.trim().slice(0, 180);
    if (!detail) continue;
    const label =
      method.kind === "venmo" ? "Venmo" : method.kind === "cashapp" ? "Cash App" : (method.label || "Other").trim().slice(0, 32);
    if (!label) continue;
    const id = method.id.replace(/[^a-z0-9]/gi, "").slice(0, 16);
    if (!id) continue;
    seen.add(id);
    next.push({ id, kind: method.kind, label, detail });
    if (next.length >= 6) break;
  }
  const ids = new Set(next.map((item) => item.id));
  const chosen = preferred === "bitcoin" || ids.has(preferred) ? preferred : next[0]?.id || "bitcoin";
  return { methods: next, preferred: chosen };
}

export function encodePays(methods: PayoutMethod[], preferred: string): string {
  const book = cleanPayouts(methods, preferred);
  const json = JSON.stringify({
    p: book.preferred,
    m: book.methods.map((method) => [method.id, method.kind, method.label, method.detail]),
  });
  const bytes = new TextEncoder().encode(json);
  let bin = "";
  for (const byte of bytes) bin += String.fromCharCode(byte);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function decodePays(raw: string): { methods: PayoutMethod[]; preferred: string } {
  try {
    const pad = raw.replace(/-/g, "+").replace(/_/g, "/");
    const padded = pad + "===".slice((pad.length + 3) % 4);
    const bin = atob(padded);
    const bytes = Uint8Array.from(bin, (char) => char.charCodeAt(0));
    const data = JSON.parse(new TextDecoder().decode(bytes)) as { p?: unknown; m?: unknown };
    const methods: PayoutMethod[] = [];
    if (Array.isArray(data.m)) {
      for (const row of data.m) {
        if (!Array.isArray(row) || row.length < 4) continue;
        const [id, kind, label, detail] = row;
        if (typeof id !== "string" || typeof kind !== "string" || typeof label !== "string" || typeof detail !== "string") continue;
        if (!KINDS.includes(kind as PayoutKind)) continue;
        methods.push({ id, kind: kind as PayoutKind, label, detail });
      }
    }
    return cleanPayouts(methods, typeof data.p === "string" ? data.p : "");
  } catch {
    return { methods: [], preferred: "bitcoin" };
  }
}
