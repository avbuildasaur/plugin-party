import { useEffect, useMemo, useState } from "react";
import { createWebWalletEngine, defaultConfig } from "@lightninglabs/wavelength-web";
import { WavelengthProvider, useWallet, useWalletCreate, useWalletDeposit, useWalletInfo, useWalletRestore, useWalletUnlock } from "@lightninglabs/wavelength-react";
import { Link } from "@tanstack/react-router";
import { GhostButton, PrimaryButton, TextInput } from "@/components/ui";
import { TipQr } from "@/components/tip-qr";
import { WaveSpend } from "@/components/wave-spend";
import { MAINNET_ACCOUNT_CAP_SAT, MAINNET_VTXO_CAP_SAT, isMainnetBoardingAddress } from "@/lib/bitcoin-address";
import { previewPathPrefix } from "@/lib/preview-path-prefix";
import { saveWaveTip } from "@/lib/remote";
import { useParty } from "@/lib/store";
import { useSupabaseAuth } from "@/lib/supabase-auth";
import type { WalletEngine } from "@lightninglabs/wavelength-core";

let engine: WalletEngine | null = null;

const PORT_ID_PREFIX = /^\/hds-[a-z0-9]+-\d+-[a-z0-9]+(?=\/|$)/i;
const MAINNET_DIR = "plugin-party-mainnet";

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
      config: defaultConfig("mainnet", { allowMainnet: true, dataDir: MAINNET_DIR }),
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
    <div className="mt-3 space-y-3 text-sm leading-relaxed text-muted">
      <p>
        This is real bitcoin, on mainnet. A tip cannot be undone. The address looks like a normal bitcoin address, and it starts with bc1. Someone tips you by sending bitcoin to it, and they pay the miner fee for that transaction. The coins do not stay on that address the way they would in a normal wallet. They are swept into this wallet. From here you spend them as Lightning, or you move them out to a normal bitcoin address you choose. You cannot spend them by handing someone this same address.
      </p>
      <p>
        One payment into this wallet can be at most {MAINNET_VTXO_CAP_SAT.toLocaleString("en-US")} sats. The wallet holds at most {MAINNET_ACCOUNT_CAP_SAT.toLocaleString("en-US")} sats. A larger send can fail to arrive. When you spend, you pay a separate fee, and you see it before you confirm. A practice wallet from before is not this wallet, and its address is not a place to send real bitcoin.
      </p>
    </div>
  );
}

function seedChecks(words: string[]): number[] {
  let hash = 2166136261;
  for (const char of words.join(" ")) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  const picks = new Set<number>();
  let value = hash >>> 0;
  while (picks.size < 3 && picks.size < words.length) {
    value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
    picks.add(value % words.length);
  }
  return [...picks].sort((left, right) => left - right);
}

