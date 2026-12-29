import { useRef, useState } from "react";
import { useWalletBalance, useWalletPrepareSend, useWalletRecovery, useWalletSend } from "@lightninglabs/wavelength-react";
import type { PrepareSendResult } from "@lightninglabs/wavelength-core";
import { FieldLabel, GhostButton, PrimaryButton, TextInput } from "@/components/ui";
import {
  MAINNET_VTXO_CAP_SAT,
  isMainnetBoardingAddress,
  isMainnetLightningInvoice,
  normalizeLightningInvoice,
} from "@/lib/bitcoin-address";

function sats(value: string): number | null {
  if (!/^[1-9][0-9]*$/.test(value.trim())) return null;
  const amount = Number(value.trim());
  if (!Number.isSafeInteger(amount) || amount > MAINNET_VTXO_CAP_SAT) return null;
  return amount;
}

function quoteStillGood(quote: PrepareSendResult): boolean {
  if (!quote.expiresAtUnix) return true;
  return Date.now() / 1000 < quote.expiresAtUnix - 5;
}

function QuoteReview({
  quote,
  onConfirm,
  onDiscard,
  pending,
  allowLarge,
}: {
  quote: PrepareSendResult;
  onConfirm: () => void;
  onDiscard: () => void;
  pending: boolean;
  allowLarge?: boolean;
}) {
  const fresh = quoteStillGood(quote);
  const tooLarge = !allowLarge && quote.amountSat > MAINNET_VTXO_CAP_SAT;
  const fee = quote.feeKnown ? `${quote.expectedFeeSat} sats` : `about ${quote.expectedFeeSat} sats (estimate)`;
  return (
    <div className="mt-3 border-2 border-line bg-surface p-3">
      <p className="text-sm font-semibold">Review this payment. Nothing has been sent.</p>
      <p className="mt-2 text-sm leading-relaxed">Amount: {quote.amountSat.toLocaleString("en-US")} sats</p>
      <p className="text-sm leading-relaxed">Fee: {fee}</p>
      {quote.totalOutflowKnown ? <p className="text-sm leading-relaxed">Leaves this wallet: {quote.expectedTotalOutflowSat.toLocaleString("en-US")} sats</p> : null}
      {quote.destinationSummary ? <p className="mt-1 break-all text-sm leading-relaxed text-muted">{quote.destinationSummary}</p> : null}
      {quote.warning ? <p className="mt-2 text-sm leading-relaxed text-tan">{quote.warning}</p> : null}
      {!fresh ? <p className="mt-2 text-sm text-tan">This quote expired. Review the payment again.</p> : null}
      {tooLarge ? <p className="mt-2 text-sm text-tan">This payment is above {MAINNET_VTXO_CAP_SAT.toLocaleString("en-US")} sats, so it was not sent.</p> : null}
      <div className="mt-3 flex flex-wrap gap-2">
        <PrimaryButton type="button" disabled={pending || !fresh || tooLarge} onClick={onConfirm}>
          {pending ? "Sending…" : "Confirm and send"}
        </PrimaryButton>
        <GhostButton type="button" disabled={pending} onClick={onDiscard}>
          Discard
        </GhostButton>
      </div>
    </div>
  );
}

