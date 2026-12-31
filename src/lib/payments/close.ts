import { canSettle, type PaymentState } from "./machine.ts";

const PREIMAGE = /^[0-9a-f]{64}$/i;
const PAYMENT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function paymentMemo(id: string): string {
  return `pp:${id}`;
}

export function paymentIdFromNote(note: string | null | undefined): string | null {
  const match = /^pp:([0-9a-f-]{36})$/i.exec(note?.trim() ?? "");
  return match && PAYMENT_ID.test(match[1] ?? "") ? match[1]! : null;
}

export type CloseAction = "settle" | "confirm";

/** What the open wallet should tell the database after a completed activity row. */
export function closeFromActivity(
  entry: {
    kind?: string;
    status?: string;
    note?: string;
    progress?: { preimage?: string; paymentHash?: string } | null;
    request?: { paymentHash?: string } | null;
  },
  payment: { id: string; paymentHash: string | null },
  role: "payer" | "payee",
): CloseAction | null {
  if (entry.status !== "complete") return null;
  const noted = paymentIdFromNote(entry.note);
  const hash = (entry.progress?.paymentHash || entry.request?.paymentHash || "").toLowerCase();
  const expected = payment.paymentHash?.toLowerCase() ?? "";
  const same = noted === payment.id || (expected.length === 64 && hash === expected);
  if (!same) return null;
  const preimage = entry.progress?.preimage?.trim().toLowerCase() ?? "";
  if (PREIMAGE.test(preimage)) return "settle";
  if (role === "payee" && entry.kind === "receive") return "confirm";
  return null;
}

/** A second live payment for the same job is recorded, not paid again. */
export function settleOutcome(state: PaymentState, otherJobLive: boolean): "settled" | "duplicate" | "refuse" {
  if (state === "settled" || state === "duplicate") return state === "duplicate" ? "duplicate" : "settled";
  if (!canSettle(state)) return "refuse";
  return otherJobLive ? "duplicate" : "settled";
}
