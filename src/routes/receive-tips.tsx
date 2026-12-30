import { useEffect, useState, type ComponentType } from "react";
import { createFileRoute, Navigate } from "@tanstack/react-router";
import { Shell } from "@/components/shell";
import { useSupabaseAuth } from "@/lib/supabase-auth";
import { rememberReturn } from "@/lib/return-to";
import { thisDeviceCannotRunWallet } from "@/lib/wallet-device";

export const Route = createFileRoute("/receive-tips")({
  component: ReceiveTipsPage,
});

function ReceiveTipsPage() {
  const { user, loading } = useSupabaseAuth();
  const [Setup, setSetup] = useState<ComponentType | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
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
        <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted">Tips</p>
        <h1 className="font-display text-4xl font-bold tracking-tight">Your personal bitcoin wallet</h1>
        <div className="mt-6 border-2 border-line bg-surface p-5">
          {Setup ? <Setup /> : <p className="text-sm text-muted">Loading the wallet…</p>}
        </div>
      </div>
    </Shell>
  );
}
