import { useEffect, useState } from "react";
import { createWebWalletEngine, defaultConfig } from "@lightninglabs/wavelength-web";
import { WavelengthProvider, useWallet, useWalletCreate, useWalletDeposit, useWalletUnlock } from "@lightninglabs/wavelength-react";
import { Link } from "@tanstack/react-router";
import { GhostButton, PrimaryButton, TextInput } from "@/components/ui";
import { TipQr } from "@/components/tip-qr";
import { previewPathPrefix } from "@/lib/preview-path-prefix";
import { saveWaveTip } from "@/lib/remote";
import { useParty } from "@/lib/store";
import { useSupabaseAuth } from "@/lib/supabase-auth";
import type { WalletEngine } from "@lightninglabs/wavelength-core";

let engine: WalletEngine | null = null;

const PORT_ID_PREFIX = /^\/hds-[a-z0-9]+-\d+-[a-z0-9]+(?=\/|$)/i;

function runtimeUrls() {
  const known = previewPathPrefix(window.location.hostname, window.location.pathname);
  const prefix = known ?? PORT_ID_PREFIX.exec(window.location.pathname)?.[0] ?? "";
  const runtimeBaseUrl = new URL(`${prefix}/wavewalletdk/v0.2.1/`, window.location.origin).href;
  return {
    runtimeBaseUrl,
    workerURL: new URL("wavewalletdk-worker.js", runtimeBaseUrl).href,
  };
}

function walletEngine(): WalletEngine {
  if (!engine) {
    engine = createWebWalletEngine({
      ...runtimeUrls(),
      config: defaultConfig("signet"),
      autoStart: true,
    });
  }
  return engine;
}

export function WaveSetup({ onClose }: { onClose?: () => void }) {
  const [ready, setReady] = useState<WalletEngine | null>(null);
  const [bootError, setBootError] = useState("");

  useEffect(() => {
    if (!window.crossOriginIsolated) {
      setBootError("The wallet needs this page to load on its own. Isolation is not on, so the wallet cannot start.");
      return;
    }
    try {
      setReady(walletEngine());
    } catch (error) {
      setBootError(error instanceof Error ? error.message : "The wallet did not start.");
    }
  }, []);

  if (!ready) {
    return <p className="text-sm leading-relaxed text-muted">{bootError || "Starting the wallet. The first open takes a moment."}</p>;
  }

  return (
    <WavelengthProvider engine={ready}>
      <SetupForm onClose={onClose} />
    </WavelengthProvider>
  );
}

function WalletMoneyNote() {
  return (
    <p className="mt-3 text-sm leading-relaxed text-muted">
      The address you get looks like a normal bitcoin address. Someone tips you by sending bitcoin to it. That money does not stay on the address the way a normal wallet does. It is swept into this wallet, and from here you spend it as Lightning. If you want ordinary bitcoin in a normal wallet again, you move it out to an address you choose. You cannot spend it by handing someone this same address. This wallet is on a practice network right now. Do not send real bitcoin here. Those coins would be on the wrong network.
    </p>
  );
}

