import { useCallback, useEffect, useMemo, useRef, useState, type ClipboardEvent, type FormEvent } from "react";
import { createWebWalletEngine, defaultConfig } from "@lightninglabs/wavelength-web";
import { WavelengthProvider, useWallet, useWalletActivity, useWalletBalance, useWalletCreate, useWalletDeposit, useWalletEngine, useWalletInfo, useWalletReceive, useWalletRecovery, useWalletRefresh, useWalletRestore, useWalletUnlock } from "@lightninglabs/wavelength-react";
import { ArrowDownLeft, ArrowUpRight } from "lucide-react";
import { GhostButton, PrimaryButton, TextInput } from "@/components/ui";
import { TipQr } from "@/components/tip-qr";
import { WaveSpend } from "@/components/wave-spend";
import { MAINNET_ACCOUNT_CAP_SAT, MAINNET_VTXO_CAP_SAT, isMainnetBoardingAddress } from "@/lib/bitcoin-address";
import { formatUsd } from "@/lib/job-board";
import { boardingAddressesInText, boardingAddressesInTx, boardingPending } from "@/lib/boarding-pending";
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

function esploraBaseUrl(): string {
  const runtime = new URL(runtimeUrls().runtimeBaseUrl);
  const prefix = runtime.pathname.replace(/\/wavewalletdk\/v0\.2\.1\/?$/, "");
  return new URL(`${prefix}/api/esplora`, runtime.origin).href.replace(/\/$/, "");
}

