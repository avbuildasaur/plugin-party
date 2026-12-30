function startsWith(bytes: Uint8Array, sig: number[]): boolean {
  if (bytes.length < sig.length) return false;
  return sig.every((value, index) => bytes[index] === value);
}

function isZip(bytes: Uint8Array): boolean {
  return startsWith(bytes, [0x50, 0x4b, 0x03, 0x04]);
}

function isFtyp(bytes: Uint8Array): boolean {
  return bytes.length > 11 && bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70;
}

function isMp3(bytes: Uint8Array): boolean {
  if (startsWith(bytes, [0x49, 0x44, 0x33])) return true;
  return bytes.length > 1 && bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0;
}

function isWebm(bytes: Uint8Array): boolean {
  return startsWith(bytes, [0x1a, 0x45, 0xdf, 0xa3]);
}

/** True when the file's first bytes match its extension. An exe renamed to mp3 fails. */
export function magicMatches(ext: string, bytes: Uint8Array): boolean {
  if (startsWith(bytes, [0x4d, 0x5a])) return false;
  if (ext === "zip") return isZip(bytes);
  if (ext === "mp3") return isMp3(bytes);
  if (ext === "wav") return startsWith(bytes, [0x52, 0x49, 0x46, 0x46]);
  if (ext === "aiff" || ext === "aif") return startsWith(bytes, [0x46, 0x4f, 0x52, 0x4d]);
  if (ext === "ogg" || ext === "oga" || ext === "opus") return startsWith(bytes, [0x4f, 0x67, 0x67, 0x53]);
  if (ext === "flac") return startsWith(bytes, [0x66, 0x4c, 0x61, 0x43]);
  if (ext === "m4a" || ext === "mp4" || ext === "mov") return isFtyp(bytes);
  if (ext === "aac") return isFtyp(bytes) || (bytes.length > 1 && bytes[0] === 0xff && (bytes[1] & 0xf6) === 0xf0);
  if (ext === "webm") return isWebm(bytes);
  return false;
}
