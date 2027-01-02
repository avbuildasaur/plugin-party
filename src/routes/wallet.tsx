import { useEffect, useState, type ComponentType } from "react";
import { createFileRoute, Link, Navigate } from "@tanstack/react-router";
import { AccountLinks, Shell } from "@/components/shell";
import { PayoutMethods } from "@/components/receive-tips";
import { WalletDesktopOnly } from "@/components/wallet-slot";
import { UsernamePay } from "@/components/username-pay";
import { payLink } from "@/lib/payments/wallet-link";
import { TIP_MAX_SAT, TIP_MIN_SAT } from "@/lib/standing-invoice";
import { supabase } from "@/lib/supabase";
import { useSupabaseAuth } from "@/lib/supabase-auth";
import { rememberReturn } from "@/lib/return-to";
import { thisDeviceCannotRunWallet } from "@/lib/wallet-device";

export const Route = createFileRoute("/wallet")({
  component: WalletPage,
});

type PendingTip = { id: string; name: string; sats: number; usd: string };

async function profileName(id: string): Promise<string> {
  const { data } = await supabase.from("profiles").select("name, username").eq("id", id).maybeSingle();
  const row = data as { name?: string | null; username?: string | null } | null;
  return (row?.username?.trim() || row?.name?.trim() || "them").slice(0, 32);
}

async function payTarget(payerId: string, link: { requestId: string | null; jobId: string | null }): Promise<PendingTip | null> {
  if (link.requestId) {
    const { data, error } = await supabase.from("tip_requests").select("recipient_id, amount_sat, requester_id, status").eq("id", link.requestId).maybeSingle();
    if (error || !data) return null;
    const row = data as { recipient_id?: string; amount_sat?: number; requester_id?: string; status?: string };
    const sats = row.amount_sat ?? 0;
    if (row.requester_id !== payerId || !row.recipient_id || row.status === "paid" || row.status === "expired") return null;
    if (!Number.isSafeInteger(sats) || sats < TIP_MIN_SAT || sats > TIP_MAX_SAT) return null;
    return { id: row.recipient_id, name: await profileName(row.recipient_id), sats, usd: `${sats.toLocaleString("en-US")} sats` };
  }
  return null;
}

function WalletPage() {
  const { user, loading } = useSupabaseAuth();
  const [Setup, setSetup] = useState<ComponentType<{ onClose?: () => void }> | null>(null);
  const [phone, setPhone] = useState(false);
  const [tip, setTip] = useState<PendingTip | null>(null);
  const [jobPayId, setJobPayId] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (thisDeviceCannotRunWallet()) {
      setPhone(true);
      return;
    }
    if (window.crossOriginIsolated) {
      sessionStorage.removeItem("plugin-party-isolate-reload");
      return;
    }
    if (sessionStorage.getItem("plugin-party-isolate-reload") === "1") return;
    sessionStorage.setItem("plugin-party-isolate-reload", "1");
    window.location.reload();
  }, []);

  useEffect(() => {
    if (!user) return;
    let live = true;
    const link = payLink(window.location.search);
    void (async () => {
      if (link.jobId) {
        if (live) setJobPayId(link.jobId);
      } else {
        const next = await payTarget(user.id, link);
        if (live) setTip(next);
      }
      if (window.location.search) {
        const url = new URL(window.location.href);
        url.search = "";
        window.history.replaceState(null, "", url);
      }
    })();
    return () => {
      live = false;
    };
  }, [user]);

  useEffect(() => {
    let live = true;
    void import("@/components/wave-setup").then((mod) => {
      if (live) setSetup(() => mod.WaveSetup);
    });
    return () => {
      live = false;
    };
  }, []);

  function dropTip() {
    const url = new URL(window.location.href);
    url.search = "";
    window.history.replaceState(null, "", url);
    setTip(null);
  }

  if (loading) {
    return <div className="grid min-h-dvh place-items-center bg-bg text-sm text-muted">Loading…</div>;
  }
  if (!user) {
    rememberReturn();
    return <Navigate to="/sign-in" replace />;
  }

  return (
    <Shell>
      <div className="mx-auto max-w-xl">
        <h1 className="font-display text-4xl font-bold tracking-tight">My Wallet</h1>
        <AccountLinks />
        <p className="mt-3 text-sm leading-relaxed text-muted">
          This is the same wallet as on your profile. A receive address you publish here shows there, and one you publish there shows here.
        </p>
        <div className="mt-6 border-2 border-line bg-surface p-5">
          {jobPayId ? (
            <p className="text-sm leading-relaxed text-muted">
              A finished job is paid from the job itself, to their bitcoin address. A tip is the only payment started from here.{" "}
              <Link to="/jobs" hash={jobPayId} className="font-semibold text-fg">
                Open the job
              </Link>
              .
            </p>
          ) : tip ? (
            <UsernamePay
              recipientId={tip.id}
              recipientName={tip.name}
              amountSat={tip.sats}
              dollarsLabel={tip.usd}
              onCancel={dropTip}
              onPaid={() => {
                const url = new URL(window.location.href);
                url.search = "";
                window.history.replaceState(null, "", url);
              }}
            />
          ) : phone ? (
            <div>
              <WalletDesktopOnly />
              <p className="mt-3 text-sm leading-relaxed text-muted">
                You can still list how you want to be paid. Whichever method you choose, the money goes straight between you and the other person. Plugin Party does not send it, hold it, or take a cut.
              </p>
              <div className="mt-6">
                <PayoutMethods userId={user.id} />
              </div>
            </div>
          ) : Setup ? (
            <Setup onClose={() => window.location.assign(`/profile/${user.id}`)} />
          ) : (
            <p className="text-sm text-muted">Loading the wallet…</p>
          )}
        </div>
      </div>
    </Shell>
  );
}