import { AuthGate } from "./auth-gate";
import { useSupabaseAuth } from "@/lib/supabase-auth";

export function SupabaseAuthBoundary({ children }: { children: React.ReactNode }) {
  const { user, loading } = useSupabaseAuth();

  if (loading) {
    return <div className="grid min-h-dvh place-items-center bg-bg text-sm text-muted">Loading…</div>;
  }

  if (!user) return <AuthGate />;

  return <>{children}</>;
}
