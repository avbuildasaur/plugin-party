import { useState, type FormEvent, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { GhostButton, PrimaryButton, TextInput } from "@/components/ui";
import { useParty } from "@/lib/store";
import { setDevUser, signInWithDiscord, signInWithEthereum, signInWithMagicLink, signInWithSolana } from "@/lib/supabase-auth";

function Mark({ children }: { children: ReactNode }) {
  return <span className="grid h-5 w-5 shrink-0 place-items-center">{children}</span>;
}

function DiscordMark() {
  return (
    <Mark>
      <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden>
        <path
          fill="#5865F2"
          d="M19.27 5.33C17.94 4.71 16.5 4.26 15 4a.1.1 0 0 0-.1.05c-.18.33-.39.76-.53 1.09a16.1 16.1 0 0 0-4.74 0c-.14-.34-.36-.76-.54-1.09-.04-.05-.09-.06-.14-.05-1.5.26-2.93.71-4.27 1.33-.02 0-.04.01-.05.03C2.2 9.05 1.5 12.64 1.84 16.18c0 .02.01.04.03.05 1.8 1.32 3.53 2.12 5.24 2.65.04.01.08 0 .1-.03.4-.55.76-1.13 1.07-1.74.02-.04 0-.08-.04-.09-.57-.22-1.11-.48-1.64-.78-.04-.02-.04-.08-.01-.11.11-.08.22-.17.33-.25.02-.02.05-.02.07-.01 3.44 1.57 7.15 1.57 10.55 0 .02-.01.05-.01.07.01.11.09.22.17.33.26.04.03.04.09-.01.11-.52.31-1.07.56-1.64.78-.04.01-.05.06-.04.09.32.61.68 1.19 1.07 1.74.03.03.07.04.1.02 1.72-.53 3.45-1.33 5.24-2.65.02-.01.03-.03.03-.05.4-4.12-.67-7.68-2.82-10.84-.01-.02-.03-.02-.05-.03ZM8.52 14.09c-1.03 0-1.89-.95-1.89-2.12s.84-2.12 1.89-2.12c1.06 0 1.9.96 1.89 2.12 0 1.17-.84 2.12-1.89 2.12Zm6.97 0c-1.03 0-1.89-.95-1.89-2.12s.84-2.12 1.89-2.12c1.06 0 1.9.96 1.89 2.12 0 1.17-.83 2.12-1.89 2.12Z"
        />
      </svg>
    </Mark>
  );
}

function EthereumMark() {
  return (
    <Mark>
      <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden>
        <path fill="#8FA8F6" d="M12 1.6v9.1l6.7 3z" />
        <path fill="#627EEA" d="M12 1.6 5.3 13.7 12 10.7z" />
        <path fill="#C7D2FB" d="M12 16.5v5.9l6.7-9.3z" />
        <path fill="#627EEA" d="M12 22.4v-5.9l-6.7-3.4z" />
        <path fill="#8FA8F6" d="m12 15.4 6.7-3.9L12 8.4z" />
        <path fill="#454A75" d="M5.3 11.5 12 15.4V8.4z" />
      </svg>
    </Mark>
  );
}

function SolanaMark() {
  return (
    <Mark>
      <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden>
        <defs>
          <linearGradient id="solana-mark" x1="0" y1="1" x2="1" y2="0">
            <stop offset="0" stopColor="#9945FF" />
            <stop offset="1" stopColor="#14F195" />
          </linearGradient>
        </defs>
        <path
          fill="url(#solana-mark)"
          d="M5.1 16.5c.1-.2.3-.3.5-.3h14.4c.3 0 .5.4.3.6l-2.2 2.3c-.1.1-.3.2-.5.2H3.2c-.3 0-.5-.4-.3-.6zm0-6.1c.1-.2.3-.3.5-.3h14.4c.3 0 .5.4.3.6l-2.2 2.3c-.1.1-.3.2-.5.2H3.2c-.3 0-.5-.4-.3-.6zm15.2-3.5-2.2-2.3c-.1-.1-.3-.2-.5-.2H3.4c-.3 0-.5.4-.3.6l2.2 2.3c.1.1.3.2.5.2h14.4c.3 0 .5-.4.3-.6z"
        />
      </svg>
    </Mark>
  );
}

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
                <DiscordMark />
                Sign in with Discord
              </GhostButton>
              <GhostButton type="button" onClick={() => void handleWallet("ethereum")} disabled={loading} className="w-full">
                <EthereumMark />
                Sign in with an Ethereum wallet
              </GhostButton>
              <GhostButton type="button" onClick={() => void handleWallet("solana")} disabled={loading} className="w-full">
                <SolanaMark />
                Sign in with a Solana wallet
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
          Discord and wallet sign-in never ask for a password. Wallet sign-in uses a message signature only. Prefer
          MetaMask for Ethereum; use Phantom for Solana.
        </p>
        <p className="mt-3 text-sm text-muted">
          New here?{" "}
          <Link to="/about" className="font-semibold text-fg underline decoration-line underline-offset-2 hover:text-lime">
            Read About Plugin Party
          </Link>
          .
        </p>
      </div>
    </div>
  );
}
