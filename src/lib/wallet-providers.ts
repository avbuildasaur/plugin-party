type EthereumLike = {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
  isMetaMask?: boolean;
  isPhantom?: boolean;
  isCoinbaseWallet?: boolean;
  providers?: EthereumLike[];
};

type SolanaLike = {
  connect?: () => Promise<unknown>;
  isConnected?: boolean;
  isPhantom?: boolean;
  publicKey?: { toBase58?: () => string; toString?: () => string } | null;
  signIn?: unknown;
  signMessage?: unknown;
  signAndSendTransaction?: (transaction: unknown) => Promise<unknown>;
  signTransaction?: (transaction: unknown) => Promise<{ serialize: () => Uint8Array }>;
};

function asEthereum(value: unknown): EthereumLike | null {
  if (!value || typeof value !== "object") return null;
  const wallet = value as EthereumLike;
  if (typeof wallet.request !== "function") return null;
  return wallet;
}

/** Prefer MetaMask over Phantom's Ethereum bridge, which often hangs on sign-in. */
export function resolveEthereumWallet(): {
  wallet: EthereumLike | null;
  warning: string | null;
} {
  if (typeof window === "undefined") return { wallet: null, warning: null };
  const eth = asEthereum((window as unknown as { ethereum?: unknown }).ethereum);
  if (!eth) return { wallet: null, warning: null };

  const list = Array.isArray(eth.providers) && eth.providers.length > 0 ? eth.providers : [eth];
  const metamask = list.find((provider) => provider.isMetaMask && !provider.isPhantom);
  if (metamask) return { wallet: metamask, warning: null };

  const coinbase = list.find((provider) => provider.isCoinbaseWallet);
  if (coinbase) return { wallet: coinbase, warning: null };

  const notPhantom = list.find((provider) => !provider.isPhantom);
  if (notPhantom) return { wallet: notPhantom, warning: null };

  if (eth.isPhantom || list.every((provider) => provider.isPhantom)) {
    return {
      wallet: eth,
      warning: "Phantom's Ethereum mode often hangs on sign-in. Prefer MetaMask for Ethereum, or use Phantom on Solana.",
    };
  }

  return { wallet: eth, warning: null };
}

export function resolveSolanaWallet(): SolanaLike | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as {
    solana?: SolanaLike;
    phantom?: { solana?: SolanaLike };
  };
  return win.phantom?.solana ?? win.solana ?? null;
}

export function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}
