import { useEffect, useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { PayCode } from "@/components/tip-qr";
import { UsernamePay } from "@/components/username-pay";
import { FieldLabel, PrimaryButton, TextInput, cn } from "@/components/ui";
import { currentBtcUsd, ensureBtcRate, usdFromSats, usdRateIsApproximate } from "@/lib/btc-rate";
import { payTargets } from "@/lib/payouts";
import { rememberReturn } from "@/lib/return-to";
import { TIP_MAX_SAT, TIP_MIN_SAT, amountRefusal, dollarsText, dollarsToSats, lookupProfileByName, peekStanding } from "@/lib/standing-invoice";
import { useParty } from "@/lib/store";
import { useSupabaseAuth } from "@/lib/supabase-auth";

type AmountUnit = "usd" | "sats";

function partyUserId(id: string): string {
  return id.startsWith("dev-") ? id.slice(4) : id;
}

function dollarLabel(raw: string): string {
  return Number(raw).toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function wholeSats(raw: string): number | null {
  const text = raw.trim();
  if (!/^\d+$/.test(text)) return null;
  const sats = Number(text);
  if (!Number.isSafeInteger(sats) || sats <= 0) return null;
  return sats;
}

function chosenSats(raw: string, unit: AmountUnit, rate: number): number | null {
  return unit === "sats" ? wholeSats(raw) : dollarsToSats(raw, rate);
}

function otherUnit(unit: AmountUnit, sats: number, rate: number): string {
  const other = unit === "usd" ? `${sats.toLocaleString("en-US")} sats` : dollarsText(sats, rate);
  return usdRateIsApproximate() ? `About ${other}. Price is approximate.` : `Equals ${other}.`;
}

export function TipButton({ userId }: { userId: string }) {
  const id = partyUserId(userId);
  const person = useParty((state) => state.users.find((user) => user.id === id));
  const meId = useParty((state) => state.currentUserId);
  const { user: account } = useSupabaseAuth();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [unit, setUnit] = useState<AmountUnit>("usd");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [target, setTarget] = useState<{ id: string; name: string; amountSat: number; dollarsLabel: string } | null>(null);
  const [jarSats, setJarSats] = useState<number | null>(null);
  const { preferred, others } = payTargets(person);
  const shownName = person?.name || "this producer";
  const rate = currentBtcUsd();
  const previewSats = chosenSats(amount, unit, rate);

  useEffect(() => {
    if (!open) return;
    let live = true;
    void (async () => {
      await ensureBtcRate();
      const sats = dollarsToSats("1", currentBtcUsd());
      if (!sats) return;
      const peeked = await peekStanding(id, sats);
      if (live) setJarSats(peeked && "invoice" in peeked ? sats : null);
    })();
    return () => {
      live = false;
    };
  }, [open, id]);

  function close() {
    setOpen(false);
    setTarget(null);
    setNote("");
    setBusy(false);
  }

  function switchUnit(next: AmountUnit) {
    if (next === unit) return;
    const live = currentBtcUsd();
    if (amount.trim()) {
      if (unit === "usd") {
        const sats = dollarsToSats(amount, live);
        setAmount(sats ? String(sats) : "");
      } else {
        const sats = wholeSats(amount);
        setAmount(sats ? usdFromSats(sats, live).toFixed(2) : "");
      }
    }
    setUnit(next);
    setNote("");
  }

  async function start(event: FormEvent) {
    event.preventDefault();
    if (!account) return;
    setNote("");
    setBusy(true);
    try {
      await ensureBtcRate();
      const live = currentBtcUsd();
      const sats = chosenSats(amount, unit, live);
      if (sats === null) {
        setNote(unit === "sats" ? "Enter a whole number of sats. Nothing was requested." : "Enter an amount in dollars. Nothing was requested.");
        return;
      }
      const refusal = amountRefusal(sats, live);
      if (refusal) {
        if (unit === "sats" && sats < TIP_MIN_SAT) setNote(`That's under ${TIP_MIN_SAT.toLocaleString("en-US")} sats. Nothing was requested.`);
        else if (unit === "sats" && sats > TIP_MAX_SAT) setNote(`That's over ${TIP_MAX_SAT.toLocaleString("en-US")} sats. Nothing was requested.`);
        else setNote(refusal);
        return;
      }
      const found = await lookupProfileByName(name);
      if (!found) {
        setNote("Nobody goes by that name. Nothing was requested.");
        return;
      }
      if (found.id === account.id) {
        setNote("That's you. Nothing was requested.");
        return;
      }
      setTarget({ id: found.id, name: found.name, amountSat: sats, dollarsLabel: unit === "usd" ? dollarLabel(amount) : dollarsText(sats, live) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setName(person?.name && person.name !== "You" ? person.name : "");
          setAmount("");
          setNote("");
          setTarget(null);
          setOpen(true);
        }}
        className="press inline-flex h-10 items-center border-2 border-line bg-bg px-2.5 text-sm font-bold text-fg"
      >
        Tip
      </button>
      {open ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-bg/80 px-4" role="dialog" aria-labelledby="tip-title">
          <div className="relative max-h-[85vh] w-full max-w-md overflow-y-auto border-2 border-line bg-surface p-5">
            <button
              type="button"
              aria-label="Close"
              onClick={close}
              className="absolute right-3 top-3 grid h-8 w-8 place-items-center border-2 border-line text-lg font-bold leading-none"
            >
              ×
            </button>
            <h2 id="tip-title" className="pr-10 font-display text-3xl font-bold">
              Tip
            </h2>
            {account ? (
              target ? (
                <UsernamePay
                  recipientId={target.id}
                  recipientName={target.name}
                  amountSat={target.amountSat}
                  dollarsLabel={target.dollarsLabel}
                  onCancel={() => setTarget(null)}
                />
              ) : (
                <form className="mt-4 flex flex-col gap-3" onSubmit={(event) => void start(event)}>
                  <p className="text-sm leading-relaxed text-muted">
                    {jarSats ? `Tip jar requests $1. A tip stays open for about an hour after they last opened their wallet.` : `Tip ${shownName} directly. A tip stays open for about an hour after they last opened their wallet.`} Nothing leaves your wallet until you confirm.
                  </p>
                  {jarSats ? (
                    <PrimaryButton
                      type="button"
                      onClick={() => setTarget({ id, name: shownName, amountSat: jarSats, dollarsLabel: "$1.00" })}
                    >
                      Pay $1.00
                    </PrimaryButton>
                  ) : null}
                  <div>
                    <FieldLabel htmlFor="tip-name">Username</FieldLabel>
                    <TextInput id="tip-name" value={name} onChange={(event) => setName(event.target.value.slice(0, 32))} autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={32} />
                  </div>
                  <div>
                    <div className="mb-1.5 flex items-center justify-between gap-3">
                      <label htmlFor="tip-amount" className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">
                        Amount
                      </label>
                      <div className="grid h-8 grid-cols-2 border-2 border-line" role="group" aria-label="Amount unit">
                        {(["usd", "sats"] as const).map((item) => {
                          const active = unit === item;
                          return (
                            <button
                              key={item}
                              type="button"
                              aria-pressed={active}
                              onClick={() => switchUnit(item)}
                              className={cn("px-3 text-xs font-bold", active ? "bg-lime text-ink" : "bg-bg text-muted")}
                            >
                              {item === "usd" ? "USD" : "sats"}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    <div className="flex">
                      <TextInput
                        id="tip-amount"
                        value={amount}
                        onChange={(event) => setAmount(event.target.value)}
                        inputMode={unit === "usd" ? "decimal" : "numeric"}
                        placeholder={unit === "usd" ? "1.00" : "2000"}
                        aria-describedby="tip-amount-other"
                        className="border-r-0"
                      />
                      <span className="grid h-11 shrink-0 place-items-center border-2 border-line bg-bg px-3 text-sm font-bold">
                        {unit === "usd" ? "USD" : "sats"}
                      </span>
                    </div>
                    <p id="tip-amount-other" className="mt-1.5 text-sm text-muted">
                      {previewSats ? otherUnit(unit, previewSats, rate) : unit === "usd" ? "Amount in USD." : "Amount in sats."}
                    </p>
                  </div>
                  <PrimaryButton type="submit" disabled={busy || name.trim().length < 2 || amount.trim().length === 0}>
                    {busy ? "Checking…" : "Review"}
                  </PrimaryButton>
                  {note ? <p className="text-sm leading-relaxed text-tan">{note}</p> : null}
                </form>
              )
            ) : (
              <p className="mt-3 text-sm leading-relaxed text-muted">
                <Link to="/sign-in" onClick={() => { close(); rememberReturn(); }} className="font-semibold text-fg underline decoration-lime underline-offset-2">
                  Sign in
                </Link>{" "}
                to tip by username.
              </p>
            )}
            <details className="mt-5 border-t-2 border-line pt-4">
              <summary className="cursor-pointer text-sm font-semibold">Advanced</summary>
              {preferred ? (
                <div className="mt-4">
                  <p className="text-sm leading-relaxed text-muted">
                    {shownName} prefers <span className="font-semibold text-fg">{preferred.name}</span>. {preferred.note}
                  </p>
                  <div className="mt-4">
                    <PayCode href={preferred.href} display={preferred.display} />
                  </div>
                  {others.length ? (
                    <div className="mt-5">
                      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">Also accepts</p>
                      <ul className="mt-2 space-y-2">
                        {others.map((item) => (
                          <li key={item.id} className="text-sm leading-relaxed">
                            <span className="font-semibold">{item.name}</span>
                            <span className="mt-0.5 block break-all text-muted">{item.display}</span>
                            {item.id === "bitcoin" ? <span className="mt-0.5 block text-muted">{item.note}</span> : null}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </div>
              ) : (
                <p className="mt-3 text-sm leading-relaxed text-muted">
                  No other way to pay is listed.
                  {meId && meId !== "guest" ? (
                    <>
                      {" "}
                      Tipping can be enabled through the{" "}
                      <Link to="/profile/$userId" params={{ userId: meId }} onClick={close} className="font-semibold text-fg underline decoration-lime underline-offset-2">
                        My profile
                      </Link>{" "}
                      page.
                    </>
                  ) : null}
                </p>
              )}
            </details>
          </div>
        </div>
      ) : null}
    </>
  );
}
