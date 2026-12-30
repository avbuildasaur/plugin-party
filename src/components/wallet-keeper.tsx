import { useEffect, useRef } from "react";
import { useWalletActivity, useWalletReceive } from "@lightninglabs/wavelength-react";
import { currentBtcUsd, ensureBtcRate } from "@/lib/btc-rate";
import { useJobBoard, type BoardJob, type BoardThread } from "@/lib/job-board";
import { payKeyPublic, signInvoice } from "@/lib/pay-key";
import {
  bountyWork,
  invoiceNeedsRefresh,
  listOwnBounties,
  listOwnStanding,
  listWaitingRequests,
  liveForAmount,
  paidInvoice,
  publishPayKey,
  readyTipRequest,
  replaceBounty,
  replaceStanding,
  standingSats,
} from "@/lib/standing-invoice";
import { payableInvoice } from "@/lib/bolt11";
import { useSupabaseAuth } from "@/lib/supabase-auth";

let lock = false;

async function issuedInvoice(receive: (req: { amountSat: number; memo?: string }) => Promise<{ invoice?: string }>, amountSat: number, memo: string) {
  const result = await receive({ amountSat, memo });
  const invoice = payableInvoice(result.invoice ?? "", amountSat, Date.now());
  if (!invoice) return null;
  const signature = await signInvoice(invoice.invoice);
  if (!signature) return null;
  return { ...invoice, signature };
}

async function maintain(
  userId: string,
  receive: (req: { amountSat: number; memo?: string }) => Promise<{ invoice?: string }>,
  jobs: BoardJob[],
  threads: BoardThread[],
  paid: ReadonlySet<string>,
) {
  if (lock) return;
  lock = true;
  try {
    const publicKey = await payKeyPublic();
    if (!publicKey || !(await publishPayKey(publicKey))) return;
    await ensureBtcRate();
    const now = Date.now();
    for (const amount of standingSats(currentBtcUsd())) {
      const rows = await listOwnStanding();
      const current = liveForAmount(rows, amount, now);
      const spent = current?.invoice ? paid.has(current.invoice.replace(/\s+/g, "").toLowerCase()) : false;
      if (current && !spent && current.signature && !invoiceNeedsRefresh(current.expiresAtMs, now)) continue;
      const drop = rows.filter((row) => row.amountSat === amount && !row.consumed).map((row) => row.id);
      const invoice = await issuedInvoice(receive, amount, "Tip");
      if (!invoice) continue;
      await replaceStanding(drop, { userId, amountSat: amount, invoice: invoice.invoice, expiresAtMs: invoice.expiresAtMs, signature: invoice.signature });
    }
    for (const request of await listWaitingRequests(userId)) {
      if (request.expiresAtMs <= Date.now()) continue;
      const invoice = await issuedInvoice(receive, request.amountSat, "Tip");
      if (!invoice) continue;
      await readyTipRequest(request.id, invoice.invoice, invoice.signature);
    }
    const open = await listOwnBounties();
    for (const work of bountyWork(userId, jobs, threads)) {
      const current = open.find((row) => row.threadId === work.threadId && row.amountSat === work.amountSat);
      if (current && current.signature && !invoiceNeedsRefresh(current.expiresAtMs, Date.now())) continue;
      const drop = open.filter((row) => row.threadId === work.threadId).map((row) => row.id);
      const invoice = await issuedInvoice(receive, work.amountSat, "Bounty");
      if (!invoice) continue;
      await replaceBounty(drop, {
        workerId: userId,
        jobId: work.jobId,
        threadId: work.threadId,
        amountSat: work.amountSat,
        invoice: invoice.invoice,
        expiresAtMs: invoice.expiresAtMs,
        signature: invoice.signature,
      });
    }
  } catch {
    // A failed invoice is not stored and not shown. The next minute tries again.
  } finally {
    lock = false;
  }
}

export function WalletKeeper() {
  const { user } = useSupabaseAuth();
  const { receive } = useWalletReceive();
  const activity = useWalletActivity();
  const jobs = useJobBoard((state) => state.jobs);
  const threads = useJobBoard((state) => state.threads);
  const receiveRef = useRef(receive);
  const activityRef = useRef(activity);
  receiveRef.current = receive;
  activityRef.current = activity;

  useEffect(() => {
    if (!user) return;
    const userId = user.id;
    const run = () => {
      const paid = new Set<string>();
      for (const entry of activityRef.current) {
        const invoice = paidInvoice(entry);
        if (invoice) paid.add(invoice);
      }
      void maintain(userId, (req) => receiveRef.current(req), jobs, threads, paid);
    };
    run();
    const timer = window.setInterval(run, 60_000);
    return () => window.clearInterval(timer);
  }, [user, jobs, threads]);

  return null;
}