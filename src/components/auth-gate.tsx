import { useState } from 'react';
import { signInWithMagicLink, signInWithEthereum, signInWithSolana, setDevUser } from '@/lib/supabase-auth';

export function AuthGate({ children }: { children: React.ReactNode }) {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleMagic = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setLoading(true);
    setError(null);
    const { error: err } = await signInWithMagicLink(email.trim());
    setLoading(false);
    if (err) setError(err.message);
    else setSent(true);
  };

  const handleWallet = async (kind: 'ethereum' | 'solana') => {
    setLoading(true);
    setError(null);
    const fn = kind === 'ethereum' ? signInWithEthereum : signInWithSolana;
    const { error: err } = await fn();
    setLoading(false);
    if (err) setError(err.message);
  };

  if (sent) {
    return (
      <div className="min-h-screen bg-[#0d0d0d] text-white flex items-center justify-center p-6">
        <div className="max-w-sm text-center">
          <h1 className="text-2xl font-bold text-[#4ade80] mb-4">Check your email</h1>
          <p className="text-gray-300">
            We sent a magic link to <strong>{email}</strong>. Click it to sign in.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0d0d0d] text-white flex items-center justify-center p-6">
      <div className="w-full max-w-sm space-y-6">
        <div>
          <h1 className="text-3xl font-bold text-[#4ade80]">Plugin Party</h1>
          <p className="text-gray-400 text-sm mt-1">Sign in with email or a wallet</p>
        </div>

        <form onSubmit={handleMagic} className="space-y-3">
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className="w-full bg-[#1a1a1a] border border-gray-700 px-4 py-3 rounded"
            required
          />
          <button
            type="submit"
            disabled={loading}
            className="w-full bg-[#4ade80] text-black font-bold py-3 rounded disabled:opacity-50"
          >
            {loading ? 'Sending…' : 'Send magic link'}
          </button>
        </form>

        <div className="flex items-center gap-3 text-gray-500 text-xs">
          <div className="flex-1 h-px bg-gray-700" />
          or
          <div className="flex-1 h-px bg-gray-700" />
        </div>

        <div className="space-y-2">
          <button
            type="button"
            onClick={() => handleWallet('ethereum')}
            disabled={loading}
            className="w-full bg-[#1a1a1a] border border-gray-700 hover:border-[#4ade80] text-white py-3 rounded font-medium disabled:opacity-50"
          >
            Sign in with Ethereum wallet
          </button>
          <button
            type="button"
            onClick={() => handleWallet('solana')}
            disabled={loading}
            className="w-full bg-[#1a1a1a] border border-gray-700 hover:border-[#4ade80] text-white py-3 rounded font-medium disabled:opacity-50"
          >
            Sign in with Solana wallet
          </button>
        </div>

        {error && <p className="text-red-400 text-sm">{error}</p>}

        <div className="pt-4 border-t border-gray-800">
          <p className="text-xs text-gray-500 mb-2">Dev testing</p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setDevUser('ankit')}
              className="flex-1 bg-yellow-500/20 border border-yellow-500/40 text-yellow-300 py-2.5 rounded font-medium text-sm"
            >
              I'm Ankit
            </button>
            <button
              type="button"
              onClick={() => setDevUser('alexis')}
              className="flex-1 bg-yellow-500/20 border border-yellow-500/40 text-yellow-300 py-2.5 rounded font-medium text-sm"
            >
              I'm Alexis
            </button>
          </div>
        </div>

        <p className="text-xs text-gray-500">
          Wallet sign-in uses a secure message signature (SIWE / SIWS). No private keys leave your wallet.
        </p>
      </div>
    </div>
  );
}
