import { useEffect, useRef, useState } from "react";
import { createFileRoute, Navigate } from "@tanstack/react-router";
import { AuthGate } from "@/components/auth-gate";
import { takeReturn } from "@/lib/return-to";
import { useSupabaseAuth } from "@/lib/supabase-auth";

export const Route = createFileRoute("/sign-in")({
  component: SignInPage,
});

function SignInPage() {
  const { user, loading } = useSupabaseAuth();
  const [goStart, setGoStart] = useState(false);
  const sent = useRef(false);

  useEffect(() => {
    if (loading || !user || sent.current) return;
    sent.current = true;
    const back = takeReturn();
    if (back) {
      window.location.replace(back);
      return;
    }
    setGoStart(true);
  }, [loading, user]);

  if (loading || (user && !goStart)) {
    return <div className="grid min-h-dvh place-items-center bg-bg text-sm text-muted">Loading…</div>;
  }
  if (user) return <Navigate to="/start" replace />;
  return <AuthGate />;
}
