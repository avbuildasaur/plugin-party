import { useEffect, useState, type ComponentType } from "react";
import { PayCode } from "@/components/tip-qr";
import { FieldLabel, GhostButton, LimitWarning, PrimaryButton, TextInput } from "@/components/ui";
import { payTargets, payoutDestination } from "@/lib/payouts";
import { listOwnStanding } from "@/lib/standing-invoice";
import { savePayouts } from "@/lib/remote";
import { isSolanaAddress, solanaAddressFromAccount } from "@/lib/solana";
import { isMainnetBoardingAddress } from "@/lib/bitcoin-address";
import { signInMethodLabel } from "@/lib/account-name";
import { useParty } from "@/lib/store";
import { useSupabaseAuth } from "@/lib/supabase-auth";
import { thisDeviceCannotRunWallet } from "@/lib/wallet-device";
import type { PayoutKind, PayoutMethod, User } from "@/lib/types";

export function PayoutMethods({ userId }: { userId: string }) {
  const person = useParty((state) => state.users.find((user) => user.id === userId));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [kind, setKind] = useState<PayoutKind>("venmo");
  const [detail, setDetail] = useState("");
  const [label, setLabel] = useState("");
  const methods = person?.payouts ?? [];
  const enabled = Boolean(person?.tippingEnabled && person?.tipAddress);
  const { preferred } = payTargets(person);

  function writeUser(patch: Partial<User>) {
    useParty.setState((state) => ({
      users: state.users.map((item) => (item.id === userId ? { ...item, ...patch } : item)),
    }));
  }

  async function persist(nextMethods: PayoutMethod[], nextPreferred: string) {
    setBusy(true);
    setError("");
    const message = await savePayouts(userId, nextMethods, nextPreferred);
    setBusy(false);
    if (message) {
      setError(message);
      return;
    }
    writeUser({ payouts: nextMethods, preferredPayout: nextPreferred });
  }

  function addMethod() {
    const typed = detail.trim();
    if (!typed) {
      setError(kind === "other" ? "Add a link, handle, or address." : "Add a handle or a profile link.");
      return;
    }
    const named = kind === "other" ? label.trim() : kind === "venmo" ? "Venmo" : "Cash App";
    if (kind === "other" && !named) {
      setError("Name this way of getting paid.");
      return;
    }
    const dest = payoutDestination(kind, typed);
    if (!dest.href || /\/u\/$/.test(dest.href) || dest.href.endsWith("/$")) {
      setError("That handle or link is not usable.");
      return;
    }
    const id = kind === "other" ? `o${Math.random().toString(36).slice(2, 8)}` : kind;
    const without = methods.filter((item) => item.id !== id);
    const next = [...without, { id, kind, label: named, detail: typed }].slice(0, 6);
    const current = person?.preferredPayout;
    const currentStillValid = current === "bitcoin" ? enabled : Boolean(current && next.some((item) => item.id === current));
    const preferredId = currentStillValid && current ? current : enabled ? "bitcoin" : id;
    setDetail("");
    setLabel("");
    void persist(next, preferredId);
  }

  return (
    <div>
      <h3 className="font-display text-xl font-bold">Venmo, Cash App, Etc.</h3>
      <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted">
        Paste your Venmo, Cash App, or any other link, handle, or address. The one you list first is the QR code people see. You can change this later.
      </p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div>
          <FieldLabel htmlFor={`pay-kind-${userId}`}>Method</FieldLabel>
          <select
            id={`pay-kind-${userId}`}
            value={kind}
            onChange={(event) => setKind(event.target.value as PayoutKind)}
            className="h-11 w-full border-2 border-line bg-bg px-3 text-sm text-fg"
          >
            <option value="venmo">Venmo</option>
            <option value="cashapp">Cash App</option>
            <option value="other">Something else</option>
          </select>
        </div>
        {kind === "other" ? (
          <div>
            <FieldLabel htmlFor={`pay-label-${userId}`}>Name</FieldLabel>
            <TextInput id={`pay-label-${userId}`} value={label} onChange={(event) => setLabel(event.target.value.slice(0, 32))} placeholder="USDC, PayPal, bank link" maxLength={32} />
            <LimitWarning reached={label.length >= 32} message="Names stop at 32 characters." />
          </div>
        ) : null}
        <div className={kind === "other" ? "sm:col-span-2" : ""}>
          <FieldLabel htmlFor={`pay-detail-${userId}`}>{kind === "other" ? "Link, handle, or address" : "Handle or profile link"}</FieldLabel>
          <TextInput
            id={`pay-detail-${userId}`}
            value={detail}
            onChange={(event) => setDetail(event.target.value)}
            placeholder={kind === "venmo" ? "@name or https://venmo.com/u/name" : kind === "cashapp" ? "$name or https://cash.app/$name" : "https://… or an address"}
            maxLength={180}
          />
          <LimitWarning reached={detail.length >= 180} message="Handles stop at 180 characters." />
        </div>
      </div>
      <PrimaryButton type="button" className="mt-3" disabled={busy} onClick={addMethod}>
        Add method
      </PrimaryButton>
      {methods.length ? (
        <ul className="mt-4 space-y-2">
          {methods.map((method) => {
            const shown = method.kind === "venmo" ? "Venmo" : method.kind === "cashapp" ? "Cash App" : method.label;
            const first = preferred?.id === method.id;
            return (
              <li key={method.id} className="border-2 border-line bg-bg px-3 py-3">
                <p className="text-sm font-semibold">
                  {shown}
                  {first ? " · preferred" : ""}
                </p>
                <p className="mt-1 break-all text-sm text-muted">{method.detail}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {first ? null : (
                    <GhostButton type="button" disabled={busy} onClick={() => void persist(methods, method.id)}>
                      Use this first
                    </GhostButton>
                  )}
                  <GhostButton
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      const next = methods.filter((item) => item.id !== method.id);
                      const nextPreferred = preferred?.id === method.id ? (enabled ? "bitcoin" : next[0]?.id || "bitcoin") : preferred?.id || "bitcoin";
                      void persist(next, nextPreferred);
                    }}
                  >
                    Remove
                  </GhostButton>
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}
      {error ? <p className="mt-3 text-sm text-tan">{error}</p> : null}
    </div>
  );
}

export function ReceiveTips({ userId, mine }: { userId: string; mine: boolean }) {
  const person = useParty((state) => state.users.find((user) => user.id === userId));
  const refreshFromServer = useParty((state) => state.refreshFromServer);
  const { user, session } = useSupabaseAuth();
  const [browserWallet, setBrowserWallet] = useState(false);
  const [walletOpen, setWalletOpen] = useState(false);
  const [jarLeft, setJarLeft] = useState("");
  const address = person?.tipAddress ?? "";
  const { preferred, others } = payTargets(person);
  const walletReady = Boolean(address) || browserWallet;
  const profileSolana = isSolanaAddress(person?.solanaAddress) ? person?.solanaAddress?.trim() ?? "" : "";
  const signedInWithSolana = signInMethodLabel(user, session?.access_token) === "Solana";
  const solanaAddress = mine
    ? signedInWithSolana
      ? solanaAddressFromAccount(user) || profileSolana
      : ""
    : profileSolana;
  const shownPreferred = preferred?.id === "solana" ? null : preferred;
  const shownOthers = others.filter((item) => item.id !== "solana");

  useEffect(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem("plugin-party-wave-tip") ?? "null") as { userId?: string; address?: string } | null;
      setBrowserWallet(parsed?.userId === userId && Boolean(parsed?.address));
    } catch {
      setBrowserWallet(false);
    }
    if (!mine) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("wallet") !== "1") return;
    setWalletOpen(true);
    if (thisDeviceCannotRunWallet()) return;
    if (window.crossOriginIsolated) {
      sessionStorage.removeItem("plugin-party-isolate-reload");
      return;
    }
    if (sessionStorage.getItem("plugin-party-isolate-reload") === "1") return;
    sessionStorage.setItem("plugin-party-isolate-reload", "1");
    window.location.reload();
  }, [userId, mine]);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== "plugin-party-wave-tip" || !user) return;
      void refreshFromServer({ id: user.id, name: user.email?.split("@")[0] || "You", email: user.email ?? "" });
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [refreshFromServer, user]);

  useEffect(() => {
    if (!mine) return;
    let stop = false;
    const tick = async () => {
      const rows = await listOwnStanding();
      const now = Date.now();
      const live = rows.filter((row) => !row.consumed && row.expiresAtMs > now);
      if (stop) return;
      if (!live.length) {
        setJarLeft("");
        return;
      }
      const soonest = Math.min(...live.map((row) => row.expiresAtMs));
      const minutes = Math.max(1, Math.round((soonest - now) / 60_000));
      setJarLeft(`Someone can still pay you for about ${minutes} minutes after you close this.`);
    };
    void tick();
    const timer = window.setInterval(() => void tick(), 60_000);
    return () => {
      stop = true;
      window.clearInterval(timer);
    };
  }, [mine]);

  if (!mine && !shownPreferred && !solanaAddress) return null;

  function openWallet() {
    if (window.crossOriginIsolated) {
      setWalletOpen(true);
      return;
    }
    const url = new URL(window.location.href);
    url.searchParams.set("wallet", "1");
    window.location.assign(url.toString());
  }

  function closeWallet() {
    const url = new URL(window.location.href);
    if (url.searchParams.has("wallet") || window.crossOriginIsolated) {
      url.searchParams.delete("wallet");
      window.location.assign(url.toString());
      return;
    }
    setWalletOpen(false);
  }

  return (
    <section className="mt-6 border-2 border-line bg-surface px-4 py-4">
      <h2 className="font-display text-2xl font-bold">Tips</h2>
      <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted">
        {mine
          ? "Setup a tip jar so folks can show appreciation for your taste and expertise."
          : `${person?.name || "This producer"} takes tips on the method below. Scan the code, or use the link, handle, or address.`}
      </p>

      {shownPreferred ? (
        <div className="mt-4">
          <p className="text-sm font-semibold">
            Preferred: {shownPreferred.name}
          </p>
          <p className="mt-1 text-sm leading-relaxed text-muted">{shownPreferred.note}</p>
          <div className="mt-3">
            <PayCode href={shownPreferred.href} display={shownPreferred.display} />
          </div>
        </div>
      ) : mine && !solanaAddress ? (
        <p className="mt-3 text-sm leading-relaxed text-muted">Nothing listed yet. Set up bitcoin, or add another way to get paid.</p>
      ) : null}

      {shownOthers.length ? (
        <div className="mt-4">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">Also accepts</p>
          <ul className="mt-2 space-y-2">
            {shownOthers.map((item) => (
              <li key={item.id} className="text-sm leading-relaxed">
                <span className="font-semibold">{item.name}</span>
                <span className="mt-0.5 block break-all text-muted">{item.display}</span>
                {item.id === "bitcoin" ? <span className="mt-0.5 block text-muted">{item.note}</span> : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {!mine && solanaAddress ? (
        <div className="mt-6 border-t-2 border-line pt-4">
          <h3 className="font-display text-xl font-bold">Solana</h3>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted">
            Send SOL straight to this wallet. Plugin Party never holds it.
          </p>
          <div className="mt-3">
            <PayCode href={solanaAddress} display={solanaAddress} />
          </div>
        </div>
      ) : null}

      {mine ? (
        <div className="mt-5 border-t-2 border-line pt-4">
          <h3 className="font-display text-xl font-bold">Your personal bitcoin wallet</h3>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted">
            Open the wallet once. A tip stays payable for about an hour after you close it, and the money shows up the next time you open the wallet. A finished job is different: it is paid to the bitcoin address on this wallet, and that address does not expire.
          </p>
          {jarLeft ? <p className="mt-2 max-w-xl text-sm leading-relaxed">{jarLeft}</p> : null}
          {walletReady ? (
            <>
              <button type="button" onClick={openWallet} className="mt-2 text-sm font-semibold text-lime">
                Sign in to your wallet
              </button>
              {address && !isMainnetBoardingAddress(address) ? (
                <p className="mt-2 max-w-xl text-sm leading-relaxed text-tan">
                  The address saved on this profile is not mainnet bitcoin, so it is hidden. Nobody can send real bitcoin to it from here. Open the wallet and publish a new receive address.
                </p>
              ) : null}
            </>
          ) : (
            <>
              <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted">
                Your profile comes pre-built with a wallet you can receive bitcoin tips with. Below you can setup this wallet and/or list additional methods of receiving tips. You create a password and save your wallet's secret seed by yourself. It's up to you how you want to secure the key to your safe. After which you are ready to receive tips without any banking setup.
              </p>
              <PrimaryButton type="button" className="mt-3" onClick={openWallet}>
                Setup Wallet
              </PrimaryButton>
            </>
          )}
          {walletOpen ? (
            <div className="mt-4 border-2 border-line bg-bg p-4">
              <WalletPanel onClose={closeWallet} />
            </div>
          ) : null}

          {solanaAddress ? (
            <div className="mt-6">
              <h3 className="font-display text-xl font-bold">Solana</h3>
              <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted">
                The wallet you signed in with. People can send SOL straight to this address. Plugin Party never holds it.
              </p>
              <div className="mt-3">
                <PayCode href={solanaAddress} display={solanaAddress} />
              </div>
            </div>
          ) : null}

          <div className="mt-6">
            <PayoutMethods userId={userId} />
          </div>
        </div>
      ) : null}
    </section>
  );
}

function WalletPanel({ onClose }: { onClose: () => void }) {
  const [Setup, setSetup] = useState<ComponentType<{ onClose: () => void }> | null>(null);

  useEffect(() => {
    let live = true;
    void import("@/components/wave-setup").then((mod) => {
      if (live) setSetup(() => mod.WaveSetup);
    });
    return () => {
      live = false;
    };
  }, []);

  if (!Setup) return <p className="text-sm text-muted">Loading the wallet…</p>;
  return <Setup onClose={onClose} />;
}
