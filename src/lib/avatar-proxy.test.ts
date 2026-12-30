import assert from "node:assert/strict";
import test from "node:test";
import { avatarUpstream, proxiedAvatarPath } from "./avatar-proxy.ts";

test("only a Discord avatar is proxied", () => {
  const discord = "https://cdn.discordapp.com/avatars/1/abc.png";
  assert.equal(proxiedAvatarPath(discord), `/api/avatar?src=${encodeURIComponent(discord)}`);
  assert.equal(proxiedAvatarPath("https://example.com/a.png"), null);
  assert.equal(proxiedAvatarPath("http://cdn.discordapp.com/avatars/1/abc.png"), null);
  assert.equal(proxiedAvatarPath("https://user:pass@cdn.discordapp.com/a.png"), null);
  assert.equal(avatarUpstream(discord)?.hostname, "cdn.discordapp.com");
  assert.equal(avatarUpstream("https://evil.example/?src=https://cdn.discordapp.com/a.png"), null);
});
