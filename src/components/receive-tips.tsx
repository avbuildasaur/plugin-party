import { useEffect, useState, type ComponentType } from "react";
import { TipQr } from "@/components/tip-qr";
import { GhostButton, PrimaryButton } from "@/components/ui";
import { saveWaveTip } from "@/lib/remote";
import { useParty } from "@/lib/store";
import { useSupabaseAuth } from "@/lib/supabase-auth";

export function ReceiveTips({ userId, mine }: { userId: string; mine: boolean }) {
  const person = useParty((state) => state.users.find((user) => user.id === userId));
  const refreshFromServer = useParty((state) => state.refreshFromServer);
  const { user } = useSupabaseAuth();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [setup, setSetup] = useState(false);
  const [Setup, setSetupForm] = useState<ComponentType | null>(null);
  const address = person?.tipAddress ?? "";
  const enabled = Boolean(person?.tippingEnabled && address);
  const isolated = typeof window !== "undefined" && window.crossOriginIsolated;

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== "plugin-party-wave-tip" || !user) return;
      void refreshFromServer({ id: user.id, name: user.email?.split("@")[0] || "You", email: user.email ?? "" });
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [refreshFromServer, user]);

  useEffect(() => {
    if (!setup || Setup) return;
    let live = true;
    void import("@/components/wave-setup").then((mod) => {
      if (live) setSetupForm(() => mod.WaveSetup);
    });
    return () => {
      live = false;
    };
  }, [setup, Setup]);

  if (!mine && !enabled) return null;

  async function setEnabled(next: boolean) {
    if (!address) return;
    setBusy(true);
    setError("");
    const message = await saveWaveTip(userId, address, next);
    setBusy(false);
    if (message) {
      setError(message);
      return;
    }
    useParty.setState((state) => ({
      users: state.users.map((item) =>
        item.id === userId ? { ...item, tipAddress: address, tippingEnabled: next } : item,
      ),
    }));
    setSetup(false);
  }

  return (
    <section className="mt-6 border-2 border-line bg-surface px-4 py-4">
      <h2 className="font-display text-2xl font-bold">Tips</h2>
      <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted">
        Receive tips in a personalized bitcoin wallet. You choose a password and save the seed on this device. Plugin Party never holds the keys.
        The QR code allows other creators to send you bitcoin.
      </p>
      {enabled ? (
        <div className="mt-4">
          <TipQr value={address} />
          <p className="mt-3 break-all text-sm font-semibold">{address}</p>
          {mine ? (
            <GhostButton type="button" className="mt-4" disabled={busy} onClick={() => void setEnabled(false)}>
              Disable tipping
            </GhostButton>
          ) : null}
        </div>
      ) : mine ? (
        <div className="mt-4">
          {address ? (
            <PrimaryButton type="button" disabled={busy} onClick={() => void setEnabled(true)}>
              Receive tips
            </PrimaryButton>
          ) : (
            <PrimaryButton type="button" onClick={() => setSetup(true)}>
              Receive tips
            </PrimaryButton>
          )}
          {setup ? (
            <div className="mt-4 border-2 border-line bg-bg p-4">
              {!isolated ? (
                <p className="text-sm leading-relaxed text-muted">
                  The wallet needs this page to load on its own. Isolation is not on, so the wallet cannot start.
                </p>
              ) : Setup ? (
                <Setup />
              ) : (
                <p className="text-sm text-muted">Loading the wallet…</p>
              )}
            </div>
          ) : null}
        </div>
      ) : null}
      {error ? <p className="mt-3 text-sm text-tan">{error}</p> : null}
    </section>
  );
}
