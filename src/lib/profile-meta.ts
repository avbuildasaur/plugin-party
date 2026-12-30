import { decodePays, encodePays } from "./payouts.ts";
import type { PayoutMethod, User } from "./types.ts";

const JOIN_MARK = /^\[joined:(\d{10,})\]\n?/;
const WAVE_MARK = /^\[wave:([a-zA-Z0-9]+)\]\n?/;
const WAVE_OFF = /^\[waveoff\]\n?/;
const PAYS_MARK = /^\[pays:([A-Za-z0-9_-]+)\]\n?/;

export const BIO_CAP = 500;
export const NOTE_CAP = 2000;
export const GUIDE_BODY_CAP = 2000;
export const GUIDE_TITLE_CAP = 120;
export const CLIP_TITLE_CAP = 120;
export const MESSAGE_CAP = 2000;

export function capText(value: string, max: number): string {
  return value.trim().slice(0, max);
}

export function readProfileMeta(bio: string | null | undefined): {
  joinedAt?: number;
  tipAddress?: string;
  tippingEnabled: boolean;
  payouts?: User["payouts"];
  preferredPayout?: string;
  bio: string;
} {
  let text = bio ?? "";
  let joinedAt: number | undefined;
  let tipAddress: string | undefined;
  let disabled = false;
  let payouts: User["payouts"];
  let preferredPayout: string | undefined;
  for (let guard = 0; guard < 12; guard += 1) {
    const join = JOIN_MARK.exec(text);
    if (join) {
      const time = Number(join[1]);
      if (Number.isFinite(time)) joinedAt = time;
      text = text.slice(join[0].length);
      continue;
    }
    const wave = WAVE_MARK.exec(text);
    if (wave) {
      tipAddress = wave[1];
      text = text.slice(wave[0].length);
      continue;
    }
    const off = WAVE_OFF.exec(text);
    if (off) {
      disabled = true;
      text = text.slice(off[0].length);
      continue;
    }
    const pays = PAYS_MARK.exec(text);
    if (pays) {
      const book = decodePays(pays[1]);
      payouts = book.methods;
      preferredPayout = book.preferred;
      text = text.slice(pays[0].length);
      continue;
    }
    break;
  }
  return { joinedAt, tipAddress, tippingEnabled: Boolean(tipAddress) && !disabled, payouts, preferredPayout, bio: text };
}

export function writeProfileMeta(meta: {
  joinedAt?: number;
  tipAddress?: string;
  tippingEnabled: boolean;
  payouts?: User["payouts"];
  preferredPayout?: string;
  bio: string;
}): string {
  const lines: string[] = [];
  if (meta.joinedAt) lines.push(`[joined:${meta.joinedAt}]`);
  if (meta.tipAddress) lines.push(`[wave:${meta.tipAddress}]`);
  if (meta.tipAddress && !meta.tippingEnabled) lines.push("[waveoff]");
  if (meta.payouts?.length) lines.push(`[pays:${encodePays(meta.payouts, meta.preferredPayout || "bitcoin")}]`);
  const text = capText(meta.bio, BIO_CAP);
  if (text) lines.push(text);
  return lines.join("\n");
}

export interface ProfileColumns {
  bio?: string | null;
  tip_address?: string | null;
  tipping_enabled?: boolean | null;
  joined_at?: string | null;
  payouts?: unknown;
  preferred_payout?: string | null;
}

function columnPayouts(value: unknown): PayoutMethod[] | undefined {
  if (!Array.isArray(value) || value.length === 0) return undefined;
  const methods: PayoutMethod[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const row = item as { id?: unknown; kind?: unknown; label?: unknown; detail?: unknown };
    if (typeof row.id !== "string" || typeof row.kind !== "string" || typeof row.label !== "string" || typeof row.detail !== "string") continue;
    if (row.kind !== "venmo" && row.kind !== "cashapp" && row.kind !== "other") continue;
    methods.push({ id: row.id, kind: row.kind, label: row.label, detail: row.detail });
  }
  return methods.length ? methods : undefined;
}

/** Prefer a filled column. A null or empty column still reads the marks in bio. */
export function profileFromRow(row: ProfileColumns) {
  const marks = readProfileMeta(row.bio);
  const tipColumn = typeof row.tip_address === "string" && row.tip_address.trim() ? row.tip_address.trim() : undefined;
  const joinedMs = row.joined_at ? Date.parse(row.joined_at) : NaN;
  const payouts = columnPayouts(row.payouts);
  const preferred = typeof row.preferred_payout === "string" && row.preferred_payout.trim() ? row.preferred_payout.trim() : undefined;
  return {
    bio: marks.bio,
    tipAddress: tipColumn ?? marks.tipAddress,
    tippingEnabled: tipColumn ? Boolean(row.tipping_enabled) : marks.tippingEnabled,
    joinedAt: Number.isFinite(joinedMs) ? joinedMs : marks.joinedAt,
    payouts: payouts ?? marks.payouts,
    preferredPayout: preferred ?? marks.preferredPayout,
  };
}

const HYGIENE_COLUMNS = ["tip_address", "tipping_enabled", "joined_at", "payouts", "preferred_payout"];

/** Drop the column PostgREST named, or the new columns when the denial does not name one. */
export function profileColumnsAfterError(columns: string[], message: string): string[] | null {
  const named = columns.find(
    (column) => new RegExp(`\\b${column}\\b`, "i").test(message) && /column|schema cache|permission denied/i.test(message),
  );
  if (named) return columns.filter((column) => column !== named);
  if (/permission denied/i.test(message) && columns.some((column) => HYGIENE_COLUMNS.includes(column))) {
    return columns.filter((column) => !HYGIENE_COLUMNS.includes(column));
  }
  if (/permission denied/i.test(message) && columns.includes("solana_address")) {
    return columns.filter((column) => column !== "solana_address");
  }
  return null;
}
