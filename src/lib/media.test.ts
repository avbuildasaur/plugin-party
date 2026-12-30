import assert from "node:assert/strict";
import test from "node:test";
import { magicMatches } from "./media-bytes.ts";

function bytes(values: number[]): Uint8Array {
  return Uint8Array.from(values);
}

test("rejects an executable renamed to mp3", () => {
  assert.equal(magicMatches("mp3", bytes([0x4d, 0x5a, 0x90, 0x00])), false);
  assert.equal(magicMatches("wav", bytes([0x4d, 0x5a, 0x90, 0x00])), false);
});

test("accepts the audio and video types the app already allows", () => {
  assert.equal(magicMatches("mp3", bytes([0x49, 0x44, 0x33, 0x04])), true);
  assert.equal(magicMatches("mp3", bytes([0xff, 0xfb, 0x90, 0x00])), true);
  assert.equal(magicMatches("wav", bytes([0x52, 0x49, 0x46, 0x46])), true);
  assert.equal(magicMatches("aiff", bytes([0x46, 0x4f, 0x52, 0x4d])), true);
  assert.equal(magicMatches("aif", bytes([0x46, 0x4f, 0x52, 0x4d])), true);
  assert.equal(magicMatches("flac", bytes([0x66, 0x4c, 0x61, 0x43])), true);
  assert.equal(magicMatches("ogg", bytes([0x4f, 0x67, 0x67, 0x53])), true);
  assert.equal(magicMatches("opus", bytes([0x4f, 0x67, 0x67, 0x53])), true);
  assert.equal(magicMatches("aac", bytes([0xff, 0xf1, 0x50, 0x80])), true);
  const ftyp = bytes([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x00, 0x00, 0x00, 0x00]);
  assert.equal(magicMatches("m4a", ftyp), true);
  assert.equal(magicMatches("mp4", ftyp), true);
  assert.equal(magicMatches("mov", ftyp), true);
  assert.equal(magicMatches("webm", bytes([0x1a, 0x45, 0xdf, 0xa3])), true);
  assert.equal(magicMatches("zip", bytes([0x50, 0x4b, 0x03, 0x04])), true);
});

test("rejects a type that does not match the extension", () => {
  assert.equal(magicMatches("wav", bytes([0x49, 0x44, 0x33, 0x04])), false);
  assert.equal(magicMatches("zip", bytes([0x52, 0x49, 0x46, 0x46])), false);
  assert.equal(magicMatches("aiff", bytes([0x52, 0x49, 0x46, 0x46])), false);
});
