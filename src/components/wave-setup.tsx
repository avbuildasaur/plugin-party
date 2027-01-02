import { useCallback, useEffect, useMemo, useRef, useState, type ClipboardEvent, type FormEvent } from "react";
import { useWallet, useWalletActivity, useWalletBalance, useWalletCreate, useWalletDeposit, useWalletEngine, useWalletInfo, useWalletReceive, useWalletRecovery, useWalletRefresh, useWalletRestore, useWalletUnlock } from "@lightninglabs/wavelength-react";
import { ArrowDownLeft, ArrowUpRight } from "lucide-react";
import { GhostButton, PrimaryButton, TextInput } from "@/components/ui";
import { TipQr } from "@/components/tip-qr";
import { WalletKeeper } from "@/components/wallet-keeper";
import { WalletSlot } from "@/components/wallet-slot";
import { WaveSpend } from "@/components/wave-spend";
import { MAINNET_ACCOUNT_CAP_SAT, MAINNET_VTXO_CAP_SAT, accountHoldLine, isMainnetBoardingAddress } from "@/lib/bitcoin-address";
import { payableInvoice } from "@/lib/bolt11";
import { currentBtcUsd } from "@/lib/btc-rate";
import { legacyWalletOwner, readWalletOwner, rememberWalletOwner, thisPhoneHasWallet, walletGeneration, walletReplaceDecision, walletScreen } from "@/lib/account-wallet";
import { clearShownSeed, discardStoredSeeds, holdShownSeed, isSeedConfirmed, markSeedConfirmed, peekShownSeed } from "@/lib/seed-confirm";
import { formatUsd } from "@/lib/job-board";
import { boardingAddressesInText, boardingAddressesInTx, boardingPending } from "@/lib/boarding-pending";
import { payKeyPublic, signInvoice } from "@/lib/pay-key";
import { saveWaveTip } from "@/lib/remote";
import { listOwnStanding, markAccountWallet, publishPayKey, readAccountWallet, replaceStanding } from "@/lib/standing-invoice";
import { useParty } from "@/lib/store";
import { useSupabaseAuth } from "@/lib/supabase-auth";
import { esploraBaseUrl, replaceUnconfirmedWallet } from "@/lib/wallet-engine";

export function WaveSetup({ onClose }: { onClose?: () => void }) {
  return (
    <WalletSlot>
      <SetupForm onClose={onClose} />
    </WalletSlot>
  );
}

const BOARDING_KEY = "plugin-party-boarding-addresses";

function rememberedBoardingAddress(userId: string): string {
  try {
    const own = JSON.parse(localStorage.getItem(`plugin-party-wave-tip:${userId}`) ?? "null") as { address?: unknown } | null;
    if (typeof own?.address === "string") return own.address;
    if (legacyWalletOwner() !== userId) return "";
    const parsed = JSON.parse(localStorage.getItem("plugin-party-wave-tip") ?? "null") as { userId?: unknown; address?: unknown } | null;
    if (parsed?.userId && parsed.userId !== userId) return "";
    return typeof parsed?.address === "string" ? parsed.address : "";
  } catch {
    return "";
  }
}

function rememberedAddresses(userId: string): string[] {
  const found = new Set<string>();
  const single = rememberedBoardingAddress(userId).trim().toLowerCase();
  if (single) found.add(single);
  const keys = [`plugin-party-boarding-addresses:${userId}`];
  if (legacyWalletOwner() === userId) keys.push(BOARDING_KEY);
  for (const key of keys) {
    try {
      const parsed = JSON.parse(localStorage.getItem(key) ?? "[]") as unknown;
      if (!Array.isArray(parsed)) continue;
      for (const item of parsed) {
        if (typeof item === "string") found.add(item.trim().toLowerCase());
      }
    } catch {
      /* The list is only a hint. A broken value is ignored. */
    }
  }
  return [...found];
}

