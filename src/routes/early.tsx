import { createFileRoute, Link } from "@tanstack/react-router";
import { Shell } from "@/components/shell";
import { Avatar } from "@/components/ui";
import { formatStamp } from "@/lib/social";
import { useParty } from "@/lib/store";

export const Route = createFileRoute("/early")({
  component: EarlyPage,
});

function EarlyPage() {
  const users = useParty((state) => state.users);
  const rows = users
    .filter((user) => user.id !== "guest" && user.joinedAt)
    .sort((a, b) => (a.joinedAt ?? 0) - (b.joinedAt ?? 0))
    .slice(0, 5);

  return (
    <Shell>
      <div className="mx-auto max-w-3xl">
        <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted">First five</p>
        <h1 className="font-display text-4xl font-bold tracking-tight">Early Adopters</h1>
        <p className="mt-2 text-sm text-muted">The first five accounts to sign in. Signing in is enough. A post is not required.</p>
        {rows.length === 0 ? (
          <p className="mt-8 text-sm text-muted">No one has signed in yet.</p>
        ) : (
          <ol className="mt-6 flex flex-col gap-2">
            {rows.map((user, index) => {
              const base = user.name?.trim() || "Someone";
              const shared =
                users.filter((person) => (person.name?.trim() || "").toLowerCase() === base.toLowerCase()).length > 1;
              const name = shared ? `${base} · ${user.id.slice(0, 4)}` : base;
              return (
                <li key={user.id}>
                  <Link
                    to="/profile/$userId"
                    params={{ userId: user.id }}
                    className="flex min-w-0 items-center gap-3 border-2 border-line bg-surface px-3 py-3 hover:border-indigo sm:px-4"
                  >
                    <span className="w-8 font-display text-lg font-bold tabular-nums text-tan">{index + 1}</span>
                    <Avatar name={user.name} src={user.avatarUrl} seed={user.id} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">{name}</p>
                      <p className="truncate text-sm text-muted">Joined {formatStamp(user.joinedAt ?? 0)}</p>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </Shell>
  );
}
