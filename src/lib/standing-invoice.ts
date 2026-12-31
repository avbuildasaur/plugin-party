import { payableInvoice } from "./bolt11.ts";
import { accountWalletFromRow, type AccountWalletRecord } from "./account-wallet.ts";
import { usdFromSats } from "./btc-rate.ts";
import { invoiceSignatureOk } from "./pay-key.ts";
import { supabase } from "./supabase.ts";

export const TIP_MIN_SAT = 100;
export const TIP_MAX_SAT = 50_000;
export const STANDING_USD = [1, 2, 5] as const;
export const REQUEST_WINDOW_MS = 10 * 60 * 1000;
export const REFRESH_WITHIN_MS = 60 * 60 * 1000;

export type StandingRow = {
  id: string;
  amountSat: number;
  expiresAtMs: number;
  consumed: boolean;
  invoice?: string;
  signature?: string | null;
};

export type BountyWork = {
  jobId: string;
  threadId: string;
  amountSat: number;
};

export function dollarsText(sats: number, usdPerBtc: number): string {
  const dollars = usdFromSats(sats, usdPerBtc);
  return dollars.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** Reject before any invoice exists. The sentence is in dollars, not sats. */
export function amountRefusal(sats: number, usdPerBtc: number): string | null {
  if (!Number.isSafeInteger(sats) || sats <= 0) return "Enter an amount in dollars. Nothing was requested.";
  if (sats < TIP_MIN_SAT) return `That's under ${dollarsText(TIP_MIN_SAT, usdPerBtc)}. Nothing was requested.`;
  if (sats > TIP_MAX_SAT) return `That's over ${dollarsText(TIP_MAX_SAT, usdPerBtc)}. Nothing was requested.`;
  return null;
}

export function dollarsToSats(raw: string, usdPerBtc: number): number | null {
  const text = raw.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return null;
  const dollars = Number(text);
  if (!Number.isFinite(dollars) || dollars <= 0 || !Number.isFinite(usdPerBtc) || usdPerBtc <= 0) return null;
  const sats = Math.round((dollars / usdPerBtc) * 100_000_000);
  if (!Number.isSafeInteger(sats) || sats <= 0) return null;
  return sats;
}

/** $1, $2, and $5, skipping any conversion outside 100 to 50,000 sats. */
export function standingSats(usdPerBtc: number): number[] {
  const amounts: number[] = [];
  for (const dollars of STANDING_USD) {
    const sats = dollarsToSats(String(dollars), usdPerBtc);
    if (sats !== null && amountRefusal(sats, usdPerBtc) === null) amounts.push(sats);
  }
  return amounts;
}

export function invoiceNeedsRefresh(expiresAtMs: number, nowMs: number): boolean {
  return expiresAtMs - nowMs <= REFRESH_WITHIN_MS;
}

export function liveForAmount(rows: StandingRow[], amountSat: number, nowMs: number): StandingRow | null {
  const live = rows.filter((row) => !row.consumed && row.amountSat === amountSat && row.expiresAtMs > nowMs);
  if (!live.length) return null;
  return live.sort((a, b) => b.expiresAtMs - a.expiresAtMs)[0] ?? null;
}

/** The poster can send the bounty only after the job is marked complete, and only inside the wallet cap. */
export function bountyPayable(job: { completed?: boolean; bountySent?: boolean; assigneeId?: string; bountySats: number }): boolean {
  return Boolean(job.completed && job.assigneeId && !job.bountySent && job.bountySats >= TIP_MIN_SAT && job.bountySats <= TIP_MAX_SAT);
}

export function bountyWork(
  userId: string,
  jobs: { id: string; assigneeId?: string; status: string; bountySats: number }[],
  threads: { id: string; jobId: string; workerId: string; status: string }[],
): BountyWork[] {
  const work: BountyWork[] = [];
  for (const job of jobs) {
    if (job.assigneeId !== userId || job.status !== "filled") continue;
    if (job.bountySats < TIP_MIN_SAT || job.bountySats > TIP_MAX_SAT) continue;
    const thread = threads.find((item) => item.jobId === job.id && item.workerId === userId && item.status === "accepted");
    if (!thread) continue;
    work.push({ jobId: job.id, threadId: thread.id, amountSat: job.bountySats });
  }
  return work;
}

export function paymentError(error: unknown): string {
  const text = error instanceof Error ? error.message : "";
  if (!text || /lnbc|mnemonic|\bseed\b/i.test(text)) return "The payment did not finish. Check My Wallet before trying again.";
  return text.slice(0, 240);
}

function missingTable(message: string): boolean {
  return /schema cache|does not exist|relation|function/i.test(message);
}

function quoteName(value: string): string {
  const clean = value.replace(/[%_"(),]/g, "").trim();
  if (!clean) return "";
  return /[^A-Za-z0-9_-]/.test(clean) ? `"${clean}"` : clean;
}

export async function lookupProfileByName(name: string): Promise<{ id: string; name: string } | null> {
  const clean = name.trim();
  if (clean.length < 2 || clean.length > 32) return null;
  const filter = quoteName(clean);
  if (!filter) return null;
  const key = clean.toLowerCase();
  const first = await supabase.from("profiles").select("id, name, username").or(`name.ilike.${filter},username.ilike.${filter}`).limit(8);
  let rows = (first.data ?? []) as { id: string; name: string | null; username?: string | null }[];
  if (first.error && /username/i.test(first.error.message)) {
    const second = await supabase.from("profiles").select("id, name").or(`name.ilike.${filter}`).limit(8);
    rows = (second.data ?? []) as { id: string; name: string | null }[];
  } else if (first.error) {
    return null;
  }
  const matches = rows.filter((row) => (row.username ?? "").trim().toLowerCase() === key || (row.name ?? "").trim().toLowerCase() === key);
  if (matches.length !== 1) return null;
  const found = matches[0]!;
  return { id: found.id, name: (found.username || found.name || clean).trim() };
}

export async function listOwnStanding(): Promise<StandingRow[]> {
  const { data, error } = await supabase.from("standing_invoices").select("id, amount_sat, expires_at, consumed, invoice, invoice_sig");
  if (error) return [];
  return ((data ?? []) as { id: string; amount_sat: number; expires_at: string; consumed: boolean; invoice?: string; invoice_sig?: string | null }[]).map((row) => ({
    id: row.id,
    amountSat: row.amount_sat,
    expiresAtMs: Date.parse(row.expires_at),
    consumed: row.consumed,
    invoice: row.invoice,
    signature: row.invoice_sig,
  }));
}

export async function replaceStanding(idToDrop: string[], row: { userId: string; amountSat: number; invoice: string; expiresAtMs: number; signature: string }): Promise<boolean> {
  if (idToDrop.length) await supabase.from("standing_invoices").delete().in("id", idToDrop);
  const { error } = await supabase.from("standing_invoices").insert({
    user_id: row.userId,
    amount_sat: row.amountSat,
    invoice: row.invoice,
    invoice_sig: row.signature,
    expires_at: new Date(row.expiresAtMs).toISOString(),
  });
  return !error;
}

function peekedInvoice(data: unknown): { invoice: string; sig: string } | null {
  const row = typeof data === "string" ? safePeek(data) : data;
  if (!row || typeof row !== "object") return null;
  const invoice = "invoice" in row ? row.invoice : null;
  const sig = "sig" in row ? row.sig : null;
  if (typeof invoice !== "string" || !invoice.startsWith("lnbc") || typeof sig !== "string" || !/^[0-9a-f]{128}$/.test(sig)) return null;
  return { invoice, sig };
}

function safePeek(raw: string): { invoice: string; sig: string } | null {
  try {
    return JSON.parse(raw) as { invoice: string; sig: string };
  } catch {
    return null;
  }
}

export async function peekStanding(userId: string, amountSat: number): Promise<{ invoice: string; sig: string } | { missing: true } | null> {
  const { data, error } = await supabase.rpc("peek_standing_invoice", { p_user: userId, p_amount: amountSat });
  if (error) return missingTable(error.message) ? { missing: true } : null;
  return peekedInvoice(data);
}

export async function standingHoldOpen(userId: string, amountSat: number, invoice: string): Promise<boolean> {
  const { data, error } = await supabase.rpc("standing_hold_open", { p_user: userId, p_amount: amountSat, p_invoice: invoice });
  return !error && data === true;
}

/** The recipient's wallet retires an invoice it was paid. Anyone else is refused by the database. */
export async function claimStanding(userId: string, amountSat: number, invoice: string): Promise<boolean> {
  const { data, error } = await supabase.rpc("claim_standing_invoice", { p_user: userId, p_amount: amountSat, p_invoice: invoice });
  return !error && data === true;
}

export async function publishPayKey(publicKey: string): Promise<boolean> {
  const { data, error } = await supabase.rpc("set_pay_pubkey", { p_key: publicKey });
  return !error && data === true;
}

export async function readPayPubkey(userId: string): Promise<string | null> {
  const { data, error } = await supabase.from("profiles").select("pay_pubkey").eq("id", userId).maybeSingle();
  if (error || !data) return null;
  const key = (data as { pay_pubkey?: string | null }).pay_pubkey;
  return typeof key === "string" && /^[0-9a-f]{64}$/.test(key) ? key : null;
}

/** Whether this account already has a wallet. The seed is not read, because it is not stored. */
export async function readAccountWallet(userId: string): Promise<AccountWalletRecord> {
  const full = await supabase.from("profiles").select("tip_address, pay_pubkey, has_wallet").eq("id", userId).maybeSingle();
  if (!full.error) return accountWalletFromRow(full.data as { tip_address?: string | null; pay_pubkey?: string | null; has_wallet?: boolean | null });
  if (!/column|schema cache/i.test(full.error.message ?? "")) return { known: false, address: "" };
  const bare = await supabase.from("profiles").select("tip_address, pay_pubkey").eq("id", userId).maybeSingle();
  if (bare.error || !bare.data) return { known: false, address: "" };
  return accountWalletFromRow(bare.data as { tip_address?: string | null; pay_pubkey?: string | null });
}

/** Remember that the account has a wallet. Nothing about the seed is written. */
export async function markAccountWallet(userId: string): Promise<void> {
  const { error } = await supabase.from("profiles").update({ has_wallet: true }).eq("id", userId);
  if (error && !/column|schema cache/i.test(error.message ?? "")) return;
}

export async function createTipRequest(recipientId: string, amountSat: number, now = Date.now()): Promise<{ id: string } | { missing: true } | null> {
  const { data, error } = await supabase
    .from("tip_requests")
    .insert({
      recipient_id: recipientId,
      amount_sat: amountSat,
      status: "waiting",
      expires_at: new Date(now + REQUEST_WINDOW_MS).toISOString(),
    })
    .select("id")
    .single();
  if (error) return missingTable(error.message) ? { missing: true } : null;
  const id = (data as { id?: string } | null)?.id;
  return id ? { id } : null;
}

export type TipRequestRow = {
  id: string;
  amountSat: number;
  status: string;
  invoice: string | null;
  signature: string | null;
  expiresAtMs: number;
};

export async function readTipRequest(id: string): Promise<TipRequestRow | null> {
  const { data, error } = await supabase.from("tip_requests").select("id, amount_sat, status, invoice, invoice_sig, expires_at").eq("id", id).maybeSingle();
  if (error || !data) return null;
  const row = data as { id: string; amount_sat: number; status: string; invoice: string | null; invoice_sig: string | null; expires_at: string };
  return { id: row.id, amountSat: row.amount_sat, status: row.status, invoice: row.invoice, signature: row.invoice_sig, expiresAtMs: Date.parse(row.expires_at) };
}

export async function listWaitingRequests(userId: string): Promise<TipRequestRow[]> {
  const { data, error } = await supabase
    .from("tip_requests")
    .select("id, amount_sat, status, invoice, expires_at")
    .eq("recipient_id", userId)
    .eq("status", "waiting")
    .gt("expires_at", new Date().toISOString());
  if (error) return [];
  return ((data ?? []) as { id: string; amount_sat: number; status: string; invoice: string | null; expires_at: string }[]).map((row) => ({
    id: row.id,
    amountSat: row.amount_sat,
    status: row.status,
    invoice: row.invoice,
    signature: null,
    expiresAtMs: Date.parse(row.expires_at),
  }));
}

export async function readyTipRequest(id: string, invoice: string, signature: string): Promise<boolean> {
  const { data, error } = await supabase.from("tip_requests").update({ status: "invoice_ready", invoice, invoice_sig: signature }).eq("id", id).eq("status", "waiting").select("id");
  return !error && Array.isArray(data) && data.length === 1;
}

export async function markTipRequest(id: string, status: "paid" | "expired"): Promise<boolean> {
  const { data, error } = await supabase.from("tip_requests").update({ status }).eq("id", id).select("id");
  return !error && Array.isArray(data) && data.length === 1;
}

export async function peekBounty(jobId: string, amountSat: number): Promise<{ invoice: string; sig: string } | { missing: true } | null> {
  const { data, error } = await supabase.rpc("peek_bounty_invoice", { p_job: jobId, p_amount: amountSat });
  if (error) return missingTable(error.message) ? { missing: true } : null;
  return peekedInvoice(data);
}

export async function claimBounty(jobId: string, amountSat: number, invoice: string): Promise<boolean> {
  const { data, error } = await supabase.rpc("claim_bounty_invoice", { p_job: jobId, p_amount: amountSat, p_invoice: invoice });
  return !error && data === true;
}

export type OpenBounty = { id: string; threadId: string; amountSat: number; expiresAtMs: number; signature: string | null };

export async function listOwnBounties(): Promise<OpenBounty[]> {
  const { data, error } = await supabase.from("bounty_invoices").select("id, thread_id, amount_sat, expires_at, consumed, invoice_sig").eq("consumed", false);
  if (error) return [];
  return ((data ?? []) as { id: string; thread_id: string; amount_sat: number; expires_at: string; invoice_sig?: string | null }[]).map((row) => ({
    id: row.id,
    threadId: row.thread_id,
    amountSat: row.amount_sat,
    expiresAtMs: Date.parse(row.expires_at),
    signature: row.invoice_sig ?? null,
  }));
}

export async function replaceBounty(idToDrop: string[], row: { workerId: string; jobId: string; threadId: string; amountSat: number; invoice: string; expiresAtMs: number; signature: string }): Promise<boolean> {
  if (idToDrop.length) await supabase.from("bounty_invoices").delete().in("id", idToDrop);
  const { error } = await supabase.from("bounty_invoices").insert({
    worker_id: row.workerId,
    job_id: row.jobId,
    thread_id: row.threadId,
    amount_sat: row.amountSat,
    invoice: row.invoice,
    invoice_sig: row.signature,
    expires_at: new Date(row.expiresAtMs).toISOString(),
  });
  return !error;
}

export function checkedInvoice(raw: string, amountSat: number, nowMs: number): string | null {
  return payableInvoice(raw, amountSat, nowMs)?.invoice ?? null;
}

/** An invoice this sender may pay: exact amount, unexpired, and signed by that account's pinned key. */
export async function signedInvoice(raw: string, amountSat: number, nowMs: number, publicKey: string, signature: string) {
  const checked = payableInvoice(raw, amountSat, nowMs);
  if (!checked || !(await invoiceSignatureOk(checked.invoice, publicKey, signature))) return null;
  return checked;
}

/** The invoice string once the wallet has actually been paid. Pending and failed rows do not count. */
export function paidInvoice(entry: { status?: string; request?: { lightningInvoice?: string } | null }): string | null {
  const invoice = entry.request?.lightningInvoice?.replace(/\s+/g, "").toLowerCase() ?? "";
  if (entry.status !== "complete" || !invoice.startsWith("lnbc")) return null;
  return invoice;
}
