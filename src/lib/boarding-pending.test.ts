import assert from "node:assert/strict";
import test from "node:test";
import { boardingAddressesInText, pendingFromAddressStats } from "./boarding-pending.ts";

test("counts a mempool payment and confirmed coins still on the address", () => {
  assert.deepEqual(
    pendingFromAddressStats({
      mempool_stats: { funded_txo_sum: 21000, spent_txo_sum: 1000 },
      chain_stats: { funded_txo_sum: 501, spent_txo_sum: 0 },
    }),
    { incomingSat: 21000, outgoingSat: 1000, confirmedUnspentSat: 501 },
  );
  assert.deepEqual(
    pendingFromAddressStats({
      mempool_stats: { funded_txo_sum: 0, spent_txo_sum: 0 },
      chain_stats: { funded_txo_sum: 501, spent_txo_sum: 501 },
    }),
    { incomingSat: 0, outgoingSat: 0, confirmedUnspentSat: 0 },
  );
});

test("reads a boarding address out of a deposit record", () => {
  const text = JSON.stringify({
    kind: "deposit",
    request: { type: "onchain", onchainAddress: "bc1phrhjzwrgmprzm3jrlssawkszajcvcgwskdgmfeypksrfsxt40rcq4wgh78" },
    note: "sender change bc1qsz93ge77hz4f2hen06d9zxrgqdcvuk9xfayfcf is not ours",
  });
  assert.deepEqual(boardingAddressesInText(text), ["bc1phrhjzwrgmprzm3jrlssawkszajcvcgwskdgmfeypksrfsxt40rcq4wgh78"]);
});

test("ignores a body that is not an address summary", () => {
  assert.deepEqual(pendingFromAddressStats(null), { incomingSat: 0, outgoingSat: 0, confirmedUnspentSat: 0 });
  assert.deepEqual(pendingFromAddressStats("nope"), { incomingSat: 0, outgoingSat: 0, confirmedUnspentSat: 0 });
});
