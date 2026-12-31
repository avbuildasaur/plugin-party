import { PRICE_DRIFT, amountAgrees, withinSendLimits } from "./money.ts";
import type { PayKind } from "./request.ts";

export type AnswerFacts = {
  kind: PayKind;
  amountSat: number;
  usdCents: number;
  usdPerBtc: number;
  jarEnabled: boolean;
  jarCents: number;
  isWorker: boolean;
  legacySat: number | null;
  openUnpaid: number;
  invoices30d: number;
  knownInvoice: string | null;
};

export type AnswerDecision = { ok: true; reuse: boolean } | { ok: false; code: "amount" | "jar" | "job" | "price" | "budget" };

/** The recipient checks the request again. The server row is not trusted. */
export function decideAnswer(facts: AnswerFacts): AnswerDecision {
  if (facts.legacySat !== null) {
    if (facts.amountSat !== facts.legacySat) return { ok: false, code: "amount" };
  } else if (!withinSendLimits(facts.amountSat)) {
    return { ok: false, code: "amount" };
  } else if (!amountAgrees(facts.usdCents, facts.amountSat, facts.usdPerBtc, PRICE_DRIFT)) {
    return { ok: false, code: "price" };
  }
  if (facts.kind === "tip" && (!facts.jarEnabled || facts.usdCents !== facts.jarCents)) return { ok: false, code: "jar" };
  if (facts.kind === "job" && !facts.isWorker) return { ok: false, code: "job" };
  if (facts.openUnpaid >= 8 || facts.invoices30d >= 600) return { ok: false, code: "budget" };
  if (facts.invoices30d >= 450 && facts.kind !== "job") return { ok: false, code: "budget" };
  return { ok: true, reuse: Boolean(facts.knownInvoice) };
}
