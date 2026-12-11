import { useSupabaseAuth, signOut, setDevUser } from '@/lib/supabase-auth';
import { AuthGate } from './auth-gate';

export function SupabaseAuthBoundary({ children }: { children: React.ReactNode }) {
  const { user, loading, devUser } = useSupabaseAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0d0d0d] text-white flex items-center justify-center">
        <p className="text-gray-400">Loading…</p>
      </div>
    );
  }

  if (!user && !devUser) {
    return <AuthGate>{children}</AuthGate>;
  }

  const displayName = devUser
    ? devUser === 'ankit' ? 'Ankit' : 'Alexis'
    : user?.email || user?.user_metadata?.wallet_address || user?.id.slice(0, 8);

  return (
    <div>
      <div className="bg-[#1a1a1a] border-b border-gray-800 px-4 py-2 flex justify-between items-center text-sm">
        <span className="text-gray-300">
          Signed in as <strong className="text-[#4ade80]">{displayName}</strong>
          {devUser && <span className="ml-2 text-xs text-yellow-400">(dev)</span>}
        </span>
        <div className="flex items-center gap-3">
          {devUser && (
            <button
              onClick={() => setDevUser(devUser === 'ankit' ? 'alexis' : 'ankit')}
              className="text-xs text-gray-400 hover:text-white"
            >
              Switch to {devUser === 'ankit' ? 'Alexis' : 'Ankit'}
            </button>
          )}
          <button onClick={() => signOut()} className="text-gray-400 hover:text-white">
            Sign out
          </button>
        </div>
      </div>
      {children}
    </div>
  );
}
