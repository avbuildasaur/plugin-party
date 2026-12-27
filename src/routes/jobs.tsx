import { createFileRoute } from "@tanstack/react-router";
import { JobBoard } from "@/components/job-board";
import { Shell } from "@/components/shell";
import { usableName } from "@/lib/account-name";
import { currentUser, useParty } from "@/lib/store";
import { useSupabaseAuth } from "@/lib/supabase-auth";
import { useJobBoard } from "@/lib/job-board";

export const Route = createFileRoute("/jobs")({
  component: JobsPage,
});

function JobsPage() {
  const user = useParty(currentUser);
  const { user: account, loading } = useSupabaseAuth();
  const boardName = useJobBoard((state) => state.boardName);
  const signedIn = !loading && Boolean(account);
  const accountName = signedIn ? usableName(user.name) : "";
  const name = accountName || boardName.trim() || "You";
  const actor = {
    id: signedIn ? user.id : "guest",
    name,
  };

  return (
    <Shell>
      <JobBoard actor={actor} accountName={accountName} />
    </Shell>
  );
}