function rememberAddress(userId: string, address: string) {
  const clean = address.trim().toLowerCase();
  if (!isMainnetBoardingAddress(clean) || !userId) return;
  const next = new Set(rememberedAddresses(userId));
  next.add(clean);
  localStorage.setItem(`plugin-party-boarding-addresses:${userId}`, JSON.stringify([...next]));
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

function activityTotal(entries: readonly { amountSat?: number }[]): number {
  return entries.reduce((total, entry) => {
    const amount = Math.floor(Math.abs(Number(entry.amountSat ?? 0)));
    return Number.isFinite(amount) && amount > 0 ? total + amount : total;
  }, 0);
}

function balanceTotal(balance: { confirmedSat?: number; pendingInSat?: number; pendingOutSat?: number; creditAvailableSat?: number; creditReservedSat?: number } | null): number | null {
  if (!balance) return null;
  return [balance.confirmedSat, balance.pendingInSat, balance.pendingOutSat, balance.creditAvailableSat, balance.creditReservedSat].reduce(
    (total: number, value) => total + Math.max(0, Math.floor(Number(value) || 0)),
    0,
  );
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

function WalletBalance({ userId, addresses }: { userId: string; addresses: string[] }) {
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
    if (found.size > 0) {
      for (const item of rememberedAddresses(userId)) {
        if (isMainnetBoardingAddress(item)) found.add(item);
      }
    }
    addressesFromWallet(activity, found, txids);
    return { addresses: [...found], txids: [...txids] };
  }, [activity, addresses, userId]);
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
    for (const item of found) rememberAddress(userId, item);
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
  }, [activity, engine, phase, userId, watchedKey]);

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
        <div className="min-w-0 border-r-2 border-line px-4 py-4 sm:px-5">
          <p className="flex items-center gap-1 text-xs font-medium uppercase tracking-[0.16em] text-muted">
            <ArrowDownLeft className="h-3.5 w-3.5 shrink-0 text-lime" aria-hidden />
            Incoming
          </p>
          <p className="mt-1 font-display text-3xl font-bold tabular-nums text-lime">{figuresKnown ? incoming.toLocaleString("en-US") : "—"}</p>
          <p className="mt-1 text-xs text-muted">{figuresKnown ? formatUsd(incoming) : "sats"}</p>
        </div>
        <div className="min-w-0 px-4 py-4 sm:px-5">
          <p className="flex items-center gap-1 text-xs font-medium uppercase tracking-[0.16em] text-muted">
            <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-tan" aria-hidden />
            Outgoing
          </p>
          <p className="mt-1 font-display text-3xl font-bold tabular-nums">{figuresKnown ? outgoing.toLocaleString("en-US") : "—"}</p>
          <p className="mt-1 text-xs text-muted">{figuresKnown ? formatUsd(outgoing) : "sats"}</p>
        </div>
      </div>
      <button
        type="button"
        onClick={() => void onRefresh()}
        disabled={refreshPending}
        className="w-full border-t-2 border-line px-4 py-3 text-center text-xs font-bold uppercase tracking-[0.12em] text-lime disabled:opacity-40"
      >
        {refreshPending ? "Refreshing…" : "Refresh"}
      </button>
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
  const { user } = useSupabaseAuth();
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
      const checked = payableInvoice(result.invoice, sats, Date.now());
      const publicKey = checked ? await payKeyPublic() : null;
      const signature = checked && publicKey && (await publishPayKey(publicKey)) ? await signInvoice(checked.invoice) : null;
      const rows = signature ? await listOwnStanding() : [];
      const drop = rows.filter((row) => row.amountSat === sats && !row.consumed).map((row) => row.id);
      const saved = Boolean(user && checked && signature && (await replaceStanding(drop, { userId: user.id, amountSat: sats, invoice: checked.invoice, expiresAtMs: checked.expiresAtMs, signature })));
      setNote(saved ? "This amount can now be tipped by name until the invoice expires, about an hour." : "The invoice was created, but a tip by name cannot use it yet.");
    } catch (error) {
      setNote(error instanceof Error ? error.message : "Could not create a Lightning invoice.");
    }
  }

  return (
    <div>
      <h3 className="font-display text-xl font-bold">Receive over Lightning</h3>
      <p className="mt-2 text-sm leading-relaxed text-muted">{accountHoldLine(currentBtcUsd())}</p>
      <p className="mt-2 text-sm leading-relaxed text-muted">
        This amount can be tipped by name until it expires, about an hour after you create it. Leave the wallet open and it is renewed.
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
  if (/already exists|wallet exists/i.test(message)) {
    return "This browser already has a wallet. Enter its password. The seed is for a browser that does not have the wallet yet.";
  }
  if (/runtime has exited|exited during start|worker error|worker stopped/i.test(message)) {
    return "The wallet stopped before it could be created. Nothing was saved. The password is still here. Tap Create wallet again.";
  }
  return message;
}

