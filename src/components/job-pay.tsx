import { useEffect, useRef, useState } from "react";
import { useWallet, useWalletPrepareSend, useWalletSend, useWalletUnlock } from "@lightninglabs/wavelength-react";
import type { PrepareSendResult } from "@lightninglabs/wavelength-core";
import { WalletDesktopOnly, WalletSlot } from "@/components/wallet-slot";
import { FieldLabel, GhostButton, PrimaryButton, TextInput } from "@/components/ui";
import { jobQuoteRefusal } from "@/lib/bitcoin-address";
import { thisDeviceCannotRunWallet } from "@/lib/wallet-device";
import { paymentError } from "@/lib/standing-invoice";

function quoteStillGood(quote: PrepareSendResult): boolean {
  if (!quote.expiresAtUnix) return true;
  return Date.now() / 1000 < quote.expiresAtUnix - 5;
}

export function JobPay({
  recipientName,
  address,
  amountSat,
  dollarsLabel,
  onPaid,
  onCancel,
}: {
  recipientName: string;
  address: string;
  amountSat: number;
  dollarsLabel: string;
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

  if (isolated === null) return <p className="mt-3 text-sm text-muted">Opening My Wallet…</p>;
  if (phone) return <div className="mt-3"><WalletDesktopOnly /></div>;
  if (!isolated) {
    return (
      <p className="mt-3 text-sm leading-relaxed text-muted">
        The wallet needs this page to load on its own before it can pay {recipientName}. Nothing has been sent.
      </p>
    );
  }

  return (
    <WalletSlot>
      <JobPaySession
        recipientName={recipientName}
        address={address}
        amountSat={amountSat}
        dollarsLabel={dollarsLabel}
        onPaid={onPaid}
        onCancel={onCancel}
      />
    </WalletSlot>
  );
}

function JobPaySession({
  recipientName,
  address,
  amountSat,
  dollarsLabel,
  onPaid,
  onCancel,
}: {
  recipientName: string;
  address: string;
  amountSat: number;
  dollarsLabel: string;
  onPaid?: () => void;
  onCancel?: () => void;
}) {
  const { phase } = useWallet();
  const { unlock, unlockPending, unlockError } = useWalletUnlock();
  const { prepare, preparePending } = useWalletPrepareSend();
  const { sendPrepared, sendPending } = useWalletSend();
  const [password, setPassword] = useState("");
  const [note, setNote] = useState("");
  const [quote, setQuote] = useState<PrepareSendResult | null>(null);
  const sending = useRef(false);

  useEffect(() => {
    setQuote(null);
    setNote("");
  }, [address, amountSat]);

  async function review() {
    setNote("");
    setQuote(null);
    try {
      const next = await prepare({ onchainAddress: address, amountSat });
      const refusal = jobQuoteRefusal(next ?? { amountSat: 0 }, address, amountSat);
      if (refusal || !next?.sendIntentId) {
        setNote(refusal ?? "The wallet did not return a quote. Nothing was sent.");
        return;
      }
      setQuote(next);
    } catch (error) {
      setNote(paymentError(error));
    }
  }

  async function confirm() {
    if (sending.current || sendPending || !quote || !quoteStillGood(quote)) {
      setNote("That quote expired. Review the payment again. Nothing was sent.");
      setQuote(null);
      return;
    }
    const refusal = jobQuoteRefusal(quote, address, amountSat);
    if (refusal) {
      setNote(refusal);
      setQuote(null);
      return;
    }
    sending.current = true;
    try {
      const result = await sendPrepared(quote);
      if (result.actualAmountSat !== amountSat) {
        setNote(`The wallet moved ${result.actualAmountSat.toLocaleString("en-US")} sats, not the bounty. Check My Wallet before marking it paid.`);
        setQuote(null);
        return;
      }
      onPaid?.();
    } catch (error) {
      setNote(paymentError(error));
      setQuote(null);
    } finally {
      sending.current = false;
    }
  }

  return (
    <div className="mt-3">
      <p className="text-sm leading-relaxed text-muted">
        Pay {recipientName} {dollarsLabel} to their bitcoin address. They do not have to be here, and this still works if the job was finished last week. It waits for a block. You pay the fee. Nothing leaves until you confirm.
      </p>
      <p className="mt-2 break-all text-sm font-semibold">{address}</p>
      {phase === "locked" ? (
        <form
          className="mt-3 flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void unlock({ password });
          }}
        >
          <FieldLabel htmlFor="job-pay-password">Wallet password</FieldLabel>
          <TextInput id="job-pay-password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" />
          <PrimaryButton type="submit" disabled={unlockPending || password.length === 0}>
            {unlockPending ? "Unlocking…" : "Unlock"}
          </PrimaryButton>
          {unlockError ? <p className="text-sm text-tan">{paymentError(unlockError)}</p> : null}
        </form>
      ) : null}
      {phase !== "locked" && phase !== "ready" && phase !== "syncing" ? <p className="mt-2 text-sm text-muted">Opening My Wallet…</p> : null}
      {(phase === "ready" || phase === "syncing") && !quote ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <PrimaryButton type="button" disabled={preparePending} onClick={() => void review()}>
            {preparePending ? "Quoting…" : `Review ${dollarsLabel}`}
          </PrimaryButton>
          {onCancel ? (
            <GhostButton type="button" onClick={onCancel}>
              Cancel
            </GhostButton>
          ) : null}
        </div>
      ) : null}
      {quote ? (
        <div className="mt-3 border-2 border-line bg-surface p-3">
          <p className="text-sm font-semibold">Review this payment. Nothing has been sent.</p>
          <p className="mt-2 text-sm">Amount: {quote.amountSat.toLocaleString("en-US")} sats</p>
          <p className="text-sm">Fee: {quote.feeKnown ? `${quote.expectedFeeSat} sats` : `about ${quote.expectedFeeSat} sats`}</p>
          {quote.expectedFeeSat > amountSat / 2 ? (
            <p className="mt-2 text-sm text-tan">The fee is more than half the payment. You can still send it, and it cannot be undone.</p>
          ) : null}
          {quote.warning ? <p className="mt-2 text-sm text-tan">{quote.warning}</p> : null}
          {!quoteStillGood(quote) ? <p className="mt-2 text-sm text-tan">This quote expired. Review the payment again.</p> : null}
          <div className="mt-3 flex flex-wrap gap-2">
            <PrimaryButton type="button" disabled={sendPending || !quoteStillGood(quote)} onClick={() => void confirm()}>
              {sendPending ? "Sending…" : "Confirm and send"}
            </PrimaryButton>
            <GhostButton type="button" disabled={sendPending} onClick={() => setQuote(null)}>
              Back
            </GhostButton>
          </div>
        </div>
      ) : null}
      {note ? <p className="mt-2 text-sm text-tan">{note}</p> : null}
    </div>
  );
}
