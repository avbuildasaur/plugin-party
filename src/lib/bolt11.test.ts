import assert from "node:assert/strict";
import test from "node:test";
import { payableInvoice, readBolt11 } from "./bolt11.ts";

const SPEC = "lnbc2500u1pvjluezpp5qqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqypqdq5xysxxatsyp3k7enxv4jsxqzpuaztrnwngzn3kdzw5hydlzf03qdgm2hdq27cqv3agm2awhz5se903vruatfhq77w3ls4evs3ch9zw97j25emudupq63nyw24cg27h2rspfj9srp";

test("the BOLT 11 spec vector keeps its amount, timestamp, and 60-second expiry", () => {
  const parsed = readBolt11(SPEC);
  assert.ok(parsed);
  assert.equal(parsed.amountSat, 250_000);
  assert.equal(parsed.timestamp, 1_496_314_658);
  assert.equal(parsed.expirySeconds, 60);
  assert.equal(parsed.expiresAt, 1_496_314_658 + 60);
  assert.equal(parsed.paymentHash, "0001020304050607080900010203040506070809000102030405060708090102");
});

test("a signet or testnet invoice is not payable", () => {
  assert.equal(readBolt11(`lntb${SPEC.slice(4)}`), null);
  assert.equal(readBolt11("lnbc1not-an-invoice"), null);
});

test("an explicit expiry is read, and a past invoice is refused", () => {
  const invoice = invoiceWithExpiry(1_700_000_000, 60, 1_000);
  const parsed = readBolt11(invoice);
  assert.ok(parsed);
  assert.equal(parsed.amountSat, 1_000);
  assert.equal(parsed.expirySeconds, 60);
  assert.equal(payableInvoice(invoice, 1_000, 1_700_000_000 * 1000 + 59_000)?.invoice, invoice);
  assert.equal(payableInvoice(invoice, 1_000, 1_700_000_060 * 1000), null);
  assert.equal(payableInvoice(invoice, 2_000, 1_700_000_000 * 1000), null);
});

test("whitespace is ignored and the amount still has to match", () => {
  const spaced = `${SPEC.slice(0, 20)} ${SPEC.slice(20)}`;
  assert.equal(readBolt11(spaced)?.amountSat, 250_000);
  assert.ok(payableInvoice(SPEC, 250_000, (1_496_314_658 + 10) * 1000));
  assert.equal(payableInvoice(SPEC, 250_000, (1_496_314_658 + 60) * 1000), null);
  assert.equal(payableInvoice(SPEC, 1, (1_496_314_658 + 10) * 1000), null);
});

test("a missing expiry tag stays at the one-hour default", () => {
  const invoice = invoiceWithExpiry(1_700_000_000, 0, 1_000, false);
  assert.equal(readBolt11(invoice)?.expirySeconds, 3600);
});

const CHARSET = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";
const GENERATORS = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];

function polymod(values: number[]): number {
  let chk = 1;
  for (const value of values) {
    const top = chk >> 25;
    chk = ((chk & 0x1ffffff) << 5) ^ value;
    for (let i = 0; i < 5; i += 1) if ((top >> i) & 1) chk ^= GENERATORS[i]!;
  }
  return chk >>> 0;
}

function hrpExpand(hrp: string): number[] {
  const out: number[] = [];
  for (const char of hrp) out.push(char.charCodeAt(0) >> 5);
  out.push(0);
  for (const char of hrp) out.push(char.charCodeAt(0) & 31);
  return out;
}

function bech32(hrp: string, data: number[]): string {
  const values = hrpExpand(hrp).concat(data).concat([0, 0, 0, 0, 0, 0]);
  const mod = polymod(values) ^ 1;
  const checksum: number[] = [];
  for (let shift = 0; shift < 30; shift += 5) checksum.unshift((mod >> shift) & 31);
  return hrp + "1" + [...data, ...checksum].map((value) => CHARSET[value]).join("");
}

function groups(value: number, count: number): number[] {
  const out: number[] = [];
  for (let shift = (count - 1) * 5; shift >= 0; shift -= 5) out.push((value >> shift) & 31);
  return out;
}

/** 10u is 1,000 sats. Expiry is the x tag. The signature is not checked. */
function invoiceWithExpiry(timestamp: number, expirySeconds: number, amountSat: number, withExpiry = true): string {
  assert.equal(amountSat, 1_000);
  const body = [...groups(timestamp, 7)];
  if (withExpiry) body.push(6, ...groups(2, 2), ...groups(expirySeconds, 2));
  const signature = Array.from({ length: 104 }, () => 0);
  return bech32("lnbc10u", [...body, ...signature]);
}
