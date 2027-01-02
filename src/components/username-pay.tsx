import { useEffect, useRef, useState } from "react";
import { useWallet, useWalletPrepareSend, useWalletSend, useWalletUnlock } from "@lightninglabs/wavelength-react";
import type { PrepareSendResult } from "@lightninglabs/wavelength-core";
import { WalletDesktopOnly, WalletSlot } from "@/components/wallet-slot";
import { GhostButton, PrimaryButton, TextInput } from "@/components/ui";
import { payableInvoice } from "@/lib/bolt11";
import { usdRateIsApproximate } from "@/lib/btc-rate";
import { previewPathPrefix } from "@/lib/preview-path-prefix";
import { notePayWaiting } from "@/lib/payments/ledger";
import { thisDeviceCannotRunWallet } from "@/lib/wallet-device";
import {
  claimBounty,
  createTipRequest,
  markTipRequest,
  paymentError,
  peekBounty,
  peekStanding,
  readPayPubkey,
  readTipRequest,
  signedInvoice,
  standingHoldOpen,
} from "@/lib/standing-invoice";

function quoteStillGood(quote: PrepareSendResult): boolean {
  if (!quote.expiresAtUnix) return true;
  return Date.now() / 1000 < quote.expiresAtUnix - 5;
}

export function walletPayHref(input: { requestId?: string; jobId?: string }): string {
  const params = new URLSearchParams();
  if (input.requestId) params.set("request", input.requestId);
  else if (input.jobId) params.set("job", input.jobId);
  const prefix = typeof window === "undefined" ? "" : (previewPathPrefix(window.location.hostname, window.location.pathname) ?? "");
  const query = params.toString();
  return `${prefix}/wallet${query ? `?${query}` : ""}`;
}

function OpenWalletTab({ recipientId, amountSat, jobId }: { recipientId: string; amountSat: number; jobId?: string }) {
  const [opening, setOpening] = useState(false);
  async function open() {
    setOpening(true);
    try {
      if (jobId) {
        window.open(walletPayHref({ jobId }), "_blank", "noopener,noreferrer");
        return;
      }
      const created = await createTipRequest(recipientId, amountSat);
      if (!created || "missing" in created) return;
      window.open(walletPayHref({ requestId: created.id }), "_blank", "noopener,noreferrer");
    } finally {
      setOpening(false);
    }
  }
  return (
    <button
      type="button"
      onClick={() => void open()}
      disabled={opening}
      className="mt-3 inline-flex h-11 items-center border-2 border-lime bg-lime px-4 text-sm font-bold text-ink disabled:opacity-50"
    >
      {opening ? "Opening…" : "Open My Wallet to pay"}
    </button>
  );
}

export function UsernamePay(props: {
  recipientId: string;
  recipientName: string;
  amountSat: number;
  dollarsLabel: string;
  jobId?: string;
  onPaid?: () => void;
  onCancel?: () => void;
}) {
  const [isolated, setIsolated] = useState<boolean | null>(null);
  const [phone, setPhone] = useState(false);

  useEffect(() => {
    const blocked = thisDeviceCannotRunWallet();
    setPhone(blocked);
    setIsolated(blocked ? false : window.crossOriginIsolated);
  }, []);

  if (isolated === null) return <p className="mt-4 text-sm text-muted">Opening My Wallet…</p>;
  if (phone) return <div className="mt-4"><WalletDesktopOnly /></div>;
  if (!isolated) {
    return (
      <div className="mt-4">
        <p className="text-sm leading-relaxed text-muted">The wallet needs this page to load on its own. Isolation is not on, so the wallet cannot start.</p>
        <OpenWalletTab recipientId={props.recipientId} amountSat={props.amountSat} jobId={props.jobId} />
      </div>
    );
  }

  return (
    <WalletSlot>
      <PaySession {...props} />
    </WalletSlot>
  );
}

