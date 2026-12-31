import assert from "node:assert/strict";
import test from "node:test";
import { decideAnswer } from "./answer.ts";
import { paymentSentence, sentenceIsPlain } from "./copy.ts";
import { canMove } from "./machine.ts";
import { satsForCents } from "./money.ts";
import { decideRequest, type RequestFacts } from "./request.ts";
import { closeFromActivity, paymentIdFromNote, settleOutcome } from "./close.ts";
import { shouldRemindTip } from "./remind.ts";
import { payLink } from "./wallet-link.ts";

const RATE = 50_800;

function facts(patch: Partial<RequestFacts> = {}): RequestFacts {
  const cents = 100;
  return {
    callerId: "payer",
    payeeId: "payee",
    kind: "tip",
    usdCents: cents,
    amountSat: satsForCents(cents, RATE) ?? 0,
    usdPerBtc: RATE,
    callerAllowed: true,
    payeeAllowed: true,
    payeeOnline: true,
    jarEnabled: true,
    jarCents: cents,
    legacySat: null,
    openUnpaid: 0,
    invoices30d: 0,
    payerNewThisHour: 0,
    pairUnpaidThisHour: 0,
    sameKey: false,
    reusable: null,
    ...patch,
  };
}

test("a dollar becomes sats only when the price is real", () => {
  assert.equal(satsForCents(100, RATE), Math.round((1 / RATE) * 1e8));
  assert.equal(satsForCents(0, RATE), null);
  assert.equal(satsForCents(100, 0), null);
});

test("a click creates one request, and the same click returns the same one", () => {
  assert.deepEqual(decideRequest(facts()), { ok: true, action: "create" });
  assert.deepEqual(decideRequest(facts({ sameKey: true })), { ok: true, action: "same" });
  assert.deepEqual(decideRequest(facts({ reusable: { leftMs: 20 * 60 * 1000, drift: 0.01 } })), { ok: true, action: "reuse" });
});

test("nothing is created when the other person is away or the jar does not match", () => {
  assert.deepEqual(decideRequest(facts({ payeeOnline: false })), { ok: false, code: "payee_away" });
  assert.deepEqual(decideRequest(facts({ jarCents: 200 })), { ok: false, code: "jar" });
  assert.deepEqual(decideRequest(facts({ callerId: "payee" })), { ok: false, code: "self" });
});

test("the budget stops a flood and still leaves room to pay a job", () => {
  assert.equal((decideRequest(facts({ openUnpaid: 6 })) as { code?: string }).code, "budget");
  assert.equal(decideRequest(facts({ kind: "job", openUnpaid: 6, jarEnabled: false })).ok, true);
  assert.equal((decideRequest(facts({ payerNewThisHour: 10 })) as { code?: string }).code, "budget");
  assert.equal(decideRequest(facts({ kind: "job", payerNewThisHour: 10, jarEnabled: false })).ok, true);
});

test("the recipient refuses a tampered amount and reuses an answer it already made", () => {
  const base = {
    kind: "tip" as const,
    amountSat: satsForCents(100, RATE) ?? 0,
    usdCents: 100,
    usdPerBtc: RATE,
    jarEnabled: true,
    jarCents: 100,
    isWorker: false,
    legacySat: null,
    openUnpaid: 0,
    invoices30d: 0,
    knownInvoice: null,
  };
  assert.deepEqual(decideAnswer(base), { ok: true, reuse: false });
  assert.deepEqual(decideAnswer({ ...base, knownInvoice: "lnbc1" }), { ok: true, reuse: true });
  assert.equal(decideAnswer({ ...base, amountSat: base.amountSat + 500 }).ok, false);
  assert.deepEqual(decideAnswer({ ...base, kind: "job", isWorker: false }), { ok: false, code: "job" });
});

test("an unclear payment can be marked refunded", () => {
  assert.equal(canMove("unknown", "refunded"), true);
  assert.equal(canMove("unknown", "declined"), false);
});

test("a tip reminder is sent once, then not again for six hours", () => {
  assert.equal(shouldRemindTip(null, 1_000), true);
  assert.equal(shouldRemindTip(1_000, 1_000 + 60_000), false);
  assert.equal(shouldRemindTip(1_000, 1_000 + 6 * 60 * 60 * 1000), true);
});

test("a wallet link cannot choose the amount", () => {
  const id = "123e4567-e89b-12d3-a456-426614174000";
  assert.deepEqual(payLink(`?tip=${id}&name=Dave&sats=50000&usd=%2425`), { requestId: null, jobId: null });
  assert.deepEqual(payLink(`?request=${id}`), { requestId: id, jobId: null });
  assert.equal(paymentIdFromNote(`pp:${id}`), id);
});

test("the wallet settles with proof and confirms a completed receive without it", () => {
  const payment = { id: "123e4567-e89b-12d3-a456-426614174000", paymentHash: "ab".repeat(32) };
  assert.equal(
    closeFromActivity({ status: "complete", kind: "send", note: `pp:${payment.id}`, progress: { preimage: "cd".repeat(32) } }, payment, "payer"),
    "settle",
  );
  assert.equal(closeFromActivity({ status: "complete", kind: "receive", note: `pp:${payment.id}` }, payment, "payee"), "confirm");
  assert.equal(closeFromActivity({ status: "complete", kind: "receive", note: `pp:${payment.id}` }, payment, "payer"), null);
  assert.equal(settleOutcome("sending", false), "settled");
  assert.equal(settleOutcome("sending", true), "duplicate");
  assert.equal(settleOutcome("declined", false), "refuse");
});

test("a producer never sees the rail", () => {
  for (const code of ["payee_away", "budget", "amount", "jar", "paid", "pending", "failed", "price"]) {
    const line = paymentSentence(code, "Dave");
    assert.equal(sentenceIsPlain(line), true, line);
  }
});
