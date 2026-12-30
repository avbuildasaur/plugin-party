import assert from "node:assert/strict";
import test from "node:test";
import { phoneCannotRunWallet } from "./wallet-device.ts";

test("phones and tablets cannot run the wallet", () => {
  assert.equal(phoneCannotRunWallet("Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.4.2 Mobile/15E148 Safari/604.1 Brave"), true);
  assert.equal(phoneCannotRunWallet("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36"), true);
  assert.equal(phoneCannotRunWallet("Mozilla/5.0 (iPad; CPU OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.5 Mobile/15E148 Safari/604.1"), true);
  assert.equal(phoneCannotRunWallet("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.5 Safari/605.1.15", 5), true);
});

test("a desktop browser can run the wallet", () => {
  assert.equal(phoneCannotRunWallet("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36", 0), false);
  assert.equal(phoneCannotRunWallet("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"), false);
  assert.equal(phoneCannotRunWallet(""), false);
});
