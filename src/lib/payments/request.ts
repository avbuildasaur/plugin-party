import { MAX_NEW_PER_PAYER_HOUR, MAX_OPEN_PER_PAYEE, MAX_PER_PAYEE_30D, MAX_UNPAID_PER_PAIR_HOUR, MIN_SAT, PRICE_DRIFT, REUSE_MIN_LEFT_MS, TIP_SLOWDOWN_AT, amountAgrees, withinSendLimits } from "./money.ts";

export type PayKind = "tip" | "direct" | "job";

export type RequestFacts = {
  callerId: string;
  payeeId: string;
  kind: PayKind;
  usdCents: number;
  amountSat: number;
  usdPerBtc: number;
  callerAllowed: boolean;
  payeeAllowed: boolean;
  payeeOnline: boolean;
  jarEnabled: boolean;
  jarCents: number;
  legacySat: number | null;
  openUnpaid: number;
  invoices30d: number;
  payerNewThisHour: number;
  pairUnpaidThisHour: number;
  sameKey: boolean;
  reusable: { leftMs: number; drift: number } | null;
};

export type RequestDecision =
  | { ok: true; action: "same" | "reuse" | "create" }
  | { ok: false; code: "not_allowed" | "self" | "payee_away" | "amount" | "jar" | "budget" | "price" };

export function decideRequest(facts: RequestFacts, now = Date.now()): RequestDecision {
  void now;
  if (!facts.callerAllowed || !facts.payeeAllowed || facts.callerId === facts.payeeId) {
    return { ok: false, code: facts.callerId === facts.payeeId ? "self" : "not_allowed" };
  }
  if (facts.sameKey) return { ok: true, action: "same" };
  if (facts.kind === "tip" && (!facts.jarEnabled || facts.usdCents !== facts.jarCents)) return { ok: false, code: "jar" };
  if (facts.legacySat !== null) {
    if (facts.amountSat !== facts.legacySat) return { ok: false, code: "amount" };
  } else if (!withinSendLimits(facts.amountSat) || !amountAgrees(facts.usdCents, facts.amountSat, facts.usdPerBtc)) {
    return { ok: false, code: facts.amountSat < MIN_SAT || facts.amountSat > 50_000 ? "amount" : "price" };
  }
  if (facts.reusable && facts.reusable.leftMs >= REUSE_MIN_LEFT_MS && facts.reusable.drift <= PRICE_DRIFT) {
    return { ok: true, action: "reuse" };
  }
  if (!facts.payeeOnline) return { ok: false, code: "payee_away" };
  const openCap = facts.kind === "job" ? MAX_OPEN_PER_PAYEE : MAX_OPEN_PER_PAYEE - 2;
  if (facts.openUnpaid >= openCap) return { ok: false, code: "budget" };
  if (facts.invoices30d >= MAX_PER_PAYEE_30D) return { ok: false, code: "budget" };
  if (facts.invoices30d >= TIP_SLOWDOWN_AT && facts.kind !== "job") return { ok: false, code: "budget" };
  if (facts.kind !== "job" && facts.payerNewThisHour >= MAX_NEW_PER_PAYER_HOUR) return { ok: false, code: "budget" };
  if (facts.kind !== "job" && facts.pairUnpaidThisHour >= MAX_UNPAID_PER_PAIR_HOUR) return { ok: false, code: "budget" };
  return { ok: true, action: "create" };
}
