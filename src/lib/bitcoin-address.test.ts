import assert from "node:assert/strict";
import test from "node:test";
import { isMainnetBoardingAddress, isMainnetLightningInvoice } from "./bitcoin-address.ts";

const P2WPKH = "bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4";
const P2WSH = "bc1qrp33g0q5c5txsp9arysrx4k6zdkfs4nce4xj0gdcccefvpysxf3qccfmv3";
const P2TR = "bc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vqzk5jj0";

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

test("accepts only mainnet lightning invoices", () => {
  assert.equal(isMainnetLightningInvoice("lnbc10u1p0exampleinvoicebody"), true);
  assert.equal(isMainnetLightningInvoice("LNBC10U1P0EXAMPLEINVOICEBODY"), true);
  assert.equal(isMainnetLightningInvoice("lntb10u1p0exampleinvoicebody"), false);
  assert.equal(isMainnetLightningInvoice("lntbs10u1p0exampleinvoice"), false);
  assert.equal(isMainnetLightningInvoice("lnbc"), false);
});
