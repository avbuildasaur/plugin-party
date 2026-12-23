import { createFileRoute, Navigate } from "@tanstack/react-router";
import { AuthGate } from "@/components/auth-gate";
import { useSupabaseAuth } from "@/lib/supabase-auth";

export const Route = createFileRoute("/sign-in")({
  component: SignInPage,
});

function SignInPage() {
  const { user, loading } = useSupabaseAuth();
  if (loading) {
    return (
      <div className="grid min-h-dvh place-items-center bg-bg text-sm text-muted">Loading…</div>
    );
  }
  if (user) return <Navigate to="/start" replace />;
  return <AuthGate />;
}
