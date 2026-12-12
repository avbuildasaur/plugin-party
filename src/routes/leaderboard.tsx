import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Shell } from "@/components/shell";
import { Avatar, CategoryButton, cn } from "@/components/ui";
import { leaderboard } from "@/lib/social";
import { useParty } from "@/lib/store";
import { CATEGORIES, CATEGORY_LABEL, type Category, type Period } from "@/lib/types";

export const Route = createFileRoute("/leaderboard")({
  component: LeaderboardPage,
});

const PERIODS: { id: Period; label: string }[] = [
  { id: "week", label: "Week" },
  { id: "month", label: "Month" },
  { id: "all", label: "All" },
];

function LeaderboardPage() {
  const users = useParty((state) => state.users);
  const currentUserId = useParty((state) => state.currentUserId);
  const [category, setCategory] = useState<Category | "all">("all");
  const [period, setPeriod] = useState<Period>("all");
  const rows = leaderboard(users, { category, period, now: Date.now() });

  return (
    <Shell>
      <div className="mx-auto w-full max-w-5xl">
        <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted">Top 20</p>
        <h1 className="font-display text-4xl font-bold tracking-tight">Ranks</h1>
        <p className="mt-2 text-sm text-muted">Producers ordered by how many plugins they've ranked.</p>

        <div className="mt-5 flex flex-wrap gap-2">
          <CategoryButton label="All" active={category === "all"} onClick={() => setCategory("all")} />
          {CATEGORIES.map((item) => (
            <CategoryButton
              key={item}
              label={CATEGORY_LABEL[item]}
              active={category === item}
              onClick={() => setCategory(item)}
            />
          ))}
        </div>
        <div className="mt-3 inline-flex border-2 border-line p-1">
          {PERIODS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setPeriod(item.id)}
              className={cn(
                "h-9 px-4 text-sm font-bold",
                period === item.id ? "bg-indigo text-fg" : "text-muted",
              )}
            >
              {item.label}
            </button>
          ))}
        </div>

        <ol className="mt-6 flex flex-col gap-2">
          {rows.map((row, index) => {
            const mine = row.user.id === currentUserId;
            return (
              <li
                key={row.user.id}
                className={cn(
                  "flex items-center gap-3 border-2 px-4 py-3",
                  mine ? "border-violet bg-surface" : "border-line bg-surface",
                )}
              >
                <span className="w-8 font-display text-lg font-bold tabular-nums text-tan">{index + 1}</span>
                <Avatar name={row.user.name} />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">
                    {row.user.name}
                    {mine ? <span className="ml-2 text-xs font-bold text-violet">You</span> : null}
                  </p>
                  <p className="text-sm text-muted">{row.user.email}</p>
                </div>
                <p className="text-right">
                  <span className="block font-display text-2xl font-bold tabular-nums">{row.count}</span>
                  <span className="text-xs text-muted">ranked</span>
                </p>
              </li>
            );
          })}
        </ol>
      </div>
    </Shell>
  );
}
