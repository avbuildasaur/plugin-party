import { useRef, useState } from "react";
import { createFileRoute, Link, Navigate, useNavigate } from "@tanstack/react-router";
import { maxComparisons, nextOpponent } from "@/lib/ranking";
import { PluginArt, PluginBlurb } from "@/components/ui";
import { useParty } from "@/lib/store";
import { useSupabaseAuth } from "@/lib/supabase-auth";
import { rememberReturn } from "@/lib/return-to";
import { CATEGORY_LABEL, type Plugin } from "@/lib/types";
import type { RankEntry } from "@/lib/types";

export const Route = createFileRoute("/rank/$pluginId")({
  component: RankPage,
});

function RankPage() {
  const { pluginId } = Route.useParams();
  const plugins = useParty((state) => state.plugins);
  const userId = useParty((state) => state.currentUserId);
  const users = useParty((state) => state.users);
  const plugin = plugins.find((item) => item.id === pluginId);
  const user = users.find((item) => item.id === userId);
  const { user: account, loading } = useSupabaseAuth();

  if (loading) {
    return <main className="grid min-h-dvh place-items-center bg-bg text-sm text-muted">Loading…</main>;
  }
  if (!account) {
    rememberReturn();
    return <Navigate to="/sign-in" replace />;
  }

  if (!plugin || !user) {
    return (
      <main className="grid min-h-dvh place-items-center bg-bg px-6 text-center">
        <div>
          <p className="font-display text-3xl font-bold">Plugin missing</p>
          <Link to="/plugins" className="mt-4 inline-block text-sm font-semibold text-lime">
            Back to the board
          </Link>
        </div>
      </main>
    );
  }

  return <Duel key={`${user.id}:${plugin.id}`} pluginId={plugin.id} />;
}

function Duel({ pluginId }: { pluginId: string }) {
  const navigate = useNavigate();
  const plugins = useParty((state) => state.plugins);
  const userId = useParty((state) => state.currentUserId);
  const users = useParty((state) => state.users);
  const commitRanking = useParty((state) => state.commitRanking);
  const plugin = plugins.find((item) => item.id === pluginId)!;
  const user = users.find((item) => item.id === userId)!;
  const snapshot = useRef<RankEntry[] | null>(null);
  if (!snapshot.current) {
    snapshot.current = user.rankings[plugin.category].filter((entry) => entry.pluginId !== plugin.id);
  }
  const others = snapshot.current;
  const [low, setLow] = useState(0);
  const [high, setHigh] = useState(others.length);
  const [step, setStep] = useState(0);
  const [log, setLog] = useState<{ opponentId: string; won: boolean }[]>([]);
  const [locked, setLocked] = useState(false);
  const [rankError, setRankError] = useState("");
  const finishing = useRef(false);
  const total = maxComparisons(others.length);
  const mid = nextOpponent(low, high);
  const opponent = mid == null ? null : others[mid];
  const opponentPlugin = opponent ? plugins.find((item) => item.id === opponent.pluginId) : null;

  async function finish(index: number, comparisons: { opponentId: string; won: boolean }[]) {
    if (finishing.current) return;
    finishing.current = true;
    setLocked(true);
    setRankError("");
    const message = await commitRanking(plugin.id, index, comparisons);
    if (message) {
      finishing.current = false;
      setLocked(false);
      setRankError(message);
      return;
    }
    void navigate({ to: "/plugins" });
  }

  function choose(candidateWins: boolean) {
    if (mid == null || !opponent || locked) return;
    const nextLog = [...log, { opponentId: opponent.pluginId, won: candidateWins }];
    const nextLow = candidateWins ? low : mid + 1;
    const nextHigh = candidateWins ? mid : high;
    if (nextLow >= nextHigh) {
      finish(nextLow, nextLog);
      return;
    }
    setLog(nextLog);
    setLow(nextLow);
    setHigh(nextHigh);
    setStep((value) => value + 1);
  }

  return (
    <main className="flex min-h-dvh flex-col bg-bg px-4 py-5 text-fg md:px-8">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3">
        <Link to="/plugins" className="text-sm font-medium text-muted hover:text-fg">
          Cancel
        </Link>
        <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted">
          {CATEGORY_LABEL[plugin.category]}
        </p>
        <p className="text-sm tabular-nums text-muted">
          {others.length === 0 ? "Solo" : `${Math.min(step + 1, total)} of ${total}`}
        </p>
      </header>

      <div className="mx-auto mt-4 h-1.5 w-full max-w-5xl bg-surface-2">
        <div
          className="h-full bg-lime transition-[width] duration-200"
          style={{ width: others.length === 0 ? "100%" : `${(step / Math.max(total, 1)) * 100}%` }}
        />
      </div>

      {others.length === 0 || !opponentPlugin ? (
        <section className="mx-auto flex w-full max-w-xl flex-1 flex-col items-center justify-center text-center">
          <p className="text-xs font-medium uppercase tracking-[0.16em] text-violet">Nothing to beat</p>
          <h1 className="mt-3 font-display text-4xl font-bold md:text-5xl">{plugin.name}</h1>
          <p className="mt-3 text-muted">
            It's the first {CATEGORY_LABEL[plugin.category].toLowerCase()} on {user.name}'s board, so it lands at #1.
          </p>
          <button
            type="button"
            className="mt-8 h-14 w-full max-w-sm border-2 border-lime bg-lime text-base font-bold text-ink press"
            onClick={() => finish(0, [])}
          >
            Lock in #1
          </button>
        </section>
      ) : (
        <section className="mx-auto flex w-full max-w-5xl flex-1 flex-col">
          <div className="py-6 text-center">
            <h1 className="font-display text-3xl font-bold md:text-5xl">Which hits harder?</h1>
            <p className="mt-2 text-sm text-muted">Tap the one you'd reach for first.</p>
          </div>
          <div className="grid min-w-0 flex-1 grid-cols-1 gap-3 md:grid-cols-2 md:gap-4">
            <DuelCard plugin={plugin} kicker="New" onClick={() => choose(true)} />
            <div className="grid place-items-center md:hidden">
              <span className="font-edge text-sm font-bold italic tracking-[0.2em] text-violet">VS</span>
            </div>
            <DuelCard plugin={opponentPlugin} kicker={`#${mid! + 1} now`} onClick={() => choose(false)} />
          </div>
        </section>
      )}
      {rankError ? <p className="mx-auto mt-4 max-w-xl text-center text-sm text-tan">{rankError}</p> : null}
    </main>
  );
}

function DuelCard({
  plugin,
  kicker,
  onClick,
}: {
  plugin: Plugin;
  kicker: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Choose ${plugin.name}`}
      className="flex min-h-44 w-full min-w-0 flex-col items-start gap-3 border-2 border-line bg-surface p-4 text-left transition-[border-color] duration-150 hover:border-indigo press md:min-h-80"
    >
      <span className="font-edge text-xs font-bold italic uppercase tracking-[0.14em] text-lime">{kicker}</span>
      <PluginArt plugin={plugin} className="aspect-video w-full" />
      <span>
        <span className="block break-words font-display text-3xl font-bold leading-tight md:text-4xl">{plugin.name}</span>
        <span className="mt-1 block text-sm text-muted">{plugin.maker}</span>
      </span>
      <PluginBlurb plugin={plugin} />
      <span className="text-sm font-bold text-tan">This one</span>
    </button>
  );
}