function walletEngine(): WalletEngine {
  if (!engine) {
    engine = createWebWalletEngine({
      ...runtimeUrls(),
      config: defaultConfig("mainnet", {
        allowMainnet: true,
        dataDir: MAINNET_DIR,
        walletEsploraUrl: esploraBaseUrl(),
      }),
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

const BOARDING_KEY = "plugin-party-boarding-addresses";

function rememberedBoardingAddress(): string {
  try {
    const parsed = JSON.parse(localStorage.getItem("plugin-party-wave-tip") ?? "null") as { address?: unknown } | null;
    return typeof parsed?.address === "string" ? parsed.address : "";
  } catch {
    return "";
  }
}

function rememberedAddresses(): string[] {
  const found = new Set<string>();
  const single = rememberedBoardingAddress().trim().toLowerCase();
  if (single) found.add(single);
  try {
    const parsed = JSON.parse(localStorage.getItem(BOARDING_KEY) ?? "[]") as unknown;
    if (Array.isArray(parsed)) {
      for (const item of parsed) {
        if (typeof item === "string") found.add(item.trim().toLowerCase());
      }
    }
  } catch {
    /* The list is only a hint. A broken value is ignored. */
  }
  return [...found];
}

function rememberAddress(address: string) {
  const clean = address.trim().toLowerCase();
  if (!isMainnetBoardingAddress(clean)) return;
  const next = new Set(rememberedAddresses());
  next.add(clean);
  localStorage.setItem(BOARDING_KEY, JSON.stringify([...next]));
}

function addressesFromWallet(value: unknown, into: Set<string>, txids: Set<string>) {
  if (!value || typeof value !== "object") return;
  if (Array.isArray(value)) {
    for (const item of value) addressesFromWallet(item, into, txids);
    return;
  }
  const record = value as {
    kind?: unknown;
    activity?: { entries?: unknown };
    entries?: unknown;
    progress?: { txid?: unknown };
  };
  if (record.kind === "deposit") {
    for (const address of boardingAddressesInText(JSON.stringify(record))) into.add(address);
    const txid = typeof record.progress?.txid === "string" ? record.progress.txid.trim().toLowerCase() : "";
    if (/^[a-f0-9]{64}$/.test(txid)) txids.add(txid);
  }
  const entries = record.activity?.entries ?? record.entries;
  if (Array.isArray(entries)) {
    for (const item of entries) addressesFromWallet(item, into, txids);
  }
}

function confirmedDepositSat(entries: readonly { kind?: string; amountSat?: number; status?: string; progress?: { phase?: string; confirmationHeight?: number; txid?: string } }[]): number {
  let total = 0;
  for (const entry of entries) {
    if (entry.kind !== "deposit") continue;
    const amount = Number(entry.amountSat ?? 0);
    const height = Number(entry.progress?.confirmationHeight ?? 0);
    const phase = entry.progress?.phase ?? "";
    const seen = entry.status === "complete" || phase === "confirmed" || height > 0 || Boolean(entry.progress?.txid);
    if (!seen || !Number.isFinite(amount) || amount <= 0) continue;
    total += Math.floor(amount);
  }
  return total;
}

function unconfirmedActivitySat(entries: readonly { kind?: string; amountSat?: number; status?: string; progress?: { phase?: string; confirmationHeight?: number } }[]): { receive: number; deposit: number } {
  let receive = 0;
  let deposit = 0;
  for (const entry of entries) {
    if (entry.status !== "pending") continue;
    const amount = Math.abs(Math.floor(Number(entry.amountSat ?? 0)));
    if (!Number.isFinite(amount) || amount <= 0) continue;
    const phase = (entry.progress?.phase ?? "").toLowerCase();
    const height = Number(entry.progress?.confirmationHeight ?? 0);
    if (height > 0 || phase === "confirmed" || phase === "settling") continue;
    if (entry.kind === "receive") receive += amount;
    else if (entry.kind === "deposit" && (phase === "waiting_for_payment" || phase === "waiting_for_confirmation" || phase === "request_created")) deposit += amount;
  }
  return { receive, deposit };
}

function confirmedHistorySat(rows: Array<{ amountSat?: number; confirmationHeight?: number; status?: string }>): number {
  let total = 0;
  for (const row of rows) {
    const amount = Number(row.amountSat ?? 0);
    const height = Number(row.confirmationHeight ?? 0);
    const status = (row.status ?? "").toLowerCase();
    const confirmed = height > 0 || status === "confirmed" || status === "complete";
    if (!confirmed || !Number.isFinite(amount) || amount <= 0) continue;
    total += Math.floor(amount);
  }
  return total;
}

function WalletBalance({ addresses }: { addresses: string[] }) {
  const { phase } = useWallet();
  const balance = useWalletBalance();
  const activity = useWalletActivity();
  const { refresh, refreshPending, refreshError } = useWalletRefresh();
  const [chainIn, setChainIn] = useState(0);
  const [chainOut, setChainOut] = useState(0);
  const [settledOnAddress, setSettledOnAddress] = useState(0);
  const [chainReady, setChainReady] = useState(false);
  const [chainError, setChainError] = useState(false);
  const engine = useWalletEngine();
  const [indexedConfirmed, setIndexedConfirmed] = useState(0);
  const nudged = useRef(false);
  const watched = useMemo(() => {
    const found = new Set<string>();
    const txids = new Set<string>();
    for (const item of addresses) {
      const clean = item.trim().toLowerCase();
      if (isMainnetBoardingAddress(clean)) found.add(clean);
    }
    for (const item of rememberedAddresses()) {
      if (isMainnetBoardingAddress(item)) found.add(item);
    }
    addressesFromWallet(activity, found, txids);
    return { addresses: [...found], txids: [...txids] };
  }, [activity, addresses]);
  const watchedKey = `${watched.addresses.join(" ")}|${watched.txids.join(" ")}`;

  const loadChain = useCallback(async () => {
    const [addressPart, txidPart] = watchedKey.split("|");
    const found = new Set<string>(addressPart ? addressPart.split(" ") : []);
    const txids = new Set<string>(txidPart ? txidPart.split(" ") : []);
    let indexed = confirmedDepositSat(activity);
    if (phase === "ready") {
      try {
        const listed = await engine.list({
          view: "activity",
          pendingOnly: false,
          kinds: ["deposit", "receive", "send", "exit"],
          limit: 100,
          offset: 0,
          cursor: "",
        });
        addressesFromWallet(listed, found, txids);
        indexed = Math.max(indexed, confirmedDepositSat(listed.activity?.entries ?? []));
        const chain = await engine.list({
          view: "onchain",
          pendingOnly: false,
          kinds: [],
          limit: 100,
          offset: 0,
          cursor: "",
        });
        indexed = Math.max(indexed, confirmedHistorySat(chain.onchain?.txs ?? []));
      } catch {
        /* Address stats still count if the history call fails. */
      }
    }
    const explorer = esploraBaseUrl();
    const discovered = await Promise.all([...txids].map((txid) => boardingAddressesInTx(explorer, txid)));
    for (const group of discovered) {
      for (const address of group) found.add(address);
    }
    for (const item of found) rememberAddress(item);
    try {
      const next = await boardingPending([...found], explorer);
      setIndexedConfirmed(indexed);
      setChainIn(next.incomingSat);
      setChainOut(next.outgoingSat);
      setSettledOnAddress(next.confirmedUnspentSat);
      setChainReady(true);
      setChainError(false);
    } catch {
      setIndexedConfirmed(indexed);
      setChainError(true);
    }
  }, [activity, engine, phase, watchedKey]);

  useEffect(() => {
    void loadChain();
  }, [loadChain]);

  useEffect(() => {
    if (nudged.current || phase !== "ready" || settledOnAddress <= 0) return;
    nudged.current = true;
    void refresh().catch(() => undefined);
  }, [phase, settledOnAddress, refresh]);

  async function onRefresh() {
    setChainError(false);
    const chain = loadChain();
    const wallet = phase === "ready" ? refresh() : Promise.resolve();
    await Promise.all([chain, wallet.catch(() => undefined)]);
  }

  const known = phase === "ready" && balance !== null;
  const pendingIn = known ? (balance?.pendingInSat ?? 0) : 0;
  const pendingOut = known ? (balance?.pendingOutSat ?? 0) : 0;
  const spendable = known ? (balance?.confirmedSat ?? 0) : 0;
  const confirmedOnChain = chainReady ? settledOnAddress : 0;
  const waiting = unconfirmedActivitySat(activity);
  const mempool = chainReady ? chainIn : 0;
  // Incoming is only coins that are not in a block yet, or a Lightning payment
  // that has not settled. A confirmed boarding deposit stays in pendingInSat
  // until the sweep, and that amount belongs in the balance.
  const incoming = waiting.receive + Math.max(mempool, waiting.deposit);
  const boardingFromWallet = Math.max(0, pendingIn - incoming);
  const extra = Math.max(confirmedOnChain, boardingFromWallet, spendable === 0 && confirmedOnChain === 0 ? indexedConfirmed : 0);
  const sameCoins = spendable > 0 && extra > 0 && (pendingIn === 0 || spendable >= extra);
  const owned = sameCoins ? Math.max(spendable, extra) : spendable + extra;
  const loading = !known && extra === 0;
  const outgoing = pendingOut > 0 ? pendingOut : chainReady && chainOut > 0 && chainOut !== confirmedOnChain && chainOut !== extra ? chainOut : 0;
  const figuresKnown = known || chainReady || extra > 0;

  return (
    <section className="border-2 border-line bg-surface">
      <div className="px-5 py-8 text-center">
        <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted">Balance</p>
        <p className="mt-3 font-display text-5xl font-bold tabular-nums leading-none text-fg sm:text-6xl">
          {loading ? "—" : owned.toLocaleString("en-US")}
          <span className="ml-2 align-baseline text-2xl font-bold text-lime sm:text-3xl">sats</span>
        </p>
        <p className="mt-3 font-display text-2xl font-bold tabular-nums text-tan">{loading ? "Loading" : formatUsd(owned)}</p>
        {known && owned !== spendable ? (
          <p className="mx-auto mt-4 max-w-md text-sm leading-relaxed text-muted">
            Spendable {spendable.toLocaleString("en-US")} sats. The rest is confirmed and still settling into the part you can send.
          </p>
        ) : null}
        {incoming > 0 ? (
          <p className="mx-auto mt-4 max-w-md text-sm leading-relaxed text-muted">Incoming is unconfirmed. It moves into the balance once it is in a block.</p>
        ) : null}
      </div>
      <div className="grid grid-cols-2 border-t-2 border-line">
        <div className="border-r-2 border-line px-4 py-4 sm:px-5">
          <p className="flex items-center gap-1 text-xs font-medium uppercase tracking-[0.16em] text-muted">
            <ArrowDownLeft className="h-3.5 w-3.5 text-lime" aria-hidden />
            Incoming
          </p>
          <p className="mt-1 font-display text-3xl font-bold tabular-nums text-lime">{figuresKnown ? incoming.toLocaleString("en-US") : "—"}</p>
          <p className="mt-1 text-xs text-muted">{figuresKnown ? formatUsd(incoming) : "sats"}</p>
        </div>
        <div className="px-4 py-4 sm:px-5">
          <div className="flex items-start justify-between gap-2">
            <p className="flex items-center gap-1 text-xs font-medium uppercase tracking-[0.16em] text-muted">
              <ArrowUpRight className="h-3.5 w-3.5 text-tan" aria-hidden />
              Outgoing
            </p>
            <button
              type="button"
              onClick={() => void onRefresh()}
              disabled={refreshPending}
              className="shrink-0 text-xs font-bold uppercase tracking-[0.12em] text-lime disabled:opacity-40"
            >
              {refreshPending ? "…" : "Refresh"}
            </button>
          </div>
          <p className="mt-1 font-display text-3xl font-bold tabular-nums">{figuresKnown ? outgoing.toLocaleString("en-US") : "—"}</p>
          <p className="mt-1 text-xs text-muted">{figuresKnown ? formatUsd(outgoing) : "sats"}</p>
        </div>
      </div>
      {refreshError || chainError ? (
        <p className="border-t-2 border-line px-4 py-3 text-sm text-tan sm:px-5">Could not refresh the public explorer.</p>
      ) : null}
    </section>
  );
}

function WalletActivity() {
  const activity = useWalletActivity();
  const rows = activity.slice(0, 8);
  return (
    <section className="mt-4 border-2 border-line">
      <h3 className="border-b-2 border-line px-4 py-3 font-display text-lg font-bold">Activity</h3>
      {rows.length === 0 ? (
        <p className="px-4 py-3 text-sm text-muted">No activity yet.</p>
      ) : (
        <ul>
          {rows.map((entry) => {
            const amount = Math.abs(entry.amountSat);
            const inbound = entry.amountSat >= 0;
            const reason = entry.status === "failed" && entry.failureReason ? `: ${entry.failureReason}` : "";
            return (
              <li key={entry.id} className="flex items-baseline justify-between gap-3 border-b-2 border-line px-4 py-3 text-sm last:border-b-0">
                <span className="capitalize text-muted">
                  {entry.kind} · {entry.status}
                  {reason}
                </span>
                <span className={inbound ? "font-semibold tabular-nums text-lime" : "font-semibold tabular-nums"}>
                  {inbound ? "+" : "−"}
                  {amount.toLocaleString("en-US")}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function RecoveryBanner() {
  const { recovery, acknowledge } = useWalletRecovery();
  if (recovery.status === "idle") return null;
  if (recovery.status === "restoring") {
    return <p className="mt-4 text-sm leading-relaxed text-muted">Restoring your balance and history. This can take a few minutes. The balance fills in as it is found.</p>;
  }
  if (recovery.status === "done") {
    return (
      <p className="mt-4 text-sm leading-relaxed text-muted">
        Wallet restored. Recovered {recovery.result.recoveredVTXOs.toLocaleString("en-US")} VTXOs.{" "}
        <button type="button" className="font-semibold text-lime" onClick={acknowledge}>
          Dismiss
        </button>
      </p>
    );
  }
  return (
    <p className="mt-4 text-sm leading-relaxed text-tan">
      {recovery.walletUsable ? "The balance scan did not finish. The wallet still works, and the balance may be missing something." : recovery.error.message}{" "}
      <button type="button" className="font-semibold text-lime" onClick={acknowledge}>
        Dismiss
      </button>
    </p>
  );
}

function LightningReceive() {
  const { receive, receivePending, receiveError } = useWalletReceive();
  const [amount, setAmount] = useState("");
  const [invoice, setInvoice] = useState("");
  const [note, setNote] = useState("");

  async function onCreate(event: FormEvent) {
    event.preventDefault();
    const sats = Number(amount.trim());
    if (!Number.isSafeInteger(sats) || sats < 1 || sats > MAINNET_VTXO_CAP_SAT) {
      setNote(`Use a whole number of sats, up to ${MAINNET_VTXO_CAP_SAT.toLocaleString("en-US")}.`);
      return;
    }
    setNote("");
    try {
      const result = await receive({ amountSat: sats, memo: "Plugin Party" });
      if (!result.invoice?.toLowerCase().startsWith("lnbc")) {
        setNote("The wallet did not return a Lightning invoice. Nothing was published.");
        return;
      }
      setInvoice(result.invoice);
    } catch (error) {
      setNote(error instanceof Error ? error.message : "Could not create a Lightning invoice.");
    }
  }

  return (
    <div>
      <h3 className="font-display text-xl font-bold">Receive over Lightning</h3>
      <p className="mt-2 text-sm leading-relaxed text-muted">
        This can be the first payment. You set the amount, someone pays the invoice, and it lands in the balance without a boarding address or a miner.
      </p>
      <form className="mt-3 flex flex-col gap-3 sm:flex-row" onSubmit={(event) => void onCreate(event)}>
        <TextInput
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
          inputMode="numeric"
          placeholder="Amount in sats"
          aria-label="Lightning amount in sats"
          className="sm:max-w-48"
        />
        <PrimaryButton type="submit" disabled={receivePending}>
          {receivePending ? "Creating…" : "Create invoice"}
        </PrimaryButton>
      </form>
      {invoice ? (
        <div className="mt-4">
          <TipQr value={invoice} />
          <p className="mt-3 break-all text-sm font-semibold">{invoice}</p>
        </div>
      ) : null}
      {note ? <p className="mt-3 text-sm text-tan">{note}</p> : null}
      {receiveError ? <p className="mt-3 text-sm text-tan">{receiveError.message}</p> : null}
    </div>
  );
}

function WalletMoneyNote() {
  return (
    <div className="mt-3 space-y-3 text-sm leading-relaxed text-muted">
      <p>
        A Lightning invoice is the fast way in. The first payment can be Lightning. It does not go to the bc1 address, and it does not wait on a miner. The bc1 address still works. An unconfirmed payment shows as incoming. Once it is in a block, it shows in the balance. A sweep then runs in the background so the same coins can be spent as Lightning. That sweep does not change the balance number.
      </p>
      <p>
        This is real bitcoin, on mainnet. A tip cannot be undone. The address looks like a normal bitcoin address, and it starts with bc1. Someone tips you by sending bitcoin to it, and they pay the miner fee for that transaction. The coins do not stay on that address the way they would in a normal wallet. They are swept into this wallet. From here you spend them as Lightning, or you move them out to a normal bitcoin address you choose. You cannot spend them by handing someone this same address.
      </p>
      <p>
        One payment into this wallet can be at most {MAINNET_VTXO_CAP_SAT.toLocaleString("en-US")} sats. The wallet holds at most {MAINNET_ACCOUNT_CAP_SAT.toLocaleString("en-US")} sats. A larger send can fail to arrive. When you spend, you pay a separate fee, and you see it before you confirm. A practice wallet from before is not this wallet, and its address is not a place to send real bitcoin.
      </p>
    </div>
  );
}

const SEED_LENGTHS = [12, 15, 18, 21, 24] as const;
type SeedLength = (typeof SEED_LENGTHS)[number];

function blankSeed(length: SeedLength): string[] {
  return Array.from({ length }, () => "");
}

function isSeedLength(value: number): value is SeedLength {
  return (SEED_LENGTHS as readonly number[]).includes(value);
}

function walletErrorText(message: string): string {
  if (/Failed to fetch|tip height|mempool\.staging/i.test(message)) {
    return "The wallet could not reach the bitcoin network. Wait a moment and try again.";
  }
  return message;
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
  const [restoreStep, setRestoreStep] = useState<"words" | "password">("words");
  const [seedLength, setSeedLength] = useState<SeedLength>(12);
  const [seedFields, setSeedFields] = useState<string[]>(() => blankSeed(12));
  const [address, setAddress] = useState(isMainnetBoardingAddress(existing) ? existing : "");
  const [status, setStatus] = useState("");
  const checks = useMemo(() => (mnemonic ? seedChecks(mnemonic) : []), [mnemonic]);

  useEffect(() => {
    if (isMainnetBoardingAddress(existing)) setAddress(existing);
  }, [existing]);

  useEffect(() => {
    if (!user) return;
    const onStorage = (event: StorageEvent) => {
      if (event.key !== "plugin-party-wave-tip") return;
      void useParty.getState().refreshFromServer({
        id: user.id,
        name: user.email?.split("@")[0] || "You",
        email: user.email ?? "",
      });
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [user]);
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

  function openRestore() {
    setRestoring(true);
    setRestoreStep("words");
    setSeedLength(12);
    setSeedFields(blankSeed(12));
    setPassword("");
    setConfirm("");
    setStatus("");
  }

  function onSeedPaste(event: ClipboardEvent<HTMLInputElement>, index: number) {
    const pasted = event.clipboardData.getData("text").trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (pasted.length < 2) return;
    event.preventDefault();
    if (isSeedLength(pasted.length)) {
      setSeedLength(pasted.length);
      setSeedFields(pasted);
      return;
    }
    setSeedFields((current) => {
      const next = [...current];
      for (let offset = 0; offset < pasted.length && index + offset < next.length; offset += 1) {
        next[index + offset] = pasted[offset] ?? "";
      }
      return next;
    });
  }

  function onSeedContinue(event: FormEvent) {
    event.preventDefault();
    const cleaned = seedFields.map((word) => word.trim().toLowerCase());
    if (cleaned.some((word) => word.length === 0)) {
      setStatus("Enter every word, in order.");
      return;
    }
    if (cleaned.some((word) => !/^[a-z]+$/.test(word))) {
      setStatus("Seed words are letters only.");
      return;
    }
    setSeedFields(cleaned);
    setPassword("");
    setConfirm("");
    setStatus("");
    setRestoreStep("password");
  }

  async function onRestore() {
    setStatus("");
    const words = seedFields.map((word) => word.trim().toLowerCase());
    if (!isSeedLength(words.length) || words.some((word) => !/^[a-z]+$/.test(word))) {
      setRestoreStep("words");
      setStatus("Enter every word, in order.");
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
      setSeedFields(blankSeed(seedLength));
      setPassword("");
      setConfirm("");
      setRestoring(false);
      setRestoreStep("words");
      setStatus("Wallet restored in this browser. The seed was not saved by Plugin Party. Check the balance below once the search finishes.");
    } catch (restoreFailure) {
      setStatus(restoreFailure instanceof Error ? walletErrorText(restoreFailure.message) : "That seed did not restore a wallet.");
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
    if (address) rememberAddress(address);
    const result = await deposit();
    rememberAddress(result.address);
    if (!isMainnetBoardingAddress(result.address)) {
      setStatus("The wallet returned an address that is not mainnet bitcoin. It was not put on your profile.");
      return;
    }
    await publish(result.address);
  }

  return (
    <div>
      <WalletBalance addresses={[address, existing]} />
      <RecoveryBanner />
      {phase === "ready" || phase === "syncing" || phase === "restoring" ? <WalletActivity /> : null}
      {networkKnown && !onMainnet ? <p className="mt-4 text-sm text-tan">This wallet is not running on mainnet. Receiving and sending are turned off.</p> : null}
      {phase === "needsWallet" && !mnemonic && !restoring ? (
        <p className="mt-4 text-sm leading-relaxed text-muted">
          Pick a password, and store the seed somewhere safe. It is shown once. Plugin Party never stores it, never holds the keys, and cannot recover it. Tips sent here go to this wallet that you own through your key, not through Plugin Party or any other Intermediary. If you'd rather use something else, close this and add a link, handle, or address on your profile.
        </p>
      ) : null}
      {phase === "loading" || phase === "runtimeReady" || phase === "starting" ? <p className="mt-4 text-sm text-muted">Starting the wallet…</p> : null}
      {phase === "syncing" ? <p className="mt-4 text-sm text-muted">Syncing with the network…</p> : null}
      {phase === "stopped" ? <p className="mt-4 text-sm text-muted">Wallet stopped.</p> : null}
      {phase === "error" && error ? <p className="mt-4 text-sm text-tan">{error.message}</p> : null}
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
          <button type="button" className="text-left text-sm font-semibold text-lime" onClick={openRestore}>
            I already have a seed
          </button>
        </form>
      ) : null}
      {phase === "needsWallet" && restoring && !mnemonic && restoreStep === "words" ? (
        <form className="mt-4 flex flex-col gap-3" onSubmit={onSeedContinue}>
          <p className="text-sm leading-relaxed text-muted">
            Enter each word in its own box, in order. You can paste the whole seed into the first box. The password comes after this, not on this screen. Plugin Party does not keep the words.
          </p>
          <div className="flex flex-wrap gap-2">
            {SEED_LENGTHS.map((length) => (
              <button
                key={length}
                type="button"
                onClick={() => {
                  setSeedLength(length);
                  setSeedFields((current) => {
                    const next = blankSeed(length);
                    for (let index = 0; index < Math.min(current.length, length); index += 1) next[index] = current[index] ?? "";
                    return next;
                  });
                  setStatus("");
                }}
                className={
                  length === seedLength
                    ? "h-9 border-2 border-lime bg-lime px-3 text-xs font-bold text-ink"
                    : "h-9 border-2 border-line px-3 text-xs font-bold text-muted"
                }
              >
                {length}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {seedFields.map((word, index) => (
              <label key={index} className="block">
                <span className="mb-1 block text-xs tabular-nums text-muted">{index + 1}</span>
                <TextInput
                  value={word}
                  onChange={(event) =>
                    setSeedFields((current) => current.map((item, itemIndex) => (itemIndex === index ? event.target.value : item)))
                  }
                  onPaste={(event) => onSeedPaste(event, index)}
                  aria-label={`Seed word ${index + 1}`}
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  autoComplete="off"
                  className="font-mono"
                />
              </label>
            ))}
          </div>
          <PrimaryButton type="submit">Continue</PrimaryButton>
          <button
            type="button"
            className="text-left text-sm font-semibold text-lime"
            onClick={() => {
              setRestoring(false);
              setSeedFields(blankSeed(12));
              setStatus("");
            }}
          >
            Create a new wallet instead
          </button>
        </form>
      ) : null}
      {phase === "needsWallet" && restoring && !mnemonic && restoreStep === "password" ? (
        <form
          className="mt-4 flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void onRestore();
          }}
        >
          <p className="text-sm leading-relaxed text-muted">
            Choose a password for this browser. It only locks the wallet on this device. It is not the seed, and Plugin Party does not keep it.
          </p>
          <TextInput type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="New password for this browser" aria-label="New password for this browser" autoComplete="new-password" />
          <TextInput type="password" value={confirm} onChange={(event) => setConfirm(event.target.value)} placeholder="Confirm password" aria-label="Confirm password" autoComplete="new-password" />
          <PrimaryButton type="submit" disabled={restorePending || (networkKnown && !onMainnet)}>
            {restorePending ? "Restoring…" : "Restore wallet"}
          </PrimaryButton>
          <button
            type="button"
            className="text-left text-sm font-semibold text-lime"
            onClick={() => {
              setRestoreStep("words");
              setPassword("");
              setConfirm("");
              setStatus("");
            }}
          >
            Back to the seed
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
          <PrimaryButton type="button" className="mt-4 h-auto flex-col gap-0 py-2 leading-tight" disabled={!kept || !seedMatches || depositPending || !onMainnet} onClick={() => void onDeposit()}>
            <span>{depositPending ? "Getting address…" : "Show my receive address"}</span>
            <span className="text-xs font-semibold">1,000 sats minimum for an on-chain payment</span>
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
          <LightningReceive />
          {address ? (
            <div className="mt-6 border-t-2 border-line pt-4">
              <h3 className="font-display text-xl font-bold">On-chain address</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">
                An unconfirmed payment shows as incoming. Once it is in a block, it is in the balance, and it is not shown as incoming anymore. The sender pays the network fee. Leave this wallet unlocked so the coins can be swept on the next round. That sweep does not change the balance. A very small amount can cost more to sweep than it is worth.
              </p>
              <div className="mt-4">
                <TipQr value={address} />
                <p className="mt-3 break-all text-sm font-semibold">{address}</p>
                <p className="mt-2 text-sm leading-relaxed text-muted">
                  Send at most {MAINNET_VTXO_CAP_SAT.toLocaleString("en-US")} sats at a time. This wallet holds at most {MAINNET_ACCOUNT_CAP_SAT.toLocaleString("en-US")} sats.
                </p>
              </div>
            </div>
          ) : null}
          <PrimaryButton type="button" className="mt-4 h-auto flex-col gap-0 py-2 leading-tight" disabled={depositPending || !onMainnet} onClick={() => void onDeposit()}>
            <span>{depositPending ? "Getting address…" : address ? "Refresh my receive address" : "Show my receive address"}</span>
            <span className="text-xs font-semibold">1,000 sats minimum for an on-chain payment</span>
          </PrimaryButton>
          {onMainnet ? <WaveSpend /> : null}
        </div>
      ) : null}
      {status ? <p className="mt-3 text-sm leading-relaxed text-tan">{status}</p> : null}
      {createError ? <p className="mt-3 text-sm text-tan">{walletErrorText(createError.message)}</p> : null}
      {restoreError ? <p className="mt-3 text-sm text-tan">{walletErrorText(restoreError.message)}</p> : null}
      {unlockError ? <p className="mt-3 text-sm text-tan">{walletErrorText(unlockError.message)}</p> : null}
      {depositError ? <p className="mt-3 text-sm text-tan">{depositError.message}</p> : null}
      {error ? <p className="mt-3 text-sm text-tan">{walletErrorText(error.message)}</p> : null}
      <WalletMoneyNote />
      {mnemonic ? null : (
        <GhostButton type="button" className="mt-4" onClick={() => (onClose ? onClose() : window.close())}>
          Close
        </GhostButton>
      )}
    </div>
  );
}
