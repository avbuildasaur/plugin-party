import { useEffect, useState, type ReactNode } from "react";
import { WavelengthProvider } from "@lightninglabs/wavelength-react";
import type { WalletEngine } from "@lightninglabs/wavelength-core";
import { walletEngine } from "@/lib/wallet-engine";
import { thisDeviceCannotRunWallet } from "@/lib/wallet-device";

export const WALLET_DESKTOP_ONLY = "Sorry, wallet functionality is currently only available on desktop versions of this webpage.";

export function WalletDesktopOnly() {
  return <p className="text-sm leading-relaxed text-fg">{WALLET_DESKTOP_ONLY}</p>;
}

export function WalletSlot({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState<WalletEngine | null>(null);
  const [bootError, setBootError] = useState("");
  const [phone, setPhone] = useState(false);

  useEffect(() => {
    if (thisDeviceCannotRunWallet()) {
      setPhone(true);
      return;
    }
    if (!window.crossOriginIsolated) {
      if (sessionStorage.getItem("plugin-party-isolate-reload") !== "1") {
        sessionStorage.setItem("plugin-party-isolate-reload", "1");
        window.location.reload();
        return;
      }
      setBootError("The wallet needs this page to load on its own. Isolation is not on, so the wallet cannot start.");
      return;
    }
    sessionStorage.removeItem("plugin-party-isolate-reload");
    try {
      setReady(walletEngine());
    } catch (error) {
      setBootError(error instanceof Error ? error.message : "The wallet did not start.");
    }
  }, []);

  if (phone) return <WalletDesktopOnly />;

  if (!ready) {
    const ownTab = typeof window !== "undefined" && bootError.startsWith("The wallet needs");
    return (
      <div>
        <p className="text-sm leading-relaxed text-muted">{bootError || "Starting the wallet. The first open takes a moment."}</p>
        {ownTab ? (
          <a href={window.location.href} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex h-11 items-center border-2 border-lime bg-lime px-4 text-sm font-bold text-ink">
            Open this page in its own tab
          </a>
        ) : null}
      </div>
    );
  }

  return <WavelengthProvider engine={ready}>{children}</WavelengthProvider>;
}
