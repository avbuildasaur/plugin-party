import { createFileRoute } from "@tanstack/react-router";
import { JobBoard } from "@/components/job-board";
import { Shell } from "@/components/shell";
import { usableName } from "@/lib/account-name";
import { isAccountId } from "@/lib/remote";
import { currentUser, useParty } from "@/lib/store";
import { useSupabaseAuth } from "@/lib/supabase-auth";

export const Route = createFileRoute("/jobs")({
  component: JobsPage,
});

function JobsPage() {
  const user = useParty(currentUser);
  const { user: account, loading } = useSupabaseAuth();
  const signedIn = !loading && Boolean(account);
  const actor = {
    id: signedIn && account && isAccountId(account.id) ? account.id : "guest",
    name: signedIn ? usableName(user.name) || "You" : "You",
  };

  return (
    <Shell>
      <JobBoard actor={actor} signedIn={signedIn} />
    </Shell>
  );
}
