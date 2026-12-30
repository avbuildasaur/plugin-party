import type { User } from "@supabase/supabase-js";
import { resolveSolanaWallet, withTimeout } from "./wallet-providers.ts";

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const MAINNET_RPC = "https://api.mainnet-beta.solana.com";
const SIGN_TIMEOUT_MS = 90_000;
const MAX_LAMPORTS = 100n * 1_000_000_000n;
const MIN_LAMPORTS = 1_000_000n;

export function isSolanaAddress(value: string | null | undefined): boolean {
  return BASE58.test(value?.trim() ?? "");
}

export function shortenSolanaAddress(address: string): string {
  if (address.length < 12) return address;
  return `${address.slice(0, 4)}…${address.slice(-4)}`;
}

/** Lamports for a SOL amount, or null when it is empty, tiny, or over 100 SOL. */
export function lamportsFromSol(input: string): number | null {
  const text = input.trim();
  if (!/^\d+(\.\d{1,9})?$/.test(text)) return null;
  const [whole, frac = ""] = text.split(".");
  const lamports = BigInt(whole) * 1_000_000_000n + BigInt(frac.padEnd(9, "0"));
  if (lamports < MIN_LAMPORTS || lamports > MAX_LAMPORTS) return null;
  return Number(lamports);
}

export function solanaAddressFromAccount(account: User | null | undefined): string {
  if (!account) return "";
  const meta = account.user_metadata?.solana_address;
  if (typeof meta === "string" && isSolanaAddress(meta)) return meta.trim();
  for (const identity of account.identities ?? []) {
    const data = (identity.identity_data ?? {}) as Record<string, unknown>;
    const chain = String(data.chain ?? "").toLowerCase();
    if (chain && chain !== "solana") continue;
    if (!chain && identity.provider && identity.provider !== "web3") continue;
    const address = typeof data.address === "string" ? data.address : typeof data.sub === "string" ? data.sub : "";
    if (isSolanaAddress(address)) return address.trim();
  }
  return "";
}

export function connectedSolanaAddress(): string {
  const wallet = resolveSolanaWallet();
  const key = wallet?.publicKey;
  if (!key) return "";
  const text = key.toBase58?.() ?? key.toString?.() ?? "";
  return isSolanaAddress(text) ? text : "";
}

function readSignature(result: unknown): string {
  if (typeof result === "string") return result;
  if (!result || typeof result !== "object" || !("signature" in result)) return "";
  const signature = (result as { signature: unknown }).signature;
  if (typeof signature === "string") return signature;
  return "";
}

export async function sendSolanaTip(toAddress: string, lamports: number, expectedFrom: string): Promise<{ signature: string } | { error: string }> {
  if (!isSolanaAddress(toAddress)) return { error: "That profile doesn't have a Solana wallet yet." };
  if (!Number.isSafeInteger(lamports) || lamports < Number(MIN_LAMPORTS)) return { error: "Enter at least 0.001 SOL." };

  const wallet = resolveSolanaWallet();
  if (!wallet) return { error: "No Solana wallet found. Open Phantom and try again." };

  try {
    if (!wallet.isConnected && typeof wallet.connect === "function") {
      await withTimeout(Promise.resolve(wallet.connect()), SIGN_TIMEOUT_MS, "Phantom did not connect. Approve the connection and try again.");
    }
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Phantom did not connect." };
  }

  const from = connectedSolanaAddress();
  if (!from) return { error: "Phantom did not share a wallet address." };
  if (expectedFrom && from !== expectedFrom) {
    return { error: "Switch Phantom to the Solana wallet you used to sign in." };
  }
  if (from === toAddress) return { error: "That wallet is already yours." };

  const { Buffer } = await import("buffer");
  const root = globalThis as typeof globalThis & { Buffer?: typeof Buffer };
  if (!root.Buffer) root.Buffer = Buffer;
  const { Connection, PublicKey, SystemProgram, Transaction } = await import("@solana/web3.js");
  const bs58 = (await import("bs58")).default;

  const connection = new Connection(MAINNET_RPC, "confirmed");
  const fromKey = new PublicKey(from);
  const toKey = new PublicKey(toAddress);
  const balance = await connection.getBalance(fromKey);
  if (balance < lamports + 10_000) return { error: "Not enough SOL in this wallet to cover the tip and the fee." };

  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
  const transaction = new Transaction({ feePayer: fromKey, recentBlockhash: blockhash }).add(
    SystemProgram.transfer({ fromPubkey: fromKey, toPubkey: toKey, lamports }),
  );

  try {
    let signature = "";
    if (typeof wallet.signAndSendTransaction === "function") {
      const result = await withTimeout(
        Promise.resolve(wallet.signAndSendTransaction(transaction)),
        SIGN_TIMEOUT_MS,
        "Phantom didn't finish the tip. Approve it in the wallet and try again.",
      );
      signature = readSignature(result);
      if (!signature && result && typeof result === "object" && "signature" in result) {
        const raw = (result as { signature: unknown }).signature;
        if (raw instanceof Uint8Array) signature = bs58.encode(raw);
      }
    } else if (typeof wallet.signTransaction === "function") {
      const signed = await withTimeout(
        Promise.resolve(wallet.signTransaction(transaction)),
        SIGN_TIMEOUT_MS,
        "Phantom didn't finish the tip. Approve it in the wallet and try again.",
      );
      signature = await connection.sendRawTransaction(signed.serialize());
    } else {
      return { error: "This wallet can't send a Solana transfer." };
    }
    if (!signature) return { error: "Phantom didn't return a transaction." };
    await connection.confirmTransaction({ signature, blockhash, lastValidBlockHeight }, "confirmed");
    return { signature };
  } catch (error) {
    const message = error instanceof Error ? error.message : "The tip didn't send.";
    if (/reject|declin|cancel/i.test(message)) return { error: "Tip cancelled in Phantom." };
    return { error: message };
  }
}
