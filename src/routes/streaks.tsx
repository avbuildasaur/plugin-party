import { createFileRoute, Link, Navigate } from "@tanstack/react-router";
import { Shell, AccountLinks } from "@/components/shell";
import { Avatar } from "@/components/ui";
import { shiftISODate } from "@/lib/ranking";
import { currentUser, useParty } from "@/lib/store";
import { useSupabaseAuth } from "@/lib/supabase-auth";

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
    return <p className="text-sm text-muted">No streak yet. Rank a plugin, post a note, upload something, post a song of the day, or post, accept, or finish a job.</p>;
  }
  const days = Array.from({ length: 14 }, (_, index) => shiftISODate(lastDate, index - 13));
  const activeFrom = shiftISODate(lastDate, -(current - 1));
  return (
    <ol className="grid grid-cols-7 gap-1.5 sm:gap-2">
      {days.map((day) => {
        const on = day >= activeFrom && day <= lastDate;
        return (
          <li key={day} className="text-center">
            <div
              className={
                on
                  ? "grid aspect-square w-full place-items-center border-2 border-indigo bg-indigo text-xs font-bold text-fg sm:text-sm"
                  : "grid aspect-square w-full place-items-center border-2 border-line bg-surface-2 text-xs text-muted sm:text-sm"
              }
            >
              {day.slice(8)}
            </div>
            <p className="mt-1 truncate text-[10px] text-muted sm:text-xs">{dayLabel(day)}</p>
          </li>
        );
      })}
    </ol>
  );
}

function StreaksPage() {
  const user = useParty(currentUser);
  const users = useParty((state) => state.users);
  const { user: account, loading } = useSupabaseAuth();
  if (loading) return null;
  if (!account) return <Navigate to="/browse" replace />;

  return (
    <Shell>
      <div className="mx-auto max-w-3xl">
        <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted">{user.name}</p>
        <h1 className="font-display text-4xl font-bold tracking-tight">Streaks</h1>
        <AccountLinks />
        <p className="mt-2 max-w-xl text-sm text-muted">
          A day counts when you post a job, accept a job, finish a job, post a song or album of the day, rank a new plugin, post a note, publish a guide, or upload a clip or a sound. More than one of those on the same day still counts as one day.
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
              {user.streak.lastDate ? `Last active ${user.streak.lastDate}` : "Nothing logged yet"}
            </p>
          </section>
        </div>

        <div className="mt-6">
          <StreakStrip lastDate={user.streak.lastDate} current={user.streak.current} />
        </div>

        <h2 className="mt-8 font-display text-2xl font-bold">Longest streaks</h2>
        <p className="mt-2 text-sm text-muted">Everyone on Plugin Party, ordered by their best run.</p>
        <ol className="mt-3 flex flex-col gap-2">
          {[...users]
            .filter((person) => !person.behindTheScenes)
            .sort(
              (a, b) =>
                b.streak.longest - a.streak.longest ||
                b.streak.current - a.streak.current ||
                a.name.localeCompare(b.name),
            )
            .map((person, index) => (
              <li key={person.id}>
                <Link
                  to="/profile/$userId"
                  params={{ userId: person.id }}
                  className="flex min-w-0 items-center gap-3 border-2 border-line bg-surface px-3 py-3 hover:border-indigo sm:px-4"
                >
                  <span className="w-8 font-display text-lg font-bold tabular-nums text-tan">{index + 1}</span>
                  <Avatar name={person.name} src={person.avatarUrl} seed={person.id} hot={person.streak.current > 0 && person.streak.current === person.streak.longest} />
                  <p className="min-w-0 flex-1 truncate font-semibold">
                    {person.name}
                    {person.id === user.id ? <span className="ml-2 text-xs font-bold text-violet">You</span> : null}
                  </p>
                  <p className="shrink-0 text-right text-sm tabular-nums text-muted">
                    <span className="block font-display text-2xl font-bold text-indigo">{person.streak.longest}</span>
                    best · {person.streak.current} now
                  </p>
                </Link>
              </li>
            ))}
        </ol>
      </div>
    </Shell>
  );
}