function shownFailure(logs: readonly { message?: string }[], failure: unknown): string {
  const message = failure instanceof Error ? failure.message : "The wallet did not start.";
  const detail = [...logs].reverse().find((entry) => entry.message && entry.message !== message)?.message ?? "";
  const text = walletErrorText(message);
  if (!detail || text.includes(detail)) return text;
  return `${text} ${detail}`;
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
  const { phase, error, start } = useWallet();
  const engine = useWalletEngine();
  const info = useWalletInfo();
  const { create, createPending, createError } = useWalletCreate();
  const { restore, restorePending, restoreError } = useWalletRestore();
  const { unlock, unlockPending, unlockError } = useWalletUnlock();
  const { deposit, depositPending, depositError } = useWalletDeposit();
  const { refresh } = useWalletRefresh();
  const walletBalance = useWalletBalance();
  const walletActivity = useWalletActivity();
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
  const [accountWallet, setAccountWallet] = useState<{ known: boolean; address: string; checked: boolean }>({ known: false, address: "", checked: false });
  const [phoneHasWallet, setPhoneHasWallet] = useState<boolean | null>(null);
  const [separateWallet, setSeparateWallet] = useState(false);
  const [chainSat, setChainSat] = useState<number | null>(null);
  const [booting, setBooting] = useState(false);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const checks = useMemo(() => (mnemonic ? seedChecks(mnemonic) : []), [mnemonic]);
  const replaced = Boolean(user && !mnemonic && walletGeneration(user.id) > 0 && !isSeedConfirmed(user.id));
  const localAddress = replaced || !isMainnetBoardingAddress(existing) ? "" : existing;
  const accountKnown = !replaced && (accountWallet.known || Boolean(localAddress));
  const accountChecked = replaced || accountWallet.checked || Boolean(localAddress);
  const savedAddress = accountWallet.address || localAddress;
  const resolved = walletScreen(phase, accountKnown, accountChecked, phoneHasWallet);
  const heldScreen = useRef(resolved);
  if (resolved.lead !== "wait") heldScreen.current = resolved;
  const screen = booting && resolved.lead === "wait" ? heldScreen.current : resolved;
  const runtimeDown = phase === "error" || phase === "stopped";
  const showRestore = restoring && !mnemonic && phase !== "ready" && phase !== "syncing";
  const showCreate = screen.offerCreate && !showRestore && !mnemonic && (!screen.differentWallet || separateWallet);

  useEffect(() => {
    discardStoredSeeds();
  }, []);

  useEffect(() => {
    if (!user) return;
    const words = peekShownSeed(user.id);
    if (words?.length) setMnemonic(words);
  }, [user]);

  useEffect(() => {
    if (isMainnetBoardingAddress(existing)) setAddress(existing);
  }, [existing]);

  useEffect(() => {
    if (!user || phase !== "ready") {
      setChainSat(null);
      return;
    }
    let live = true;
    setChainSat(null);
    const found = new Set<string>();
    for (const item of [existing, address, ...rememberedAddresses(user.id)]) {
      const clean = item.trim().toLowerCase();
      if (isMainnetBoardingAddress(clean)) found.add(clean);
    }
    void (async () => {
      try {
        if (found.size === 0) {
          if (live) setChainSat(0);
          return;
        }
        const pending = await boardingPending([...found], esploraBaseUrl());
        if (!live) return;
        setChainSat(pending.incomingSat + pending.confirmedUnspentSat);
      } catch {
        if (live) setChainSat(null);
      }
    })();
    return () => {
      live = false;
    };
  }, [user, phase, existing, address]);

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

  useEffect(() => {
    if (!user) return;
    let live = true;
    void readAccountWallet(user.id).then((record) => {
      if (!live) return;
      setAccountWallet({ known: record.known, address: record.address, checked: true });
    });
    return () => {
      live = false;
    };
  }, [user]);

  useEffect(() => {
    if (!user) return;
    let live = true;
    void thisPhoneHasWallet(user.id).then((found) => {
      if (live) setPhoneHasWallet(found);
    });
    return () => {
      live = false;
    };
  }, [user]);

  useEffect(() => {
    if (!user) return;
    if (phase !== "locked" && phase !== "ready" && phase !== "syncing") return;
    if (readWalletOwner() !== user.id) return;
    void markAccountWallet(user.id);
  }, [user, phase]);
  const seedMatches = Boolean(
    mnemonic && checks.length > 0 && checks.every((index) => (answers[index] ?? "").trim().toLowerCase() === mnemonic[index]?.toLowerCase()),
  );
  const seedConfirmed = Boolean(user && isSeedConfirmed(user.id));
  const activitySat = activityTotal(walletActivity);
  const balanceSat = balanceTotal(walletBalance);
  const replaceDecision = walletReplaceDecision({ phase, balanceSat, activitySat, chainSat });
  const needsNewSeed = !replaced && !mnemonic && !seedConfirmed && replaceDecision === "replace";
  const showUnlock = screen.offerUnlock && !showRestore && !mnemonic && !separateWallet && !needsNewSeed;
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
    rememberWalletOwner(user.id);
    localStorage.setItem(
      `plugin-party-wave-tip:${user.id}`,
      JSON.stringify({ userId: user.id, address: nextAddress, enabled: true, at: Date.now() }),
    );
    if (!legacyWalletOwner() || legacyWalletOwner() === user.id) {
      localStorage.setItem(
        "plugin-party-wave-tip",
        JSON.stringify({ userId: user.id, address: nextAddress, enabled: true, at: Date.now() }),
      );
    }
    useParty.setState((state) => ({
      users: state.users.map((item) =>
        item.id === user.id ? { ...item, tipAddress: nextAddress, tippingEnabled: true } : item,
      ),
    }));
    setAccountWallet((current) => ({ ...current, known: true, address: nextAddress, checked: true }));
    void markAccountWallet(user.id);
    setMnemonic(null);
    setAnswers({});
    setStatus("Tipping is on. This address stays on your profile.");
  }

  async function bootRuntime(force = false) {
    const current = phaseRef.current;
    const up = current === "needsWallet" || current === "locked" || current === "ready" || current === "syncing" || current === "restoring";
    if (up && !force) return;
    setBooting(true);
    try {
      await start();
    } finally {
      setBooting(false);
    }
  }

  async function withRuntime<T>(run: () => Promise<T>): Promise<T> {
    await bootRuntime();
    try {
      return await run();
    } catch (failure) {
      if (!(failure instanceof Error) || !/runtime has exited|exited during start|worker error|worker stopped/i.test(failure.message)) throw failure;
      await bootRuntime(true);
      return await run();
    }
  }

  async function createWith(next: string) {
    setStatus("Creating the wallet in this browser…");
    pauseAutoAddress.current = true;
    try {
      const result = await withRuntime(() => create({ password: next }));
      if (!result.mnemonic?.length) {
        pauseAutoAddress.current = false;
        setStatus("The wallet did not return a seed. Nothing was saved, and there is no address yet.");
        return;
      }
      setMnemonic(result.mnemonic);
      if (user) holdShownSeed(user.id, result.mnemonic);
      setKept(false);
      setAnswers({});
      if (user) {
        rememberWalletOwner(user.id);
        setAccountWallet((current) => ({ ...current, known: true, checked: true }));
        void markAccountWallet(user.id);
      }
      setStatus("");
    } catch (failure) {
      pauseAutoAddress.current = false;
      setStatus(shownFailure(engine.getSnapshot().logs, failure));
    }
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
    await createWith(password);
  }

  function forgetLocalAddress(userId: string) {
    localStorage.removeItem(`plugin-party-boarding-addresses:${userId}`);
    localStorage.removeItem(`plugin-party-wave-tip:${userId}`);
    try {
      const parsed = JSON.parse(localStorage.getItem("plugin-party-wave-tip") ?? "null") as { userId?: unknown } | null;
      if (!parsed?.userId || parsed.userId === userId) localStorage.removeItem("plugin-party-wave-tip");
    } catch {
      localStorage.removeItem("plugin-party-wave-tip");
    }
  }

  async function onNewSeed() {
    if (!user) return;
    setStatus("");
    let liveChain = chainSat;
    let liveBalance = balanceSat;
    let liveActivity = activitySat;
    if (phaseRef.current === "ready") {
      try {
        await refresh();
      } catch {
        // The replacement still uses whatever balance is actually known.
      }
      const snapshot = engine.getSnapshot();
      liveBalance = balanceTotal(snapshot.balance);
      liveActivity = activityTotal(snapshot.activity);
      const found = new Set<string>();
      for (const item of [existing, address, ...rememberedAddresses(user.id)]) {
        const clean = item.trim().toLowerCase();
        if (isMainnetBoardingAddress(clean)) found.add(clean);
      }
      try {
        if (found.size === 0) liveChain = 0;
        else {
          const pending = await boardingPending([...found], esploraBaseUrl());
          liveChain = pending.incomingSat + pending.confirmedUnspentSat;
        }
      } catch {
        liveChain = null;
      }
    }
    const decision = walletReplaceDecision({ phase: phaseRef.current, balanceSat: liveBalance, activitySat: liveActivity, chainSat: liveChain });
    if (decision !== "replace") {
      setChainSat(liveChain);
      setStatus(decision === "keep" ? "This wallet has a balance, so it was not replaced." : "The balance is not confirmed as 0 yet, so the wallet was not replaced.");
      return;
    }
    clearShownSeed();
    forgetLocalAddress(user.id);
    setAccountWallet({ known: false, address: "", checked: true });
    setAddress("");
    try {
      await replaceUnconfirmedWallet(user.id);
      window.location.reload();
    } catch (failure) {
      setStatus(failure instanceof Error ? failure.message : "The old wallet could not be replaced.");
    }
  }

  function openRestore() {
    setRestoring(true);
    setSeparateWallet(false);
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
      await withRuntime(() => restore({ password, mnemonic: words, recoverState: true }));
      setSeedFields(blankSeed(seedLength));
      setPassword("");
      setConfirm("");
      setRestoring(false);
      setRestoreStep("words");
      setSeparateWallet(false);
      if (user) {
        rememberWalletOwner(user.id);
        markSeedConfirmed(user.id);
        setAccountWallet((current) => ({ ...current, known: true, checked: true }));
        void markAccountWallet(user.id);
      }
      setStatus("This browser now has the same wallet as the account. The seed was not saved. The password only unlocks the wallet here. The balance fills in as it is found.");
    } catch (restoreFailure) {
      setStatus(restoreFailure instanceof Error ? walletErrorText(restoreFailure.message) : "That seed did not restore a wallet.");
    }
  }

  async function onUnlock() {
    setStatus("");
    try {
      await withRuntime(() => unlock({ password }));
      if (user) rememberWalletOwner(user.id);
    } catch {
      return;
    }
  }

  const askedForAddress = useRef(false);
  const pauseAutoAddress = useRef(false);
  useEffect(() => {
    if (pauseAutoAddress.current || mnemonic || !user || !isSeedConfirmed(user.id)) return;
    if (askedForAddress.current) return;
    if (phase !== "ready" || !onMainnet || !user) return;
    if (isMainnetBoardingAddress(existing) || isMainnetBoardingAddress(address)) return;
    if (mnemonic && (!kept || !seedMatches)) return;
    askedForAddress.current = true;
    void onDeposit().catch(() => {
      askedForAddress.current = false;
    });
  }, [phase, onMainnet, user, existing, address, mnemonic, kept, seedMatches]);

  async function onDeposit() {
    setStatus("");
    if (!onMainnet) {
      setStatus("This wallet has not confirmed it is on mainnet. No address was published.");
      return;
    }
    if (mnemonic) {
      if (!kept || !seedMatches) {
        setStatus("Enter the requested seed words before receiving real bitcoin.");
        return;
      }
      if (user) markSeedConfirmed(user.id);
      pauseAutoAddress.current = false;
    } else if (!user || !isSeedConfirmed(user.id)) {
      setStatus("Confirm the seed before a receive address can be shown.");
      return;
    }
    if (!user) return;
    if (address) rememberAddress(user.id, address);
    const result = await deposit();
    rememberAddress(user.id, result.address);
    if (!isMainnetBoardingAddress(result.address)) {
      setStatus("The wallet returned an address that is not mainnet bitcoin. It was not put on your profile.");
      return;
    }
    await publish(result.address);
  }

  return (
    <div>
      {phase === "ready" || phase === "syncing" || phase === "locked" || phase === "restoring" ? (
        <WalletBalance userId={user?.id ?? ""} addresses={[address, existing]} />
      ) : null}
      <RecoveryBanner />
      {phase === "ready" || phase === "syncing" || phase === "restoring" ? <WalletActivity /> : null}
      {networkKnown && !onMainnet ? <p className="mt-4 text-sm text-tan">This wallet is not running on mainnet. Receiving and sending are turned off.</p> : null}
      {phase === "loading" || phase === "runtimeReady" || phase === "starting" || (phase === "needsWallet" && !accountChecked) ? (
        <p className="mt-4 text-sm text-muted">{phase === "needsWallet" ? "Checking whether this account already has a wallet…" : "Starting the wallet…"}</p>
      ) : null}
      {phase === "syncing" ? <p className="mt-4 text-sm text-muted">Syncing with the network…</p> : null}
      {phase === "stopped" && !accountKnown ? <p className="mt-4 text-sm text-muted">Wallet stopped.</p> : null}
      {(phase === "error" || phase === "stopped") && phoneHasWallet !== null && !mnemonic ? (
        <p className="mt-4 text-sm leading-relaxed text-fg">
          {phoneHasWallet
            ? "This browser has a wallet saved on it."
            : accountKnown
              ? "This account has a wallet. This browser does not."
              : accountChecked
                ? "This browser does not have a wallet saved on it, and this account does not have one yet."
                : "This browser does not have a wallet saved on it."}
          {phoneHasWallet ? " Enter the password you chose in this browser." : accountKnown ? " Restore it with the seed. A private window counts as a different browser." : ""}
        </p>
      ) : null}
      {savedAddress && seedConfirmed && !mnemonic && phase !== "ready" ? (
        <p className="mt-4 break-all text-sm leading-relaxed text-muted">
          The receive address on this account is <span className="font-semibold text-fg">{savedAddress}</span>.
        </p>
      ) : null}
      {screen.lead === "create" && !showRestore && !mnemonic ? (
        <p className="mt-4 text-sm leading-relaxed text-muted">
          This account does not have a wallet yet. Pick a password for this browser, and store the seed somewhere safe. It is shown once. Signing in on another browser does not bring the wallet with you. A private window counts as another browser. Plugin Party never stores the seed. If you already created a wallet somewhere else, restore it with the seed instead of creating a second one.
        </p>
      ) : null}
      {screen.lead === "restore" && !showRestore && !mnemonic && !separateWallet ? (
        <div className="mt-4 flex flex-col gap-3">
          <p className="text-sm leading-relaxed text-muted">
            {phase === "needsWallet"
              ? "This account already has a wallet. This browser does not have it yet. A private window counts as a different browser, and it does not have it either."
              : "This account already has a wallet. This browser could not open its local copy."}
            {" "}
            Restore it with the seed. That puts the same funds and the same address in this browser. The password you pick only locks it here. Do not create a new wallet unless that seed is gone.
          </p>
          <PrimaryButton type="button" onClick={openRestore}>
            Restore with the seed
          </PrimaryButton>
        </div>
      ) : null}
      {screen.differentWallet && !separateWallet && !showRestore && !mnemonic ? (
        <button
          type="button"
          className="mt-4 text-left text-sm font-semibold text-lime"
          onClick={() => {
            setSeparateWallet(true);
            setStatus("");
          }}
        >
          Create a different wallet
        </button>
      ) : null}
      {separateWallet && !showRestore && !mnemonic ? (
        <div className="mt-4 flex flex-col gap-3">
          <p className="text-sm leading-relaxed text-tan">
            A new wallet is a different wallet. It will not contain the funds from the seed you already have. The address on this account stays as it is until you publish a new one. Only do this if the old seed is gone.
          </p>
          <button
            type="button"
            className="text-left text-sm font-semibold text-lime"
            onClick={() => {
              setSeparateWallet(false);
              setStatus("");
            }}
          >
            Back to the wallet on this account
          </button>
        </div>
      ) : null}
      {showCreate ? (
        <form
          className="mt-4 flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void onCreate();
          }}
        >
          <TextInput type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Password for this browser" aria-label="Password for this browser" autoComplete="new-password" />
          <TextInput type="password" value={confirm} onChange={(event) => setConfirm(event.target.value)} placeholder="Confirm password" aria-label="Confirm password" autoComplete="new-password" />
          <PrimaryButton type="submit" disabled={booting || createPending || (networkKnown && !onMainnet)}>
            {booting || createPending ? "Creating…" : separateWallet ? "Create a different wallet" : "Create wallet"}
          </PrimaryButton>
          {!separateWallet ? (
            <button type="button" className="text-left text-sm font-semibold text-lime" onClick={openRestore}>
              I already have a seed
            </button>
          ) : null}
        </form>
      ) : null}
      {showRestore && restoreStep === "words" ? (
        <form className="mt-4 flex flex-col gap-3" onSubmit={onSeedContinue}>
          <p className="text-sm leading-relaxed text-muted">
            {accountKnown
              ? "Enter the seed for the wallet on this account, in order. This browser then holds the same funds and the same address. A private window needs this too. You can paste the whole seed into the first box. Plugin Party does not keep the words."
              : "Enter each word in its own box, in order. You can paste the whole seed into the first box. The password comes after this, not on this screen. Plugin Party does not keep the words."}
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
              if (accountKnown) setSeparateWallet(true);
            }}
          >
            {accountKnown ? "Create a different wallet instead" : "Create a new wallet instead"}
          </button>
        </form>
      ) : null}
      {showRestore && restoreStep === "password" ? (
        <form
          className="mt-4 flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void onRestore();
          }}
        >
          <p className="text-sm leading-relaxed text-muted">
            Choose a password for this browser only. It locks the wallet on this device. It is not the seed, it will not unlock any other browser, and Plugin Party does not keep it.
          </p>
          <TextInput type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="New password for this browser" aria-label="New password for this browser" autoComplete="new-password" />
          <TextInput type="password" value={confirm} onChange={(event) => setConfirm(event.target.value)} placeholder="Confirm password" aria-label="Confirm password" autoComplete="new-password" />
          <PrimaryButton type="submit" disabled={booting || restorePending || (networkKnown && !onMainnet)}>
            {booting || restorePending ? "Restoring…" : "Restore wallet"}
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
            {separateWallet
              ? "This is a new wallet, not the one already on the account. Write these words down, in order, somewhere that is not Plugin Party. The old funds stay with the old seed. This is the only time these words are shown."
              : "Write these words down, in order, somewhere that is not Plugin Party. Do not close this page until the word check passes. This is the only time the seed is shown. Wavelength does not return it again, and Plugin Party does not keep it. Another browser needs the words you write down. If you close this before the check, the seed is gone and nobody can recover the wallet."}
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
      {showUnlock ? (
        <form
          className="mt-4 flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void onUnlock();
          }}
        >
          <p className="text-sm leading-relaxed text-muted">
            {phase === "locked" || phoneHasWallet === true
              ? "This browser has the wallet. Enter the password you chose for this browser. That password does not travel with the account, and it will not work in another browser."
              : "If you set this wallet up in this browser, enter its password. If this is a new browser or a private window, restore the same wallet with the seed."}
          </p>
          {phase === "locked" ? (
            <p className="text-sm leading-relaxed text-muted">
              This is the mainnet wallet. A practice wallet from earlier is stored separately and this password does not open it. If you forgot this password, restore the same wallet with the seed. The new password only locks this browser. If the seed is gone too, the funds are gone.
            </p>
          ) : runtimeDown ? (
            <button type="button" className="text-left text-sm font-semibold text-lime" onClick={() => window.location.reload()}>
              Try again
            </button>
          ) : null}
          <TextInput type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Password" aria-label="Password" autoComplete="current-password" />
          <PrimaryButton type="submit" disabled={booting || unlockPending}>
            {booting || unlockPending ? "Unlocking…" : "Unlock wallet"}
          </PrimaryButton>
          {screen.offerRestore && screen.lead !== "restore" ? (
            <button type="button" className="text-left text-sm font-semibold text-lime" onClick={openRestore}>
              Restore with the seed
            </button>
          ) : null}
        </form>
      ) : null}
      {phase === "ready" && !mnemonic && seedConfirmed ? (
        <div className="mt-4">
          {onMainnet ? <WalletKeeper /> : null}
          <LightningReceive />
          {address ? (
            <div className="mt-6 border-t-2 border-line pt-4">
              <h3 className="font-display text-xl font-bold">On-chain address</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">
                An unconfirmed payment shows as incoming. Once it is in a block, it is in the balance the next time you open the wallet. Finished jobs are paid to this address, and it does not expire. Tips are separate: those stay open for about an hour after you close the wallet. The sender pays the network fee. A very small amount can cost more to send than it is worth.
              </p>
              <div className="mt-4">
                <TipQr value={address} />
                <p className="mt-3 break-all text-sm font-semibold">{address}</p>
                <p className="mt-2 text-sm leading-relaxed text-muted">
                  {accountHoldLine(currentBtcUsd())} Send at most {MAINNET_VTXO_CAP_SAT.toLocaleString("en-US")} sats at a time.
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
      {needsNewSeed ? (
        <div className="mt-4">
          <PrimaryButton type="button" disabled={booting || createPending} onClick={() => void onNewSeed()}>
            Generate a new seed
          </PrimaryButton>
        </div>
      ) : null}
      {!replaced && !mnemonic && !seedConfirmed && replaceDecision === "keep" ? (
        <p className="mt-4 text-sm leading-relaxed text-tan">This wallet has a balance, so it was not replaced.</p>
      ) : null}
      {status ? <p className="mt-3 text-sm leading-relaxed text-tan">{status}</p> : null}
      {createError ? <p className="mt-3 text-sm text-tan">{walletErrorText(createError.message)}</p> : null}
      {restoreError ? <p className="mt-3 text-sm text-tan">{walletErrorText(restoreError.message)}</p> : null}
      {unlockError ? <p className="mt-3 text-sm text-tan">{walletErrorText(unlockError.message)}</p> : null}
      {depositError && !mnemonic ? <p className="mt-3 text-sm text-tan">{depositError.message}</p> : null}
      {error && ![createError, restoreError, unlockError, depositError].some((item) => item?.message === error.message) ? (
        <p className="mt-3 text-sm text-tan">{walletErrorText(error.message)}</p>
      ) : null}
      <WalletMoneyNote />
      {mnemonic ? null : (
        <GhostButton type="button" className="mt-4" onClick={() => (onClose ? onClose() : window.close())}>
          Close
        </GhostButton>
      )}
    </div>
  );
}
