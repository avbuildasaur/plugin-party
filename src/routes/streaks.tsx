import { createFileRoute } from "@tanstack/react-router";
import { Shell } from "@/components/shell";
import { Avatar } from "@/components/ui";
import { shiftISODate } from "@/lib/ranking";
import { currentUser, useParty } from "@/lib/store";

export const Route = createFileRoute("/streaks")({
  component: StreaksPage,
});

function dayLabel(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(y, (m ?? 1) - 1, d ?? 1));
  return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][date.getUTCDay()] ?? "";
}

function StreakStrip({ lastDate, current }: { lastDate: string | null; current: number }) {
  if (!lastDate) {
    return <p className="text-sm text-muted">No streak yet. Rank a new plugin to start one.</p>;
  }
  const days = Array.from({ length: 14 }, (_, index) => shiftISODate(lastDate, index - 13));
  const activeFrom = shiftISODate(lastDate, -(current - 1));
  return (
    <ol className="grid grid-cols-7 gap-2">
      {days.map((day) => {
        const on = day >= activeFrom && day <= lastDate;
        return (
          <li key={day} className="text-center">
            <div
              className={
                on
                  ? "grid h-11 place-items-center border-2 border-indigo bg-indigo text-sm font-bold text-fg"
                  : "grid h-11 place-items-center border-2 border-line bg-surface-2 text-sm text-muted"
              }
            >
              {day.slice(8)}
            </div>
            <p className="mt-1 text-xs text-muted">{dayLabel(day)}</p>
          </li>
        );
      })}
    </ol>
  );
}

function StreaksPage() {
  const user = useParty(currentUser);
  const users = useParty((state) => state.users);

  return (
    <Shell>
      <div className="mx-auto w-full max-w-5xl">
        <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted">{user.name}</p>
        <h1 className="font-display text-4xl font-bold tracking-tight">Streak</h1>
        <p className="mt-2 max-w-xl text-sm text-muted">
          A streak grows when you rank a new plugin on consecutive days. Re-ranking the same one doesn't count.
        </p>

        <div className="mt-6 grid gap-3 sm:grid-cols-2">
          <section className="border-2 border-line bg-surface p-5">
            <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted">Current</p>
            <p className="font-display text-6xl font-bold tabular-nums text-lime">{user.streak.current}</p>
            <p className="text-sm text-muted">days</p>
          </section>
          <section className="border-2 border-tan bg-surface p-5">
            <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted">Longest</p>
            <p className="font-display text-6xl font-bold tabular-nums text-tan">{user.streak.longest}</p>
            <p className="text-sm text-muted">
              {user.streak.lastDate ? `Last ranked ${user.streak.lastDate}` : "No rankings yet"}
            </p>
          </section>
        </div>

        <div className="mt-6">
          <StreakStrip lastDate={user.streak.lastDate} current={user.streak.current} />
        </div>

        <h2 className="mt-8 font-display text-2xl font-bold">Friends</h2>
        <ul className="mt-3 flex flex-col gap-2">
          {users
            .filter((person) => person.id !== user.id)
            .map((person) => (
              <li key={person.id} className="flex items-center gap-3 border-2 border-line bg-surface px-4 py-3">
                <Avatar name={person.name} />
                <p className="min-w-0 flex-1 font-semibold">{person.name}</p>
                <p className="text-sm tabular-nums text-muted">
                  <span className="font-semibold text-indigo">{person.streak.current}</span> current ·{" "}
                  {person.streak.longest} best
                </p>
              </li>
            ))}
        </ul>
      </div>
    </Shell>
  );
}
