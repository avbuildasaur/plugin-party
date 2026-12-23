import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Shell } from "@/components/shell";
import { Avatar, cn } from "@/components/ui";
import { leaderboard } from "@/lib/social";
import { useParty } from "@/lib/store";
import { useSupabaseAuth } from "@/lib/supabase-auth";
import type { Period } from "@/lib/types";

export const Route = createFileRoute("/leaderboard")({
  component: LeaderboardPage,
});

const PERIODS: { id: Period; label: string }[] = [
  { id: "week", label: "Week" },
  { id: "month", label: "Month" },
  { id: "all", label: "All" },
];

function LeaderboardPage() {
  const { user: account } = useSupabaseAuth();
  const users = useParty((state) => state.users);
  const votes = useParty((state) => state.votes ?? []);
  const notes = useParty((state) => state.pluginNotes ?? []);
  const guides = useParty((state) => state.pluginGuides ?? []);
  const clips = useParty((state) => state.pluginClips ?? []);
  const currentUserId = useParty((state) => state.currentUserId);
  const [period, setPeriod] = useState<Period>("all");
  const posts = [
    ...notes.map((post) => ({ ...post, kind: "note" as const })),
    ...guides.map((post) => ({ ...post, kind: "guide" as const })),
    ...clips.map((post) => ({ ...post, kind: "clip" as const })),
  ];
  const rows = leaderboard(users, votes, posts, { period, now: Date.now() });

  return (
    <Shell>
      <div className="mx-auto max-w-3xl">
        <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted">Top 20</p>
        <h1 className="font-display text-4xl font-bold tracking-tight">Top contributors</h1>
        <p className="mt-2 text-sm text-muted">See who's being the most helpful to their communities</p>

        <div className="mt-5 inline-flex border-2 border-line p-1">
          {PERIODS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setPeriod(item.id)}
              className={cn("h-9 px-4 text-sm font-bold", period === item.id ? "bg-indigo text-fg" : "text-muted")}
            >
              {item.label}
            </button>
          ))}
        </div>

        <ol className="mt-6 flex flex-col gap-2">
          {rows.map((row, index) => {
            const mine = Boolean(account) && row.user.id === currentUserId;
            const base = row.user.name?.trim() || "Someone";
            const shared =
              users.filter((person) => (person.name?.trim() || "").toLowerCase() === base.toLowerCase()).length > 1;
            const name = shared ? `${base} · ${row.user.id.slice(0, 4)}` : base;
            return (
              <li key={row.user.id}>
                <Link
                  to="/profile/$userId"
                  params={{ userId: row.user.id }}
                  className={cn(
                    "flex min-w-0 items-center gap-3 border-2 px-3 py-3 hover:border-indigo sm:px-4",
                    mine ? "border-violet bg-surface" : "border-line bg-surface",
                  )}
                >
                  <span className="w-8 font-display text-lg font-bold tabular-nums text-tan">{index + 1}</span>
                  <Avatar name={row.user.name} src={row.user.avatarUrl} seed={row.user.id} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">
                      {name}
                      {mine ? <span className="ml-2 text-xs font-bold text-violet">You</span> : null}
                    </p>
                    <p className="truncate text-sm text-muted">{row.user.email}</p>
                  </div>
                  <p className="flex w-12 flex-col items-center">
                    <span className="text-lg leading-none" aria-hidden="true">🔥</span>
                    <span className="mt-1 font-display text-2xl font-bold tabular-nums">{row.count}</span>
                    <span className="sr-only">{row.count === 1 ? "1 fire" : `${row.count} fires`}</span>
                  </p>
                </Link>
              </li>
            );
          })}
        </ol>
      </div>
    </Shell>
  );
}