function SetupForm({ onClose }: { onClose?: () => void }) {
  const { phase, error } = useWallet();
  const { create, createPending, createError } = useWalletCreate();
  const { unlock, unlockPending, unlockError } = useWalletUnlock();
  const { deposit, depositPending, depositError } = useWalletDeposit();
  const { user } = useSupabaseAuth();
  const existing = useParty((state) => state.users.find((item) => item.id === user?.id)?.tipAddress ?? "");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [mnemonic, setMnemonic] = useState<string[] | null>(null);
  const [kept, setKept] = useState(false);
  const [address, setAddress] = useState(existing);
  const [status, setStatus] = useState("");

  async function publish(nextAddress: string) {
    if (!user) return;
    const message = await saveWaveTip(user.id, nextAddress, true);
    if (message) {
      setStatus(message);
      return;
    }
    setAddress(nextAddress);
    localStorage.setItem(
      "plugin-party-wave-tip",
      JSON.stringify({ userId: user.id, address: nextAddress, enabled: true, at: Date.now() }),
    );
    useParty.setState((state) => ({
      users: state.users.map((item) =>
        item.id === user.id ? { ...item, tipAddress: nextAddress, tippingEnabled: true } : item,
      ),
    }));
    setStatus("Tipping is on. This address stays on your profile.");
  }

  async function onCreate() {
    setStatus("");
    if (password.length < 8) {
      setStatus("Use at least 8 characters.");
      return;
    }
    if (password !== confirm) {
      setStatus("Those passwords don't match.");
      return;
    }
    const result = await create({ password });
    setMnemonic(result.mnemonic);
  }

  async function onUnlock() {
    setStatus("");
    await unlock({ password });
  }

  async function onDeposit() {
    setStatus("");
    if (existing) {
      await publish(existing);
      return;
    }
    const result = await deposit();
    await publish(result.address);
  }

  if (address && status.startsWith("Tipping is on")) {
    return (
      <div>
        <p className="text-sm text-muted">{status}</p>
        <div className="mt-4">
          <TipQr value={address} />
        </div>
        <p className="mt-3 break-all text-sm font-semibold">{address}</p>
        <WalletMoneyNote />
        {onClose ? (
          <GhostButton type="button" className="mt-4" onClick={onClose}>
            Done
          </GhostButton>
        ) : (
          <Link to="/profile/$userId" params={{ userId: user?.id ?? "" }} className="mt-4 inline-block text-sm font-semibold text-tan">
            Back to my profile
          </Link>
        )}
      </div>
    );
  }

  return (
    <div>
      {phase === "needsWallet" && !mnemonic ? (
        <p className="text-sm leading-relaxed text-muted">
          Pick a password, and store the seed somewhere safe. It is shown once. Plugin Party never stores it, never holds the keys, and cannot recover it. Tips sent here go to this wallet that you own through your key, not through Plugin Party or any other Intermediary. If you'd rather use something else, close this and add a link, handle, or address on your profile.
        </p>
        <WalletMoneyNote />
      ) : null}
      {phase === "loading" || phase === "runtimeReady" || phase === "starting" || phase === "syncing" ? (
        <p className="mt-4 text-sm text-muted">Starting the wallet…</p>
      ) : null}
      {phase === "needsWallet" && !mnemonic ? (
        <form
          className="mt-4 flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void onCreate();
          }}
        >
          <TextInput type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Password" aria-label="Password" />
          <TextInput type="password" value={confirm} onChange={(event) => setConfirm(event.target.value)} placeholder="Confirm password" aria-label="Confirm password" />
          <PrimaryButton type="submit" disabled={createPending}>
            {createPending ? "Creating…" : "Create wallet"}
          </PrimaryButton>
        </form>
      ) : null}
      {mnemonic ? (
        <div className="mt-4">
          <p className="text-sm font-semibold">Save this seed</p>
          <ol className="mt-3 grid grid-cols-2 gap-2 text-sm">
            {mnemonic.map((word, index) => (
              <li key={`${word}-${index}`} className="border-2 border-line bg-bg px-2 py-1">
                <span className="mr-2 text-muted">{index + 1}</span>
                {word}
              </li>
            ))}
          </ol>
          <label className="mt-4 flex items-start gap-2 text-sm">
            <input type="checkbox" checked={kept} onChange={(event) => setKept(event.target.checked)} className="mt-1" />
            I saved this seed somewhere that is not Plugin Party.
          </label>
          <PrimaryButton type="button" className="mt-4" disabled={!kept || depositPending} onClick={() => void onDeposit()}>
            {depositPending ? "Getting address…" : "Show my receive address"}
          </PrimaryButton>
        </div>
      ) : null}
      {phase === "locked" ? (
        <form
          className="mt-4 flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void onUnlock();
          }}
        >
          <p className="text-sm text-muted">This browser already has a bitcoin wallet. Enter its password to use the same one.</p>
          <TextInput type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Password" aria-label="Password" />
          <PrimaryButton type="submit" disabled={unlockPending}>
            {unlockPending ? "Unlocking…" : "Unlock wallet"}
          </PrimaryButton>
        </form>
      ) : null}
      {phase === "ready" && !mnemonic ? (
        <PrimaryButton type="button" className="mt-4" disabled={depositPending} onClick={() => void onDeposit()}>
          {depositPending ? "Getting address…" : "Show my receive address"}
        </PrimaryButton>
      ) : null}
      {status ? <p className="mt-3 text-sm text-tan">{status}</p> : null}
      {createError ? <p className="mt-3 text-sm text-tan">{createError.message}</p> : null}
      {unlockError ? <p className="mt-3 text-sm text-tan">{unlockError.message}</p> : null}
      {depositError ? <p className="mt-3 text-sm text-tan">{depositError.message}</p> : null}
      {error ? <p className="mt-3 text-sm text-tan">{error.message}</p> : null}
      <GhostButton type="button" className="mt-4" onClick={() => (onClose ? onClose() : window.close())}>
        Close
      </GhostButton>
    </div>
  );
}