function SetupForm({ onClose }: { onClose?: () => void }) {
  const { phase, error } = useWallet();
  const info = useWalletInfo();
  const { create, createPending, createError } = useWalletCreate();
  const { restore, restorePending, restoreError } = useWalletRestore();
  const { unlock, unlockPending, unlockError } = useWalletUnlock();
  const { deposit, depositPending, depositError } = useWalletDeposit();
  const { user } = useSupabaseAuth();
  const existing = useParty((state) => state.users.find((item) => item.id === user?.id)?.tipAddress ?? "");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [mnemonic, setMnemonic] = useState<string[] | null>(null);
  const [kept, setKept] = useState(false);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [restoring, setRestoring] = useState(false);
  const [seedWords, setSeedWords] = useState("");
  const [address, setAddress] = useState(isMainnetBoardingAddress(existing) ? existing : "");
  const [status, setStatus] = useState("");
  const checks = useMemo(() => (mnemonic ? seedChecks(mnemonic) : []), [mnemonic]);
  const seedMatches = Boolean(
    mnemonic && checks.length > 0 && checks.every((index) => (answers[index] ?? "").trim().toLowerCase() === mnemonic[index]?.toLowerCase()),
  );
  const network = info?.network?.toLowerCase() ?? "";
  const networkKnown = network.length > 0;
  const onMainnet = network === "mainnet";

  async function publish(nextAddress: string) {
    if (!user) return;
    if (!isMainnetBoardingAddress(nextAddress)) {
      setStatus("That address is not a mainnet bitcoin address. It was not put on your profile.");
      return;
    }
    if (!onMainnet) {
      setStatus("This wallet has not confirmed it is on mainnet. No address was published.");
      return;
    }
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
    setMnemonic(null);
    setAnswers({});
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
    if (!result.mnemonic?.length) {
      setStatus("The wallet did not return a seed. It was not saved here, and there is no address yet.");
      return;
    }
    setMnemonic(result.mnemonic);
    setKept(false);
    setAnswers({});
  }

  async function onRestore() {
    setStatus("");
    const words = seedWords.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (![12, 15, 18, 21, 24].includes(words.length)) {
      setStatus("A seed is 12, 15, 18, 21, or 24 words.");
      return;
    }
    if (password.length < 8) {
      setStatus("Use at least 8 characters.");
      return;
    }
    if (password !== confirm) {
      setStatus("Those passwords don't match.");
      return;
    }
    try {
      await restore({ password, mnemonic: words, recoverState: true });
      setSeedWords("");
      setPassword("");
      setConfirm("");
      setRestoring(false);
      setStatus("Wallet restored in this browser. The seed was not saved by Plugin Party. Check the balance below once the search finishes.");
    } catch (restoreFailure) {
      setStatus(restoreFailure instanceof Error ? restoreFailure.message : "That seed did not restore a wallet.");
    }
  }

  async function onUnlock() {
    setStatus("");
    await unlock({ password });
  }

  async function onDeposit() {
    setStatus("");
    if (!onMainnet) {
      setStatus("This wallet has not confirmed it is on mainnet. No address was published.");
      return;
    }
    if (mnemonic && (!kept || !seedMatches)) {
      setStatus("Enter the requested seed words before receiving real bitcoin.");
      return;
    }
    const result = await deposit();
    if (!isMainnetBoardingAddress(result.address)) {
      setStatus("The wallet returned an address that is not mainnet bitcoin. It was not put on your profile.");
      return;
    }
    await publish(result.address);
  }

  return (
    <div>
      {networkKnown && !onMainnet ? <p className="text-sm text-tan">This wallet is not running on mainnet. Receiving and sending are turned off.</p> : null}
      {phase === "needsWallet" && !mnemonic && !restoring ? (
        <>
          <p className="text-sm leading-relaxed text-muted">
            Pick a password, and store the seed somewhere safe. It is shown once. Plugin Party never stores it, never holds the keys, and cannot recover it. Tips sent here go to this wallet that you own through your key, not through Plugin Party or any other Intermediary. If you'd rather use something else, close this and add a link, handle, or address on your profile.
          </p>
          <WalletMoneyNote />
        </>
      ) : null}
      {phase === "loading" || phase === "runtimeReady" || phase === "starting" || phase === "syncing" || phase === "restoring" ? (
        <p className="mt-4 text-sm text-muted">{phase === "restoring" ? "Restoring the wallet…" : "Starting the wallet…"}</p>
      ) : null}
      {phase === "needsWallet" && !mnemonic && !restoring ? (
        <form
          className="mt-4 flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void onCreate();
          }}
        >
          <TextInput type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Password" aria-label="Password" autoComplete="new-password" />
          <TextInput type="password" value={confirm} onChange={(event) => setConfirm(event.target.value)} placeholder="Confirm password" aria-label="Confirm password" autoComplete="new-password" />
          <PrimaryButton type="submit" disabled={createPending || (networkKnown && !onMainnet)}>
            {createPending ? "Creating…" : "Create wallet"}
          </PrimaryButton>
          <button type="button" className="text-left text-sm font-semibold text-lime" onClick={() => { setRestoring(true); setStatus(""); }}>
            I already have a seed
          </button>
        </form>
      ) : null}
      {phase === "needsWallet" && restoring && !mnemonic ? (
        <form
          className="mt-4 flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void onRestore();
          }}
        >
          <p className="text-sm leading-relaxed text-muted">
            Type the seed you wrote down. This puts that wallet on this browser and looks up funds that belong to it. Plugin Party does not keep the words. Use this only when this browser does not already have a wallet. If one is already stored here, unlock it instead. A restore will not overwrite it.
          </p>
          <textarea
            value={seedWords}
            onChange={(event) => setSeedWords(event.target.value)}
            rows={4}
            spellCheck={false}
            autoCapitalize="none"
            autoCorrect="off"
            placeholder="twelve or twenty-four words"
            aria-label="Seed words"
            className="w-full border-2 border-line bg-bg px-3 py-2 text-sm text-fg placeholder:text-muted"
          />
          <TextInput type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="New password for this browser" aria-label="New password for this browser" autoComplete="new-password" />
          <TextInput type="password" value={confirm} onChange={(event) => setConfirm(event.target.value)} placeholder="Confirm password" aria-label="Confirm password" autoComplete="new-password" />
          <PrimaryButton type="submit" disabled={restorePending || (networkKnown && !onMainnet)}>
            {restorePending ? "Restoring…" : "Restore wallet"}
          </PrimaryButton>
          <button type="button" className="text-left text-sm font-semibold text-lime" onClick={() => { setRestoring(false); setSeedWords(""); setStatus(""); }}>
            Create a new wallet instead
          </button>
        </form>
      ) : null}
      {mnemonic ? (
        <div className="mt-4">
          <p className="text-sm font-semibold">Save this seed</p>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            Write these words down, in order, somewhere that is not Plugin Party. Do not close this page until the word check passes. This is the only time the seed is shown. If you close it now, the seed is gone and nobody can recover the wallet, including Plugin Party.
          </p>
          <ol className="mt-3 grid grid-cols-2 gap-2 text-sm">
            {mnemonic.map((word, index) => (
              <li key={`${index}-${word}`} className="border-2 border-line bg-bg px-2 py-1">
                <span className="mr-2 text-muted">{index + 1}</span>
                {word}
              </li>
            ))}
          </ol>
          <div className="mt-4 flex flex-col gap-3">
            {checks.map((index) => (
              <TextInput
                key={index}
                value={answers[index] ?? ""}
                onChange={(event) => setAnswers((current) => ({ ...current, [index]: event.target.value }))}
                placeholder={`Word ${index + 1}`}
                aria-label={`Word ${index + 1}`}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                autoComplete="off"
              />
            ))}
          </div>
          <label className="mt-4 flex items-start gap-2 text-sm">
            <input type="checkbox" checked={kept} onChange={(event) => setKept(event.target.checked)} className="mt-1" />
            I saved this seed somewhere that is not Plugin Party.
          </label>
          <PrimaryButton type="button" className="mt-4" disabled={!kept || !seedMatches || depositPending || !onMainnet} onClick={() => void onDeposit()}>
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
          <p className="text-sm leading-relaxed text-muted">This browser already has a bitcoin wallet. Enter its password to use the same one.</p>
          <p className="text-sm leading-relaxed text-muted">
            This is the mainnet wallet. A practice wallet from earlier is stored separately and this password does not open it. If you forgot this password, the seed is the only way back. Remove this site's saved data, open setup again, and choose restore. If the seed is gone too, the funds are gone.
          </p>
          <TextInput type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Password" aria-label="Password" autoComplete="current-password" />
          <PrimaryButton type="submit" disabled={unlockPending}>
            {unlockPending ? "Unlocking…" : "Unlock wallet"}
          </PrimaryButton>
        </form>
      ) : null}
      {phase === "ready" && !mnemonic ? (
        <div className="mt-4">
          <WalletMoneyNote />
          {address ? (
            <div className="mt-4">
              <TipQr value={address} />
              <p className="mt-3 break-all text-sm font-semibold">{address}</p>
              <p className="mt-2 text-sm leading-relaxed text-muted">
                Send at most {MAINNET_VTXO_CAP_SAT.toLocaleString("en-US")} sats at a time. This wallet holds at most {MAINNET_ACCOUNT_CAP_SAT.toLocaleString("en-US")} sats.
              </p>
            </div>
          ) : null}
          <PrimaryButton type="button" className="mt-4" disabled={depositPending || !onMainnet} onClick={() => void onDeposit()}>
            {depositPending ? "Getting address…" : address ? "Refresh my receive address" : "Show my receive address"}
          </PrimaryButton>
          {onMainnet ? <WaveSpend /> : null}
        </div>
      ) : null}
      {status ? <p className="mt-3 text-sm leading-relaxed text-tan">{status}</p> : null}
      {createError ? <p className="mt-3 text-sm text-tan">{createError.message}</p> : null}
      {restoreError ? <p className="mt-3 text-sm text-tan">{restoreError.message}</p> : null}
      {unlockError ? <p className="mt-3 text-sm text-tan">{unlockError.message}</p> : null}
      {depositError ? <p className="mt-3 text-sm text-tan">{depositError.message}</p> : null}
      {error ? <p className="mt-3 text-sm text-tan">{error.message}</p> : null}
      {mnemonic ? null : (
        <GhostButton type="button" className="mt-4" onClick={() => (onClose ? onClose() : window.close())}>
          Close
        </GhostButton>
      )}
    </div>
  );
}