function PaySession({
  recipientId,
  recipientName,
  amountSat,
  dollarsLabel,
  jobId,
  onPaid,
  onCancel,
}: {
  recipientId: string;
  recipientName: string;
  amountSat: number;
  dollarsLabel: string;
  jobId?: string;
  onPaid?: () => void;
  onCancel?: () => void;
}) {
  const { phase } = useWallet();
  const { unlock, unlockPending, unlockError } = useWalletUnlock();
  const { prepare } = useWalletPrepareSend();
  const { sendPrepared, sendPending } = useWalletSend();
  const [password, setPassword] = useState("");
  const [note, setNote] = useState("");
  const [quote, setQuote] = useState<PrepareSendResult | null>(null);
  const [waiting, setWaiting] = useState(false);
  const [sent, setSent] = useState(false);
  const invoiceRef = useRef("");
  const signatureRef = useRef("");
  const pubkeyRef = useRef("");
  const requestRef = useRef("");
  const modeRef = useRef<"standing" | "bounty" | "request" | "">("");
  const sending = useRef(false);
  const started = useRef(false);
  const claimedOnce = useRef(false);

  async function review(invoice: string) {
    const checked = payableInvoice(invoice, amountSat, Date.now());
    if (!checked) {
      invoiceRef.current = "";
      setWaiting(false);
      setQuote(null);
      setNote("That payment expired. Nothing left your wallet.");
      return;
    }
    try {
      const next = await prepare({ invoice: checked.invoice });
      if (!next?.sendIntentId || next.amountSat !== amountSat) {
        invoiceRef.current = "";
        setWaiting(false);
        setQuote(null);
        setNote("The amount did not match. Nothing was sent.");
        return;
      }
      invoiceRef.current = checked.invoice;
      setWaiting(false);
      setQuote(next);
      setNote("");
    } catch (error) {
      invoiceRef.current = "";
      setWaiting(false);
      setQuote(null);
      setNote(paymentError(error));
    }
  }

  async function begin() {
    setNote("");
    setQuote(null);
    setWaiting(false);
    invoiceRef.current = "";
    signatureRef.current = "";
    pubkeyRef.current = "";
    requestRef.current = "";
    modeRef.current = "";
    const pubkey = await readPayPubkey(recipientId);
    if (pubkey) pubkeyRef.current = pubkey;
    const peeked = jobId ? await peekBounty(jobId, amountSat) : await peekStanding(recipientId, amountSat);
    if (pubkey && peeked && "invoice" in peeked) {
      const checked = await signedInvoice(peeked.invoice, amountSat, Date.now(), pubkey, peeked.sig);
      if (checked) {
        modeRef.current = jobId ? "bounty" : "standing";
        signatureRef.current = peeked.sig;
        await review(checked.invoice);
        return;
      }
    }
    const created = await createTipRequest(recipientId, amountSat);
    if (!created) {
      setNote("That request didn't start. Nothing left your wallet.");
      return;
    }
    if ("missing" in created) {
      setNote("That payment isn't ready yet. Nothing left your wallet.");
      return;
    }
    requestRef.current = created.id;
    modeRef.current = "request";
    setWaiting(true);
    void notePayWaiting(recipientId);
  }

  useEffect(() => {
    if (phase !== "ready" || started.current) return;
    started.current = true;
    void begin();
    // The amount is fixed for this payment. Unlock is what starts it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  useEffect(() => {
    if (!waiting) return;
    const timer = window.setInterval(() => {
      const id = requestRef.current;
      if (!id || quote) return;
      void readTipRequest(id).then(async (row) => {
        if (!row || requestRef.current !== id) return;
        if (row.expiresAtMs <= Date.now()) {
          requestRef.current = "";
          setWaiting(false);
          void markTipRequest(id, "expired");
          setNote("That request expired. Nothing left your wallet.");
          return;
        }
        if (row.status === "invoice_ready" && row.invoice && row.signature && row.amountSat === amountSat) {
          if (!pubkeyRef.current) {
            const key = await readPayPubkey(recipientId);
            if (!key || requestRef.current !== id) return;
            pubkeyRef.current = key;
          }
          const checked = await signedInvoice(row.invoice, amountSat, Date.now(), pubkeyRef.current, row.signature);
          if (!checked || requestRef.current !== id) {
            requestRef.current = "";
            setWaiting(false);
            setNote("That payment did not match this account. Nothing left your wallet.");
            return;
          }
          modeRef.current = "request";
          signatureRef.current = row.signature;
          void review(checked.invoice);
        }
      });
    }, 3000);
    return () => window.clearInterval(timer);
  }, [waiting, quote, amountSat]);

  async function confirm() {
    if (sending.current || sendPending || phase !== "ready") return;
    const held = quote;
    const invoice = invoiceRef.current;
    if (!held || !quoteStillGood(held) || held.amountSat !== amountSat) {
      setQuote(null);
      setNote("That quote expired. Nothing was sent.");
      return;
    }
    if (!payableInvoice(invoice, amountSat, Date.now())) {
      setQuote(null);
      invoiceRef.current = "";
      setNote("That payment expired. Nothing was sent.");
      return;
    }
    sending.current = true;
    try {
      const signed = await signedInvoice(invoice, amountSat, Date.now(), pubkeyRef.current, signatureRef.current);
      if (!signed) {
        setQuote(null);
        invoiceRef.current = "";
        setNote("That payment did not match this account. Nothing was sent.");
        return;
      }
      let claimed = false;
      if (modeRef.current === "bounty" && jobId) claimed = await claimBounty(jobId, amountSat, invoice);
      else if (modeRef.current === "standing") {
        if (!(await standingHoldOpen(recipientId, amountSat, invoice))) {
          setQuote(null);
          invoiceRef.current = "";
          setNote("That quote expired. Nothing was sent.");
          return;
        }
        claimed = true;
      } else if (modeRef.current === "request" && requestRef.current) claimed = await markTipRequest(requestRef.current, "paid");
      if (!claimed) {
        setQuote(null);
        invoiceRef.current = "";
        setNote("That payment was already used. Nothing left your wallet.");
        return;
      }
      claimedOnce.current = true;
      await sendPrepared(held);
      invoiceRef.current = "";
      setQuote(null);
      setSent(true);
      setNote("Sent. This cannot be undone.");
      onPaid?.();
    } catch (error) {
      setQuote(null);
      invoiceRef.current = "";
      setNote(paymentError(error));
    } finally {
      sending.current = false;
    }
  }

  const fee = quote ? (quote.feeKnown ? `${quote.expectedFeeSat.toLocaleString("en-US")} sats` : `about ${quote.expectedFeeSat.toLocaleString("en-US")} sats`) : "";
  const fresh = quote ? quoteStillGood(quote) : false;

  return (
    <div className="mt-4">
      {phase === "needsWallet" ? <p className="text-sm leading-relaxed text-muted">Set up My Wallet before sending. Nothing has left your wallet.</p> : null}
      {phase === "locked" && !quote ? (
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void unlock({ password }).then(() => setPassword("")).catch(() => setPassword(""));
          }}
        >
          <p className="text-sm leading-relaxed text-muted">Enter the wallet password. Nothing has left your wallet.</p>
          <TextInput type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Password" aria-label="Password" autoComplete="current-password" />
          <PrimaryButton type="submit" disabled={unlockPending || password.length === 0}>
            {unlockPending ? "Unlocking…" : "Unlock"}
          </PrimaryButton>
          {unlockError ? <p className="text-sm text-tan">{paymentError(unlockError)}</p> : null}
        </form>
      ) : null}
      {phase !== "needsWallet" && phase !== "locked" && phase !== "ready" && !quote ? <p className="text-sm text-muted">Opening My Wallet…</p> : null}
      {waiting ? (
        <p className="text-sm leading-relaxed text-muted">
          {jobId
            ? "Waiting for them to accept this payout. Nothing has left your wallet. If their wallet is closed, it can accept this for about an hour after they next open it."
            : `Waiting for ${recipientName} to accept ${amountSat.toLocaleString("en-US")} sats. Nothing has left your wallet. If their wallet is closed, this amount can be accepted for about an hour after they next open it.`}
        </p>
      ) : null}
      {quote ? (
        <div className="border-2 border-line bg-bg p-3">
          <p className="text-sm font-semibold">{recipientName}</p>
          <p className="mt-2 font-display text-3xl font-bold">{dollarsLabel}</p>
          <p className="text-sm text-muted">
            {amountSat.toLocaleString("en-US")} sats{usdRateIsApproximate() ? " Approximate." : ""}
          </p>
          <p className="mt-2 text-sm">Fee: {fee}</p>
          <p className="mt-2 text-sm">This cannot be undone.</p>
          {!fresh ? <p className="mt-2 text-sm text-tan">This quote expired. Nothing was sent.</p> : null}
          {phase === "locked" ? (
            <form
              className="mt-3 flex flex-col gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                void unlock({ password }).then(() => setPassword("")).catch(() => setPassword(""));
              }}
            >
              <TextInput type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Password" aria-label="Password" autoComplete="current-password" />
              <GhostButton type="submit" disabled={unlockPending || password.length === 0}>
                {unlockPending ? "Unlocking…" : "Unlock"}
              </GhostButton>
            </form>
          ) : null}
          <div className="mt-3 flex flex-wrap gap-2">
            <PrimaryButton type="button" disabled={sendPending || phase !== "ready" || !fresh} onClick={() => void confirm()}>
              {sendPending ? "Sending…" : "Confirm and send"}
            </PrimaryButton>
            <GhostButton
              type="button"
              disabled={sendPending}
              onClick={() => {
                if (sending.current) return;
                setQuote(null);
                invoiceRef.current = "";
                setNote("Nothing left your wallet.");
                onCancel?.();
              }}
            >
              Discard
            </GhostButton>
          </div>
        </div>
      ) : null}
      {note ? <p className="mt-3 text-sm leading-relaxed text-tan">{note}</p> : null}
      {sent || claimedOnce.current ? null : note && !quote && !waiting && phase === "ready" ? (
        <GhostButton
          type="button"
          className="mt-3"
          onClick={() => {
            started.current = false;
            void begin();
          }}
        >
          Try again
        </GhostButton>
      ) : null}
    </div>
  );
}
