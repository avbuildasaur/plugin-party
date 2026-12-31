import { supabase } from "@/lib/supabase";

function missing(message: string | undefined): boolean {
  return /schema cache|does not exist|Could not find/i.test(message ?? "");
}

export async function fulfillPayment(id: string, invoice: string, hash: string, expiresAtMs: number, signature: string): Promise<boolean> {
  const { error } = await supabase.rpc("fulfill_payment", {
    p_id: id,
    p_invoice: invoice,
    p_hash: hash,
    p_expires: new Date(expiresAtMs).toISOString(),
    p_signature: signature,
  });
  if (error) return false;
  return true;
}

export async function confirmReceived(id: string): Promise<boolean> {
  const { error } = await supabase.rpc("confirm_received", { p_id: id });
  return !error;
}

export async function settlePayment(id: string, preimage: string): Promise<boolean> {
  const { error } = await supabase.rpc("settle_payment", { p_id: id, p_preimage: preimage });
  return !error;
}

export async function notePayWaiting(payeeId: string): Promise<void> {
  const { error } = await supabase.rpc("note_pay_waiting", { p_payee: payeeId });
  if (error && !missing(error.message)) return;
}

export type OpenPayment = {
  id: string;
  state: string;
  amountSat: number;
  paymentHash: string | null;
  role: "payer" | "payee";
};

export async function openPayments(userId: string): Promise<OpenPayment[]> {
  const { data, error } = await supabase
    .from("payments")
    .select("id, state, amount_sat, payment_hash, payer_id, payee_id")
    .or(`payer_id.eq.${userId},payee_id.eq.${userId}`)
    .in("state", ["requested", "invoiced", "sending", "pending", "unknown", "cancelled", "failed"]);
  if (error || !Array.isArray(data)) return [];
  return data.flatMap((row) => {
    const item = row as { id?: string; state?: string; amount_sat?: number; payment_hash?: string | null; payer_id?: string; payee_id?: string };
    if (!item.id || !item.state || !Number.isSafeInteger(item.amount_sat)) return [];
    const role = item.payee_id === userId ? "payee" : item.payer_id === userId ? "payer" : null;
    if (!role) return [];
    return [{ id: item.id, state: item.state, amountSat: item.amount_sat!, paymentHash: item.payment_hash ?? null, role }];
  });
}
