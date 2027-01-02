import { useEffect, useRef } from "react";
import { useWalletActivity, useWalletReceive } from "@lightninglabs/wavelength-react";
import { payableInvoice } from "@/lib/bolt11";
import { payKeyPublic, signInvoice } from "@/lib/pay-key";
import { notifyOwn } from "@/lib/notifications";
import { currentBtcUsd, ensureBtcRate } from "@/lib/btc-rate";
import {
  listOwnStanding,
  listWaitingRequests,
  liveForAmount,
  paidInvoice,
  publishPayKey,
  readyTipRequest,
  replaceStanding,
  standingSats,
} from "@/lib/standing-invoice";
import { useSupabaseAuth } from "@/lib/supabase-auth";

let lock = false;

async function issued(receive: (req: { amountSat: number; memo?: string }) => Promise<{ invoice?: string }>, amountSat: number, memo: string) {
  const result = await receive({ amountSat, memo });
  const invoice = payableInvoice(result.invoice ?? "", amountSat, Date.now());
  if (!invoice) return null;
  const signature = await signInvoice(invoice.invoice);
  if (!signature) return null;
  return { ...invoice, signature };
}

/** Keep $1, $2, and $5 ready. A still-valid one is left alone, so the other person can pay it while this wallet is closed. */
async function stockJar(userId: string, receive: (req: { amountSat: number; memo?: string }) => Promise<{ invoice?: string }>, paid: ReadonlySet<string>) {
  await ensureBtcRate();
  const now = Date.now();
  for (const amount of standingSats(currentBtcUsd())) {
    const rows = await listOwnStanding();
    const live = liveForAmount(rows, amount, now);
    const spent = live?.invoice ? paid.has(live.invoice.replace(/\s+/g, "").toLowerCase()) : false;
    if (live && !spent && live.signature) continue;
    if (rows.some((row) => row.amountSat === amount && !row.consumed && row.expiresAtMs <= now)) void notifyOwn("tip_expired", `tip:${amount}`);
    const drop = rows.filter((row) => row.amountSat === amount && !row.consumed).map((row) => row.id);
    const invoice = await issued(receive, amount, "Tip");
    if (!invoice) continue;
    await replaceStanding(drop, { userId, amountSat: amount, invoice: invoice.invoice, expiresAtMs: invoice.expiresAtMs, signature: invoice.signature });
  }
}

/** A custom amount, such as a 200 sat invoice, stays payable by name the same way the jar does. */
async function stockCustom(userId: string, receive: (req: { amountSat: number; memo?: string }) => Promise<{ invoice?: string }>, paid: ReadonlySet<string>) {
  const now = Date.now();
  const standard = new Set(standingSats(currentBtcUsd()));
  const rows = await listOwnStanding();
  const custom = [...new Set(rows.map((row) => row.amountSat))].filter((amount) => !standard.has(amount));
  for (const amount of custom) {
    const live = liveForAmount(rows, amount, now);
    const spent = live?.invoice ? paid.has(live.invoice.replace(/\s+/g, "").toLowerCase()) : false;
    if (live && !spent && live.signature) continue;
    const drop = rows.filter((row) => row.amountSat === amount && !row.consumed).map((row) => row.id);
    const invoice = await issued(receive, amount, "Tip");
    if (!invoice) continue;
    await replaceStanding(drop, { userId, amountSat: amount, invoice: invoice.invoice, expiresAtMs: invoice.expiresAtMs, signature: invoice.signature });
  }
}

async function answerWaiting(userId: string, receive: (req: { amountSat: number; memo?: string }) => Promise<{ invoice?: string }>) {
  for (const request of await listWaitingRequests(userId)) {
    if (request.expiresAtMs <= Date.now()) continue;
    const invoice = await issued(receive, request.amountSat, "Tip");
    if (!invoice) continue;
    await readyTipRequest(request.id, invoice.invoice, invoice.signature);
  }
}

export function WalletKeeper() {
  const { user } = useSupabaseAuth();
  const { receive } = useWalletReceive();
  const activity = useWalletActivity();
  const receiveRef = useRef(receive);
  const activityRef = useRef(activity);
  receiveRef.current = receive;
  activityRef.current = activity;

  useEffect(() => {
    if (!user) return;
    const userId = user.id;
    const run = () => {
      if (lock) return;
      lock = true;
      void (async () => {
        try {
          const publicKey = await payKeyPublic();
          if (!publicKey || !(await publishPayKey(publicKey))) return;
          const take = (req: { amountSat: number; memo?: string }) => receiveRef.current(req);
          const paid = new Set<string>();
          for (const entry of activityRef.current) {
            const invoice = paidInvoice(entry);
            if (invoice) paid.add(invoice);
          }
          await stockJar(userId, take, paid);
          await stockCustom(userId, take, paid);
          await answerWaiting(userId, take);
        } catch {
          // A failed answer is not stored. The next pass tries again.
        } finally {
          lock = false;
        }
      })();
    };
    run();
    const timer = window.setInterval(run, 15_000);
    return () => window.clearInterval(timer);
  }, [user]);

  return null;
}