export function WaveSpend() {
  const balance = useWalletBalance();
  const { recovery, acknowledge } = useWalletRecovery();
  const { prepare, preparePending, prepareError, resetPrepare } = useWalletPrepareSend();
  const { sendPrepared, sendPending, sendError, resetSend } = useWalletSend();
  const [invoice, setInvoice] = useState("");
  const [address, setAddress] = useState("");
  const [amount, setAmount] = useState("");
  const [sweepAddress, setSweepAddress] = useState("");
  const [sweepArmed, setSweepArmed] = useState(false);
  const [held, setHeld] = useState<{ key: string; quote: PrepareSendResult } | null>(null);
  const [note, setNote] = useState("");
  const sending = useRef(false);

  const confirmed = balance?.confirmedSat ?? 0;

  function discard() {
    setHeld(null);
    resetPrepare();
  }

  async function review(key: string, request: Parameters<typeof prepare>[0]) {
    setNote("");
    setHeld(null);
    resetSend();
    try {
      const quote = await prepare(request);
      if (!quote?.sendIntentId) {
        setNote("The wallet did not return a quote. Nothing was sent.");
        return;
      }
      setHeld({ key, quote });
    } catch (error) {
      setNote(error instanceof Error ? error.message : "The payment could not be quoted.");
    }
  }

  async function confirm() {
    if (sending.current || sendPending) return;
    if (!held || !quoteStillGood(held.quote)) {
      setNote("That quote expired. Review the payment again.");
      discard();
      return;
    }
    if (!held.key.startsWith("sweep:") && held.quote.amountSat > MAINNET_VTXO_CAP_SAT) {
      setNote(`A single payment can be at most ${MAINNET_VTXO_CAP_SAT.toLocaleString("en-US")} sats.`);
      return;
    }
    sending.current = true;
    try {
      const result = await sendPrepared(held.quote);
      setNote(`Sent. ${result.actualAmountSat.toLocaleString("en-US")} sats left this wallet. This cannot be undone.`);
      setHeld(null);
      resetPrepare();
      setSweepArmed(false);
    } catch (error) {
      setNote(error instanceof Error ? error.message : "The payment was not sent. Review it again before retrying.");
      discard();
    } finally {
      sending.current = false;
    }
  }

  return (
    <div className="mt-6 border-t-2 border-line pt-4">
      <h3 className="font-display text-xl font-bold">Spend</h3>
      <p className="mt-2 text-sm leading-relaxed text-muted">
        Confirmed: {confirmed.toLocaleString("en-US")} sats
        {balance ? `. Incoming: ${balance.pendingInSat.toLocaleString("en-US")}. Outgoing: ${balance.pendingOutSat.toLocaleString("en-US")}.` : "."}
      </p>
      <p className="mt-2 text-sm leading-relaxed text-muted">
        Lightning sends and moves to a normal bitcoin address both wait for a quote. Nothing leaves this wallet until you confirm that quote. One payment can be at most {MAINNET_VTXO_CAP_SAT.toLocaleString("en-US")} sats. You pay the fee. A send cannot be undone.
      </p>
      {recovery.status === "restoring" ? <p className="mt-2 text-sm text-tan">Looking for funds that belong to this seed.</p> : null}
      {recovery.status === "done" ? (
        <p className="mt-2 text-sm text-muted">
          Restore finished. {recovery.result.recoveredVTXOs.toLocaleString("en-US")} notes found.
          <button type="button" className="ml-2 font-semibold text-lime" onClick={acknowledge}>
            Dismiss
          </button>
        </p>
      ) : null}
      {recovery.status === "failed" ? (
        <p className="mt-2 text-sm text-tan">
          {recovery.walletUsable ? "The wallet is open, but the search for older funds did not finish." : "The seed did not restore this wallet."} {recovery.error.message}
        </p>
      ) : null}

      <form
        className="mt-4 flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          const next = normalizeLightningInvoice(invoice);
          if (!isMainnetLightningInvoice(next)) {
            setNote("That is not a mainnet Lightning invoice. Signet and testnet invoices are rejected.");
            return;
          }
          void review(`invoice:${next}`, { invoice: next });
        }}
      >
        <FieldLabel htmlFor="wave-invoice">Pay a Lightning invoice</FieldLabel>
        <TextInput id="wave-invoice" value={invoice} onChange={(event) => { setInvoice(event.target.value); discard(); }} placeholder="lnbc…" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
        <PrimaryButton type="submit" disabled={preparePending || sendPending}>
          {preparePending ? "Quoting…" : "Review Lightning payment"}
        </PrimaryButton>
      </form>
      {held?.key.startsWith("invoice:") ? <QuoteReview quote={held.quote} pending={sendPending} onConfirm={() => void confirm()} onDiscard={discard} /> : null}

      <form
        className="mt-5 flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          const next = address.trim().toLowerCase();
          const satsAmount = sats(amount);
          if (!isMainnetBoardingAddress(next)) {
            setNote("That is not a mainnet bitcoin address. It has to start with bc1 and pass a checksum.");
            return;
          }
          if (satsAmount === null) {
            setNote(`Enter a whole number of sats, from 1 to ${MAINNET_VTXO_CAP_SAT.toLocaleString("en-US")}.`);
            return;
          }
          if (satsAmount > confirmed) {
            setNote("That is more than the confirmed balance.");
            return;
          }
          void review(`onchain:${next}:${satsAmount}`, { onchainAddress: next, amountSat: satsAmount });
        }}
      >
        <FieldLabel htmlFor="wave-onchain">Send to a normal bitcoin address</FieldLabel>
        <TextInput id="wave-onchain" value={address} onChange={(event) => { setAddress(event.target.value); discard(); }} placeholder="bc1…" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
        <TextInput value={amount} onChange={(event) => { setAmount(event.target.value); discard(); }} inputMode="numeric" placeholder="Amount in sats" aria-label="Amount in sats" />
        <PrimaryButton type="submit" disabled={preparePending || sendPending}>
          Review on-chain payment
        </PrimaryButton>
      </form>
      {held?.key.startsWith("onchain:") ? <QuoteReview quote={held.quote} pending={sendPending} onConfirm={() => void confirm()} onDiscard={discard} /> : null}

      <form
        className="mt-5 flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          const next = sweepAddress.trim().toLowerCase();
          if (!sweepArmed) {
            setNote("Confirm that this empties the wallet.");
            return;
          }
          if (!isMainnetBoardingAddress(next)) {
            setNote("That is not a mainnet bitcoin address. The balance stayed here.");
            return;
          }
          void review(`sweep:${next}`, { onchainAddress: next, sweepAll: true });
        }}
      >
        <FieldLabel htmlFor="wave-sweep">Move the whole balance out</FieldLabel>
        <p className="text-sm leading-relaxed text-muted">
          This pays a normal bitcoin address from the whole confirmed balance. The fee comes out of that balance. Use this when you want the tips in a wallet you already spend from.
        </p>
        <TextInput id="wave-sweep" value={sweepAddress} onChange={(event) => { setSweepAddress(event.target.value); discard(); }} placeholder="bc1…" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" checked={sweepArmed} onChange={(event) => setSweepArmed(event.target.checked)} className="mt-1" />
          This empties the wallet. It cannot be undone.
        </label>
        <PrimaryButton type="submit" disabled={preparePending || sendPending || confirmed <= 0}>
          Review full withdrawal
        </PrimaryButton>
      </form>
      {held?.key.startsWith("sweep:") ? <QuoteReview quote={held.quote} pending={sendPending} allowLarge onConfirm={() => void confirm()} onDiscard={discard} /> : null}

      {note ? <p className="mt-3 text-sm leading-relaxed text-tan">{note}</p> : null}
      {prepareError && !note ? <p className="mt-3 text-sm text-tan">{prepareError.message}</p> : null}
      {sendError && !note ? <p className="mt-3 text-sm text-tan">{sendError.message}</p> : null}
    </div>
  );
}
