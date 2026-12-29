import { useEffect, useState, type ComponentType } from "react";
import { createFileRoute, Navigate } from "@tanstack/react-router";
import { AccountLinks, Shell } from "@/components/shell";
import { useSupabaseAuth } from "@/lib/supabase-auth";
import { rememberReturn } from "@/lib/return-to";

export const Route = createFileRoute("/wallet")({
  component: WalletPage,
});

function WalletPage() {
  const { user, loading } = useSupabaseAuth();
  const [Setup, setSetup] = useState<ComponentType<{ onClose?: () => void }> | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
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
          {Setup ? (
            <Setup onClose={() => window.location.assign(`/profile/${user.id}`)} />
          ) : (
            <p className="text-sm text-muted">Loading the wallet…</p>
          )}
        </div>
      </div>
    </Shell>
  );
}
