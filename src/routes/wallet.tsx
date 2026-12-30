import { useEffect, useState, type ComponentType } from "react";
import { createFileRoute, Navigate } from "@tanstack/react-router";
import { AccountLinks, Shell } from "@/components/shell";
import { UsernamePay } from "@/components/username-pay";
import { TIP_MAX_SAT, TIP_MIN_SAT } from "@/lib/standing-invoice";
import { useSupabaseAuth } from "@/lib/supabase-auth";
import { rememberReturn } from "@/lib/return-to";
import { thisDeviceCannotRunWallet } from "@/lib/wallet-device";

export const Route = createFileRoute("/wallet")({
  component: WalletPage,
});

type PendingTip = { id: string; name: string; sats: number; usd: string; jobId?: string };

function pendingTip(): PendingTip | null {
  const params = new URLSearchParams(window.location.search);
  const id = params.get("tip") ?? "";
  const name = params.get("name") ?? "";
  const sats = Number(params.get("sats"));
  const usd = params.get("usd") ?? "";
  const job = params.get("job") ?? "";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return null;
  if (!Number.isSafeInteger(sats) || sats < TIP_MIN_SAT || sats > TIP_MAX_SAT) return null;
  if (!name.trim() || name.length > 32 || !usd.trim() || usd.length > 32) return null;
  if (job && !/^[A-Za-z0-9_-]{1,80}$/.test(job)) return null;
  return { id, name, sats, usd, jobId: job || undefined };
}

function WalletPage() {
  const { user, loading } = useSupabaseAuth();
  const [Setup, setSetup] = useState<ComponentType<{ onClose?: () => void }> | null>(null);
  const [tip, setTip] = useState<PendingTip | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    setTip(pendingTip());
    if (thisDeviceCannotRunWallet()) return;
    if (window.crossOriginIsolated) {
      sessionStorage.removeItem("plugin-party-isolate-reload");
      return;
    }
    if (sessionStorage.getItem("plugin-party-isolate-reload") === "1") return;
    sessionStorage.setItem("plugin-party-isolate-reload", "1");
    window.location.reload();
  }, []);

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
        <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted">Bitcoin</p>
        <h1 className="font-display text-4xl font-bold tracking-tight">My Wallet</h1>
        <AccountLinks />
        <p className="mt-3 text-sm leading-relaxed text-muted">
          This is the same wallet as on your profile. A receive address you publish here shows there, and one you publish there shows here.
        </p>
        <div className="mt-6 border-2 border-line bg-surface p-5">
          {tip ? (
            <UsernamePay
              recipientId={tip.id}
              recipientName={tip.name}
              amountSat={tip.sats}
              dollarsLabel={tip.usd}
              jobId={tip.jobId}
              onCancel={dropTip}
              onPaid={() => {
                const url = new URL(window.location.href);
                url.search = "";
                window.history.replaceState(null, "", url);
              }}
            />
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