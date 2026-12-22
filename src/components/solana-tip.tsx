import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useSupabaseAuth } from "@/lib/supabase-auth";
import { lamportsFromSol, sendSolanaTip, shortenSolanaAddress, solanaAddressFromAccount } from "@/lib/solana";
import { GhostButton, PrimaryButton } from "@/components/ui";

const PRESETS = ["0.01", "0.05", "0.1", "0.5"];

export function SolanaTip({
  self,
  recipientName,
  recipientAddress,
}: {
  self: boolean;
  recipientName: string;
  recipientAddress: string;
}) {
  const { user: account, devUser, loading } = useSupabaseAuth();
  const myAddress = !loading && account && !devUser ? solanaAddressFromAccount(account) : "";
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("0.05");
  const [status, setStatus] = useState("");
  const [signature, setSignature] = useState("");
  const [sending, setSending] = useState(false);

  if (self) {
    if (!myAddress) return null;
    return (
      <p className="mt-4 text-sm text-muted">
        Solana tips arrive at <span className="font-semibold text-fg">{shortenSolanaAddress(myAddress)}</span>
      </p>
    );
  }

  if (!recipientAddress) return null;

  async function send() {
    const lamports = lamportsFromSol(amount);
    if (!lamports) {
      setSignature("");
      setStatus("Use between 0.001 and 100 SOL.");
      return;
    }
    setSending(true);
    setSignature("");
    setStatus("");
    const result = await sendSolanaTip(recipientAddress, lamports, myAddress);
    setSending(false);
    if ("error" in result) {
      setStatus(result.error);
      return;
    }
    setSignature(result.signature);
    setStatus(`Sent ${amount.trim()} SOL.`);
  }

  return (
    <section className="mt-6 border-2 border-line bg-surface px-4 py-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-bold">Tip with Solana</h2>
          <p className="mt-1 max-w-md text-sm text-muted">
            Sends SOL straight to {recipientName}'s wallet ({shortenSolanaAddress(recipientAddress)}). Plugin Party never holds it.
          </p>
        </div>
        {!open ? (
          <PrimaryButton type="button" onClick={() => setOpen(true)}>
            Tip
          </PrimaryButton>
        ) : null}
      </div>
      {open ? (
        <div className="mt-4">
          {!account || devUser ? (
            <Link to="/sign-in" className="inline-flex h-11 items-center border-2 border-lime bg-lime px-4 text-sm font-bold text-ink">
              Sign in with Solana to tip
            </Link>
          ) : !myAddress ? (
            <p className="text-sm text-muted">Sign in with a Solana wallet to send a tip. Discord and email can't send SOL.</p>
          ) : (
            <>
              <div className="flex flex-wrap gap-2">
                {PRESETS.map((preset) => (
                  <GhostButton
                    key={preset}
                    type="button"
                    className={amount === preset ? "border-lime text-lime" : undefined}
                    onClick={() => setAmount(preset)}
                  >
                    {preset} SOL
                  </GhostButton>
                ))}
              </div>
              <label className="mt-3 block text-xs font-medium uppercase tracking-[0.16em] text-muted" htmlFor="tip-amount">
                Amount in SOL
              </label>
              <input
                id="tip-amount"
                inputMode="decimal"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                className="mt-1 h-11 w-full max-w-xs border-2 border-line bg-bg px-3 text-sm text-fg"
              />
              <p className="mt-2 text-xs text-muted">Real mainnet SOL. A tip can't be undone.</p>
              <PrimaryButton type="button" className="mt-3" disabled={sending} onClick={() => void send()}>
                {sending ? "Waiting for Phantom…" : `Send ${amount.trim() || "0"} SOL`}
              </PrimaryButton>
            </>
          )}
          {status ? <p className="mt-3 text-sm text-fg">{status}</p> : null}
          {signature ? (
            <a
              href={`https://solscan.io/tx/${signature}`}
              target="_blank"
              rel="noreferrer"
              className="mt-1 inline-block text-sm font-semibold text-lime"
            >
              View on Solscan
            </a>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
