import assert from "node:assert/strict";
import test from "node:test";
import { accountHoldLine, estimatedJobFeeSat, isMainnetBoardingAddress, isMainnetLightningInvoice, jobFeeWarning, jobPayAddress, jobQuoteRefusal } from "./bitcoin-address.ts";

const P2WPKH = "bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4";
const P2WSH = "bc1qrp33g0q5c5txsp9arysrx4k6zdkfs4nce4xj0gdcccefvpysxf3qccfmv3";
const P2TR = "bc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vqzk5jj0";

test("adding funds shows the account cap in dollars", () => {
  assert.equal(accountHoldLine(50_800), "This wallet holds at most 300,000 sats, about $152. A larger payment cannot land.");
  assert.match(accountHoldLine(0), /about \$150/);
});

test("accepts mainnet segwit and taproot addresses", () => {
  assert.equal(isMainnetBoardingAddress(P2WPKH), true);
  assert.equal(isMainnetBoardingAddress(P2WSH), true);
  assert.equal(isMainnetBoardingAddress(P2TR), true);
});

test("rejects other networks, checksums, and shapes", () => {
  assert.equal(isMainnetBoardingAddress(P2WPKH.slice(0, -1) + "p"), false);
  assert.equal(isMainnetBoardingAddress(P2WPKH.toUpperCase()), false);
  assert.equal(isMainnetBoardingAddress(` ${P2WPKH}`), false);
  assert.equal(isMainnetBoardingAddress("tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx"), false);
  assert.equal(isMainnetBoardingAddress("bc1invalid"), false);
  assert.equal(isMainnetBoardingAddress("1BoatSLRHtKNngkdXEeobR76b53LETtpyT"), false);
  assert.equal(isMainnetBoardingAddress(""), false);
});

test("a finished job prefers the profile address, then the address saved on the job", () => {
  assert.equal(jobPayAddress(P2TR, P2WPKH), P2TR);
  assert.equal(jobPayAddress("not-an-address", P2WPKH), P2WPKH);
  assert.equal(jobPayAddress("lnbc1example", "tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx"), null);
});

test("a job fee warning appears only when the estimate is more than half the bounty", () => {
  assert.equal(estimatedJobFeeSat(0), null);
  assert.equal(estimatedJobFeeSat(4), 1_000);
  assert.equal(jobFeeWarning(1_000, 3_000), null);
  assert.match(jobFeeWarning(2_000, 3_000) ?? "", /more than half/);
  assert.equal(jobFeeWarning(null, 3_000), null);
});

test("a job quote must match the bounty, the rail, and the address", () => {
  const quote = { amountSat: 20_000, rail: "onchain", destinationSummary: `pay ${P2TR}` };
  assert.equal(jobQuoteRefusal(quote, P2TR, 20_000), null);
  assert.match(jobQuoteRefusal({ ...quote, amountSat: 19_000 }, P2TR, 20_000) ?? "", /different amount/);
  assert.match(jobQuoteRefusal({ ...quote, rail: "lightning" }, P2TR, 20_000) ?? "", /not for a bitcoin address/);
  assert.match(jobQuoteRefusal({ ...quote, destinationSummary: P2WPKH }, P2TR, 20_000) ?? "", /different address/);
  assert.match(jobQuoteRefusal(quote, P2TR, 500) ?? "", /under/);
});

test("accepts only mainnet lightning invoices", () => {
  assert.equal(isMainnetLightningInvoice("lnbc10u1p0exampleinvoicebody"), true);
  assert.equal(isMainnetLightningInvoice("LNBC10U1P0EXAMPLEINVOICEBODY"), true);
  assert.equal(isMainnetLightningInvoice("lntb10u1p0exampleinvoicebody"), false);
  assert.equal(isMainnetLightningInvoice("lntbs10u1p0exampleinvoice"), false);
  assert.equal(isMainnetLightningInvoice("lnbc"), false);
});
