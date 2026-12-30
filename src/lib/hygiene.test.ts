import assert from "node:assert/strict";
import test from "node:test";
import { BTC_USD_FALLBACK, readBtcUsd, rememberBtcUsd, satsFromUsdAt, testingResetBtcRate, usdFromSats, usdRateIsApproximate } from "./btc-rate.ts";
import { BIO_CAP, capText, profileColumnsAfterError, profileFromRow, readProfileMeta, writeProfileMeta } from "./profile-meta.ts";
import { SAVE_FAILED, isTransportError, producerSaveError } from "./save-error.ts";
import { encodePays } from "./payouts.ts";
import { mergePendingPosts } from "./pending-posts.ts";

test("an old bio mark still shows the tip address when the column is empty", () => {
  const bio = writeProfileMeta({
    joinedAt: 1_700_000_000_000,
    tipAddress: "bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4",
    tippingEnabled: true,
    bio: "makes beats",
  });
  const fromMarks = profileFromRow({ bio, tip_address: null, tipping_enabled: false, payouts: [] });
  assert.equal(fromMarks.tipAddress, "bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4");
  assert.equal(fromMarks.tippingEnabled, true);
  assert.equal(fromMarks.bio, "makes beats");
});

test("a filled column wins, and a bio save does not drop the tip address", () => {
  const bio = writeProfileMeta({
    tipAddress: "bc1qold",
    tippingEnabled: true,
    payouts: [{ id: "venmo1", kind: "venmo", label: "Venmo", detail: "ava" }],
    preferredPayout: "venmo1",
    bio: "old",
  });
  const row = profileFromRow({
    bio,
    tip_address: "bc1qnewaddress000000000000000000000000",
    tipping_enabled: true,
    payouts: [{ id: "cash1", kind: "cashapp", label: "Cash App", detail: "ava" }],
    preferred_payout: "cash1",
  });
  assert.equal(row.tipAddress?.startsWith("bc1qnew"), true);
  assert.equal(row.payouts?.[0]?.kind, "cashapp");
  const saved = writeProfileMeta({ ...row, bio: "new bio" });
  const again = readProfileMeta(saved);
  assert.equal(again.tipAddress, row.tipAddress);
  assert.equal(again.payouts?.[0]?.kind, "cashapp");
  assert.equal(again.bio, "new bio");
});

test("two payout saves keep the methods", () => {
  const methods = [{ id: "venmo1", kind: "venmo" as const, label: "Venmo", detail: "ava" }];
  const first = writeProfileMeta({ tippingEnabled: false, payouts: methods, preferredPayout: "venmo1", bio: "hi" });
  const parsed = readProfileMeta(first);
  const second = writeProfileMeta({ ...parsed, payouts: methods, preferredPayout: "venmo1" });
  assert.equal(readProfileMeta(second).payouts?.length, 1);
  assert.equal(encodePays(methods, "venmo1").length > 0, true);
});

test("a long paste is cut to the cap", () => {
  assert.equal(capText("x".repeat(10_000), BIO_CAP).length, BIO_CAP);
  assert.equal(capText("  hello  ", 5), "hello");
});

test("dollars fall back when the price payload is unusable", () => {
  testingResetBtcRate();
  assert.equal(readBtcUsd({}), null);
  assert.equal(readBtcUsd({ USD: 100_000 }), 100_000);
  assert.equal(usdRateIsApproximate(), true);
  assert.equal(usdFromSats(100_000_000), BTC_USD_FALLBACK);
  assert.equal(satsFromUsdAt(BTC_USD_FALLBACK), 100_000_000);
  rememberBtcUsd(100_000);
  assert.equal(usdRateIsApproximate(), false);
  assert.equal(satsFromUsdAt(1), 1_000);
  testingResetBtcRate();
});

test("a database failure becomes the sentence producers already have room for", () => {
  assert.equal(producerSaveError("new row violates row-level security policy"), SAVE_FAILED);
  assert.equal(producerSaveError("TypeError: Failed to fetch"), SAVE_FAILED);
  assert.equal(isTransportError("TypeError: Failed to fetch"), true);
  assert.equal(producerSaveError("Sign in again."), "Sign in again.");
  assert.equal(producerSaveError("That receive address is not a mainnet bitcoin address."), "That receive address is not a mainnet bitcoin address.");
  assert.equal(producerSaveError("Job tables are not on the server yet. Run supabase/jobs.sql in the Supabase SQL editor."), "Job tables are not on the server yet. Run supabase/jobs.sql in the Supabase SQL editor.");
});

test("a denied new column keeps the bio that holds the join time", () => {
  const columns = ["id", "name", "bio", "username", "solana_address", "joined_at", "tip_address", "payouts"];
  const unnamed = profileColumnsAfterError(columns, "permission denied for table profiles");
  assert.deepEqual(unnamed, ["id", "name", "bio", "username", "solana_address"]);
  const named = profileColumnsAfterError(columns, "column profiles.username does not exist");
  assert.equal(named?.includes("bio"), true);
  assert.equal(named?.includes("joined_at"), true);
  assert.equal(named?.includes("username"), false);
});

test("a note posted during a refresh stays on screen", () => {
  const now = 1_000_000;
  const pending = { id: "new", createdAt: now - 1_000, body: "x".repeat(2000) };
  const kept = mergePendingPosts(
    [{ id: "old", createdAt: now - 10 * 60 * 1000 }, pending],
    [{ id: "server", createdAt: now - 5_000 }],
    now,
  );
  assert.deepEqual(
    kept.map((item) => item.id),
    ["new", "server"],
  );
  assert.equal(mergePendingPosts([pending], [pending], now).length, 1);
});
