import assert from "node:assert/strict";
import test from "node:test";
import { esploraSuffix, esploraUpstreamUrl } from "./esplora-proxy.ts";

test("keeps the esplora path and drops a preview prefix", () => {
  assert.equal(
    esploraSuffix("/hds-abc-1-def/api/esplora/blocks/tip/height", ""),
    "/blocks/tip/height",
  );
  assert.equal(esploraSuffix("/api/esplora/tx/abc", "?verbose=1"), "/tx/abc?verbose=1");
});

test("forwards known esplora reads and refuses anything else", () => {
  assert.match(esploraUpstreamUrl("/blocks/tip/height") ?? "", /\/blocks\/tip\/height$/);
  assert.match(esploraUpstreamUrl("/address/bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4/utxo") ?? "", /\/utxo$/);
  assert.equal(esploraUpstreamUrl("/../secret"), null);
  assert.equal(esploraUpstreamUrl("//evil.example/tx"), null);
  assert.equal(esploraUpstreamUrl("/admin"), null);
  assert.equal(esploraUpstreamUrl("https://evil.example/blocks/tip/height"), null);
});
