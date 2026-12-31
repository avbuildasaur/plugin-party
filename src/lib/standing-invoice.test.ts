import assert from "node:assert/strict";
import test from "node:test";
import { amountRefusal, bountyPayable, bountyWork, dollarsToSats, invoiceNeedsRefresh, liveForAmount, paidInvoice, standingSats } from "./standing-invoice.ts";

const RATE = 49_300;

test("a dollar amount becomes sats, and the floors are said in dollars", () => {
  assert.equal(dollarsToSats("1", RATE), Math.round((1 / RATE) * 1e8));
  assert.equal(dollarsToSats("1.5", RATE), Math.round((1.5 / RATE) * 1e8));
  assert.equal(dollarsToSats("0", RATE), null);
  assert.equal(dollarsToSats("1.234", RATE), null);
  const under = amountRefusal(99, RATE);
  assert.match(under ?? "", /^That's under \$/);
  assert.doesNotMatch(under ?? "", /sat/i);
  const over = amountRefusal(50_001, RATE);
  assert.match(over ?? "", /^That's over \$/);
  assert.equal(amountRefusal(2_000, RATE), null);
});

test("standing amounts keep $1, $2, and $5 only while they fit", () => {
  const amounts = standingSats(RATE);
  assert.equal(amounts.length, 3);
  assert.ok(amounts.every((sats) => sats >= 100 && sats <= 50_000));
  assert.deepEqual(standingSats(20_000_000), []);
});

test("a live invoice refreshes inside an hour and a fresh one is kept", () => {
  const now = 1_000_000;
  const rows = [
    { id: "old", amountSat: 2000, expiresAtMs: now + 30 * 60 * 1000, consumed: false },
    { id: "fresh", amountSat: 4000, expiresAtMs: now + 2 * 60 * 60 * 1000, consumed: false },
    { id: "used", amountSat: 4000, expiresAtMs: now + 3 * 60 * 60 * 1000, consumed: true },
  ];
  assert.equal(liveForAmount(rows, 2000, now)?.id, "old");
  assert.equal(invoiceNeedsRefresh(now + 30 * 60 * 1000, now), true);
  assert.equal(invoiceNeedsRefresh(now + 2 * 60 * 60 * 1000, now), false);
  assert.equal(liveForAmount(rows, 4000, now)?.id, "fresh");
});

test("a bounty can be paid only after it is complete and inside the cap", () => {
  const job = { completed: true, bountySent: false, assigneeId: "worker", bountySats: 2000 };
  assert.equal(bountyPayable(job), true);
  assert.equal(bountyPayable({ ...job, completed: false }), false);
  assert.equal(bountyPayable({ ...job, bountySent: true }), false);
  assert.equal(bountyPayable({ ...job, assigneeId: undefined }), false);
  assert.equal(bountyPayable({ ...job, bountySats: 50_001 }), false);
});

test("only an accepted in-range bounty is prepared", () => {
  const jobs = [
    { id: "ok", assigneeId: "me", status: "filled", bountySats: 4_000 },
    { id: "big", assigneeId: "me", status: "filled", bountySats: 80_000 },
    { id: "open", assigneeId: "me", status: "open", bountySats: 4_000 },
    { id: "other", assigneeId: "them", status: "filled", bountySats: 4_000 },
  ];
  const threads = [
    { id: "thread-ok", jobId: "ok", workerId: "me", status: "accepted" },
    { id: "thread-big", jobId: "big", workerId: "me", status: "accepted" },
    { id: "thread-wait", jobId: "ok", workerId: "me", status: "open" },
  ];
  assert.deepEqual(bountyWork("me", jobs, threads), [{ jobId: "ok", threadId: "thread-ok", amountSat: 4_000 }]);
});

test("a paid invoice is recognized only after it completes", () => {
  assert.equal(paidInvoice({ status: "complete", request: { lightningInvoice: "lnbc1example" } }), "lnbc1example");
  assert.equal(paidInvoice({ status: "pending", request: { lightningInvoice: "lnbc1example" } }), null);
  assert.equal(paidInvoice({ status: "complete", request: { lightningInvoice: "lntb1example" } }), null);
  assert.equal(paidInvoice({ status: "complete" }), null);
});
