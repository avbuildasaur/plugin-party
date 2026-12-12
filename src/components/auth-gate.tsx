import { useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { GhostButton, PrimaryButton, TextInput } from "@/components/ui";
import { useParty } from "@/lib/store";
import { setDevUser, signInWithDiscord, signInWithEthereum, signInWithMagicLink, signInWithSolana } from "@/lib/supabase-auth";

export function AuthGate() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleMagic = async (event: FormEvent) => {
    event.preventDefault();
    if (!email.trim()) return;
    setLoading(true);
    setError(null);
    const { error: err } = await signInWithMagicLink(email.trim());
    setLoading(false);
    if (err) setError(err.message);
    else setSent(true);
  };

  const handleDiscord = async () => {
    setLoading(true);
    setError(null);
    const { error: err } = await signInWithDiscord();
    setLoading(false);
    if (err) setError(err.message);
  };

  const handleWallet = async (kind: "ethereum" | "solana") => {
    setLoading(true);
    setError(null);
    const fn = kind === "ethereum" ? signInWithEthereum : signInWithSolana;
    const { error: err } = await fn();
    setLoading(false);
    if (err) setError(err.message);
  };

  const enterAs = (id: "ankit" | "alexis") => {
    useParty.getState().switchUser(id);
    setDevUser(id);
  };

  return (
    <div className="grid min-h-dvh place-items-center bg-bg px-4 py-10 text-fg">
      <div className="w-full max-w-md border-2 border-line bg-surface p-6 sm:p-8">
        <Link to="/browse" className="text-sm font-medium text-muted hover:text-fg">
          Back to browse
        </Link>
        <p className="mt-6 text-xs font-medium uppercase tracking-[0.16em] text-muted">Account</p>
        <h1 className="font-display text-4xl font-bold tracking-tight">
          Plugin<span className="text-lime">Party</span>
        </h1>

        {sent ? (
          <p className="mt-3 text-sm leading-relaxed text-muted">
            Magic link sent to <span className="font-semibold text-fg">{email}</span>. Open it to finish signing in.
          </p>
        ) : (
          <>
            <p className="mt-2 text-sm text-muted">Sign in with Discord, email, or a wallet.</p>
            <form onSubmit={handleMagic} className="mt-6 flex flex-col gap-3">
              <TextInput
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@example.com"
                aria-label="Email"
                required
              />
              <PrimaryButton type="submit" disabled={loading} className="w-full">
                {loading ? "Sending…" : "Send magic link"}
              </PrimaryButton>
            </form>

            <div className="my-5 flex items-center gap-3 text-xs font-semibold uppercase tracking-[0.14em] text-muted">
              <div className="h-0.5 flex-1 bg-line" />
              or
              <div className="h-0.5 flex-1 bg-line" />
            </div>

            <div className="flex flex-col gap-2">
              <GhostButton type="button" onClick={() => void handleDiscord()} disabled={loading} className="w-full">
                Sign in with Discord
              </GhostButton>
              <GhostButton type="button" onClick={() => void handleWallet("ethereum")} disabled={loading} className="w-full">
                Sign in with Ethereum wallet
              </GhostButton>
              <GhostButton type="button" onClick={() => void handleWallet("solana")} disabled={loading} className="w-full">
                Sign in with Solana wallet
              </GhostButton>
            </div>

            <div className="mt-6 border-t-2 border-line pt-5">
              <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted">Dev testing</p>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <GhostButton type="button" onClick={() => enterAs("ankit")}>
                  I'm Ankit
                </GhostButton>
                <GhostButton type="button" onClick={() => enterAs("alexis")}>
                  I'm Alexis
                </GhostButton>
              </div>
            </div>
          </>
        )}

        {error ? <p className="mt-4 text-sm font-medium text-tan">{error}</p> : null}
        <p className="mt-5 text-sm text-muted">
          Discord and wallet sign-in never ask for a password. Wallet sign-in uses a message signature only.
        </p>
      </div>
    </div>
  );
}
