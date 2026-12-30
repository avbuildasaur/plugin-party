/**
 * A signing key that stays in this browser.
 * The private key cannot be exported, so a stolen sign-in token cannot sign an invoice.
 * Nothing here is logged.
 */

const DB_NAME = "plugin-party-paykey";
const STORE = "keys";
const RECORD = "device";

type StoredKey = { privateKey: CryptoKey; publicKey: string };

let loading: Promise<StoredKey | null> | null = null;

function hexToBytes(hex: string): Uint8Array | null {
  if (!/^[0-9a-f]+$/.test(hex) || hex.length % 2 !== 0) return null;
  const bytes = new Uint8Array(hex.length / 2);
  for (let index = 0; index < bytes.length; index += 1) bytes[index] = Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16);
  return bytes;
}

function bytesToHex(bytes: Uint8Array): string {
  let hex = "";
  for (const byte of bytes) hex += byte.toString(16).padStart(2, "0");
  return hex;
}

function invoiceBytes(invoice: string): Uint8Array | null {
  const normalized = invoice.replace(/\s+/g, "").toLowerCase();
  if (!normalized.startsWith("lnbc")) return null;
  return new TextEncoder().encode(normalized);
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function readRecord(): Promise<StoredKey | null> {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const request = db.transaction(STORE, "readonly").objectStore(STORE).get(RECORD);
        request.onsuccess = () => {
          const row = request.result as StoredKey | undefined;
          resolve(row?.privateKey && row.publicKey ? row : null);
        };
        request.onerror = () => reject(request.error);
      }),
  );
}

async function loadOrCreate(): Promise<StoredKey | null> {
  if (typeof indexedDB === "undefined" || !crypto.subtle) return null;
  const existing = await readRecord();
  if (existing) return existing;
  const created = await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"]);
  const publicKey = bytesToHex(new Uint8Array(await crypto.subtle.exportKey("raw", created.publicKey)));
  const exported = await crypto.subtle.exportKey("pkcs8", created.privateKey);
  const privateKey = await crypto.subtle.importKey("pkcs8", exported, { name: "Ed25519" }, false, ["sign"]);
  const candidate: StoredKey = { privateKey, publicKey };
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const store = db.transaction(STORE, "readwrite").objectStore(STORE);
    const current = store.get(RECORD);
    current.onerror = () => reject(current.error);
    current.onsuccess = () => {
      const row = current.result as StoredKey | undefined;
      if (row?.privateKey && row.publicKey) {
        resolve(row);
        return;
      }
      const saved = store.put(candidate, RECORD);
      saved.onerror = () => reject(saved.error);
      saved.onsuccess = () => resolve(candidate);
    };
  });
}

function deviceKey(): Promise<StoredKey | null> {
  if (!loading) {
    loading = loadOrCreate().catch(() => {
      loading = null;
      return null;
    });
  }
  return loading;
}

/** The public key pinned to this browser, or null when the browser cannot store one. */
export function payKeyPublic(): Promise<string | null> {
  return deviceKey().then((key) => key?.publicKey ?? null);
}

/** Sign the exact invoice string this wallet just created. */
export async function signInvoice(invoice: string): Promise<string | null> {
  const key = await deviceKey();
  const bytes = invoiceBytes(invoice);
  if (!key || !bytes) return null;
  const signature = await crypto.subtle.sign({ name: "Ed25519" }, key.privateKey, bytes as BufferSource);
  return bytesToHex(new Uint8Array(signature));
}

/** True only when this invoice was signed by the key pinned to that account. */
export async function invoiceSignatureOk(invoice: string, publicKeyHex: string, signatureHex: string): Promise<boolean> {
  try {
    const bytes = invoiceBytes(invoice);
    const publicBytes = hexToBytes(publicKeyHex);
    const signature = hexToBytes(signatureHex);
    if (!bytes || !publicBytes || publicBytes.length !== 32 || !signature || signature.length !== 64) return false;
    const key = await crypto.subtle.importKey("raw", publicBytes as BufferSource, { name: "Ed25519" }, true, ["verify"]);
    return crypto.subtle.verify({ name: "Ed25519" }, key, signature as BufferSource, bytes as BufferSource);
  } catch {
    return false;
  }
}
