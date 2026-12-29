import { useEffect, useRef, useState } from "react";
import { createFileRoute, Link, Navigate } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import { AddDialog } from "@/components/add-dialog";
import { Shell, AccountLinks } from "@/components/shell";
import { CategoryButton, MakerLink, Pill, PluginArt, PluginBlurb, PrimaryButton, ScoreMeter, cn } from "@/components/ui";
import { explainRanking } from "@/lib/ranking";
import { standings } from "@/lib/social";
import { currentUser, useParty } from "@/lib/store";
import { sessionLabel } from "@/lib/account-name";
import { useSupabaseAuth } from "@/lib/supabase-auth";
import { CATEGORIES, CATEGORY_LABEL, type PriceFilter } from "@/lib/types";

export const Route = createFileRoute("/plugins")({
  component: BoardPage,
});

const FILTERS: { id: PriceFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "free", label: "Free" },
  { id: "paid", label: "Paid" },
];

function BoardPage() {
  const { user: account, session, loading } = useSupabaseAuth();
  const [adding, setAdding] = useState(false);
  const user = useParty(currentUser);
  const plugins = useParty((state) => state.plugins);
  const category = useParty((state) => state.activeCategory);
  const priceFilter = useParty((state) => state.priceFilter);
  const setActiveCategory = useParty((state) => state.setActiveCategory);
  const setPriceFilter = useParty((state) => state.setPriceFilter);
  const placeOnBoard = useParty((state) => state.placeOnBoard);
  const choseCategory = useRef(false);
  const rows = standings(user, plugins, category, priceFilter);
  const names = new Map(plugins.map((plugin) => [plugin.id, plugin.name]));
  const rankedCount = CATEGORIES.reduce((sum, item) => sum + (user.rankings[item]?.length ?? 0), 0);
  const notes = useParty((state) => state.pluginNotes ?? []);
  const displayName = sessionLabel(account, session?.access_token, user.id === account?.id ? user.name : "");
  const title = displayName ? `${displayName}'s Plugins` : "My Plugins";

  useEffect(() => {
    if (!account || user.id !== account.id) return;
    const ranked = new Set(CATEGORIES.flatMap((item) => (user.rankings[item] ?? []).map((entry) => entry.pluginId)));
    const missing = [
      ...new Set(notes.filter((item) => item.userId === user.id && !ranked.has(item.pluginId)).map((item) => item.pluginId)),
    ];
    if (missing.length) placeOnBoard(missing);
  }, [account, user, notes, placeOnBoard]);

  useEffect(() => {
    if (choseCategory.current) return;
    if ((user.rankings[category]?.length ?? 0) > 0) return;
    const next = CATEGORIES.find((item) => (user.rankings[item]?.length ?? 0) > 0);
    if (next) setActiveCategory(next);
  }, [user, category, setActiveCategory]);

  if (loading) {
    return (
      <Shell>
        <p className="text-sm text-muted">Loading…</p>
      </Shell>
    );
  }

  if (!account) return <Navigate to="/browse" replace />;
  const started = rankedCount > 0 || notes.some((item) => item.userId === user.id);
  if (!started) return <Navigate to="/start" replace />;
  const rankedIds = new Set(CATEGORIES.flatMap((item) => (user.rankings[item] ?? []).map((entry) => entry.pluginId)));
  const stillToRank = (user.followedPlugins ?? []).filter((id) => !rankedIds.has(id));

  if (rankedCount === 0) {
    return (
      <Shell>
        <div className="mx-auto flex min-h-[68vh] w-full max-w-xl flex-col items-center justify-center px-2 text-center">
          <p className="text-xs font-medium uppercase tracking-[0.16em] text-lime">My Plugins</p>
          <h1 className="mt-3 font-display text-5xl font-bold tracking-tight md:text-6xl">{title}</h1>
          <div className="mt-4 flex justify-center">
            <AccountLinks />
          </div>
          <p className="mt-4 max-w-md text-sm leading-relaxed text-muted">
            Pick one plugin you actually use. It lands at #1. The next one is a head-to-head.
          </p>
          <PrimaryButton type="button" className="mt-8 h-14 px-8 text-base" onClick={() => setAdding(true)}>
            Rank your first plugin
          </PrimaryButton>
          <Link to="/browse" className="mt-4 text-sm font-semibold text-tan hover:text-lime">
            Browse all plugins
          </Link>
        </div>
        <AddDialog open={adding} onClose={() => setAdding(false)} />
      </Shell>
    );
  }

  return (
    <Shell>
      <div className="mx-auto w-full max-w-4xl">
        <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <h1 className="break-words font-display text-3xl font-bold tracking-tight sm:text-4xl">{title}</h1>
            <AccountLinks />
            <p className="text-sm text-muted">{CATEGORY_LABEL[category]}</p>
          </div>
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
            <Link
              to="/browse"
              className="inline-flex h-11 w-full items-center justify-center border-2 border-line px-4 text-sm font-bold text-fg hover:border-indigo sm:w-auto"
            >
              Browse all plugins
            </Link>
            <PrimaryButton type="button" className="w-full sm:w-auto" onClick={() => setAdding(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add
            </PrimaryButton>
          </div>
        </div>

        <div className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:overflow-visible md:px-0">
          {CATEGORIES.map((item) => (
            <CategoryButton
              key={item}
              label={CATEGORY_LABEL[item]}
              count={user.rankings[item].length}
              active={item === category}
              onClick={() => {
                choseCategory.current = true;
                setActiveCategory(item);
              }}
            />
          ))}
        </div>

        <div className="mb-5 grid w-full grid-cols-3 border-2 border-line p-1 sm:inline-grid sm:w-auto">
          {FILTERS.map((filter) => (
            <button
              key={filter.id}
              type="button"
              onClick={() => setPriceFilter(filter.id)}
              className={cn(
                "h-9 w-full px-2 text-sm font-bold sm:px-4",
                priceFilter === filter.id ? "bg-indigo text-fg" : "text-muted",
              )}
            >
              {filter.label}
            </button>
          ))}
        </div>

        {stillToRank.length ? (
          <div className="mb-5 border-2 border-line bg-surface px-4 py-4">
            <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted">Still to rank</p>
            <p className="mt-1 text-sm text-muted">These share a category with one you already placed. They are not ranked yet.</p>
            <ul className="mt-3 flex flex-col gap-2">
              {stillToRank.map((id) => {
                const plugin = plugins.find((item) => item.id === id);
                if (!plugin) return null;
                return (
                  <li key={id}>
                    <Link
                      to="/rank/$pluginId"
                      params={{ pluginId: id }}
                      className="flex items-center justify-between gap-3 border-2 border-line bg-bg px-3 py-2"
                    >
                      <span className="truncate font-semibold">{plugin.name}</span>
                      <span className="text-sm font-bold text-lime">Rank</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}

        {rows.length === 0 ? (
          <div className="border-2 border-dashed border-line px-5 py-10 text-center">
            <p className="font-display text-2xl font-bold">No {CATEGORY_LABEL[category].toLowerCase()}s on this board</p>
            <p className="mx-auto mt-2 max-w-sm text-sm text-muted">
              Add one you actually use. We'll only ask you to compare it with plugins already in this category.
            </p>
            <PrimaryButton type="button" className="mt-5" onClick={() => setAdding(true)}>
              Add a plugin
            </PrimaryButton>
          </div>
        ) : (
          <ol className="flex flex-col gap-2">
            {rows.map((row) => (
              <li key={row.plugin.id} className="w-full min-w-0 border-2 border-line bg-surface transition-colors duration-150 hover:border-indigo">
                <Link
                  to="/plugin/$pluginId"
                  params={{ pluginId: row.plugin.id }}
                  className="block px-4 pt-4"
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
                    <PluginArt plugin={row.plugin} rank={row.rank} className="aspect-video w-full sm:h-24 sm:w-40 sm:aspect-auto" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-3">
                        <p className="min-w-0 break-words font-semibold">{row.plugin.name}</p>
                        <Pill tone={row.plugin.priceType === "paid" ? "tan" : "lime"}>
                          {row.plugin.priceType === "free" ? "Free" : row.plugin.priceType === "paid" ? "Paid" : "Free tier"}
                        </Pill>
                      </div>
                      <p className="truncate text-sm text-muted">{row.plugin.maker}</p>
                      {(user.rankings[category]?.length ?? 0) >= 4 && row.rank <= 3 ? (
                        <div className="mt-2">
                          <ScoreMeter elo={row.elo} />
                        </div>
                      ) : null}
                    </div>
                  </div>
                  <PluginBlurb plugin={row.plugin} className="mt-3 w-full" />
                  <p className="mt-2 w-full text-sm text-violet">
                    {explainRanking(row.ranking, (id) => names.get(id) ?? "a plugin")}
                  </p>
                </Link>
                <div className="px-4 pb-4 pt-3">
                  <MakerLink plugin={row.plugin} />
                </div>
              </li>
            ))}
          </ol>
        )}
      </div>
      <AddDialog open={adding} onClose={() => setAdding(false)} />
    </Shell>
  );
}
