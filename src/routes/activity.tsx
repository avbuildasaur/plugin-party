import { createFileRoute, Navigate } from "@tanstack/react-router";
import { Shell, AccountLinks } from "@/components/shell";
import { ActivityFeed } from "@/routes/feed";
import { currentUser, useParty } from "@/lib/store";
import { useSupabaseAuth } from "@/lib/supabase-auth";

export const Route = createFileRoute("/activity")({
  component: ActivityPage,
});

function ActivityPage() {
  const user = useParty(currentUser);
  const { user: account, loading } = useSupabaseAuth();
  if (loading) return null;
  if (!account) return <Navigate to="/browse" replace />;
  return (
    <Shell>
      <div className="mx-auto max-w-3xl">
        <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted">{user.name}</p>
        <h1 className="font-display text-4xl font-bold tracking-tight">My Activity</h1>
        <div className="mt-4">
          <AccountLinks />
        </div>
        <p className="mt-2 text-sm text-muted">Your notes, guides, sounds, rankings, jobs, and songs.</p>
        <ActivityFeed mode="mine" userId={account.id} />
      </div>
    </Shell>
  );
}
