import assert from "node:assert/strict";
import test from "node:test";
import { invoiceSignatureOk } from "./pay-key.ts";

function hex(bytes: Uint8Array): string {
  let out = "";
  for (const byte of bytes) out += byte.toString(16).padStart(2, "0");
  return out;
}

async function signed(invoice: string) {
  const pair = await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"]);
  const publicKey = hex(new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey)));
  const normalized = new TextEncoder().encode(invoice.replace(/\s+/g, "").toLowerCase());
  const signature = hex(new Uint8Array(await crypto.subtle.sign({ name: "Ed25519" }, pair.privateKey, normalized)));
  return { publicKey, signature };
}

test("a signature matches only the invoice and the key that signed it", async () => {
  const invoice = "lnbc2500u1pvjluezpp5qqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqypq";
  const first = await signed(invoice);
  assert.equal(await invoiceSignatureOk(` ${invoice.toUpperCase()} `, first.publicKey, first.signature), true);
  assert.equal(await invoiceSignatureOk(`${invoice}x`, first.publicKey, first.signature), false);
  const other = await signed(invoice);
  assert.equal(await invoiceSignatureOk(invoice, other.publicKey, first.signature), false);
  assert.equal(await invoiceSignatureOk(invoice, first.publicKey, `${first.signature.slice(0, -1)}a`), false);
  assert.equal(await invoiceSignatureOk("lntb2500u1example", first.publicKey, first.signature), false);
});
