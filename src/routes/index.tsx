import { useState } from "react";
import { createFileRoute, Link, Navigate } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import { AddDialog } from "@/components/add-dialog";
import { Shell } from "@/components/shell";
import { CategoryButton, MakerLink, Pill, PluginArt, PluginBlurb, PrimaryButton, ScoreMeter, cn } from "@/components/ui";
import { explainRanking } from "@/lib/ranking";
import { standings } from "@/lib/social";
import { currentUser, useParty } from "@/lib/store";
import { useSupabaseAuth } from "@/lib/supabase-auth";
import { CATEGORIES, CATEGORY_LABEL, type PriceFilter } from "@/lib/types";

export const Route = createFileRoute("/")({
  component: BoardPage,
});

const FILTERS: { id: PriceFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "free", label: "Free" },
  { id: "paid", label: "Paid" },
];

function BoardPage() {
  const { user: account, loading } = useSupabaseAuth();
  const [adding, setAdding] = useState(false);
  const user = useParty(currentUser);
  const plugins = useParty((state) => state.plugins);
  const category = useParty((state) => state.activeCategory);
  const priceFilter = useParty((state) => state.priceFilter);
  const setActiveCategory = useParty((state) => state.setActiveCategory);
  const setPriceFilter = useParty((state) => state.setPriceFilter);
  const rows = standings(user, plugins, category, priceFilter);
  const names = new Map(plugins.map((plugin) => [plugin.id, plugin.name]));

  if (loading) {
    return (
      <Shell>
        <p className="text-sm text-muted">Loading…</p>
      </Shell>
    );
  }

  if (!account) return <Navigate to="/browse" replace />;

  return (
    <Shell>
      <div className="mx-auto w-full max-w-4xl">
        <div className="mb-6 flex items-end justify-between gap-3">
          <div>
            <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted">{user.name}'s contributions</p>
            <h1 className="font-display text-4xl font-bold tracking-tight">{CATEGORY_LABEL[category]}</h1>
          </div>
          <PrimaryButton type="button" onClick={() => setAdding(true)}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add
          </PrimaryButton>
        </div>

        <div className="mb-4 flex flex-wrap gap-2">
          {CATEGORIES.map((item) => (
            <CategoryButton
              key={item}
              label={CATEGORY_LABEL[item]}
              count={user.rankings[item].length}
              active={item === category}
              onClick={() => setActiveCategory(item)}
            />
          ))}
        </div>

        <div className="mb-5 inline-flex border-2 border-line p-1">
          {FILTERS.map((filter) => (
            <button
              key={filter.id}
              type="button"
              onClick={() => setPriceFilter(filter.id)}
              className={cn(
                "h-9 px-4 text-sm font-bold",
                priceFilter === filter.id ? "bg-indigo text-fg" : "text-muted",
              )}
            >
              {filter.label}
            </button>
          ))}
        </div>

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
              <li key={row.plugin.id} className="border-2 border-line bg-surface transition-colors duration-150 hover:border-indigo">
                <Link
                  to="/plugin/$pluginId"
                  params={{ pluginId: row.plugin.id }}
                  className="block px-4 pt-4"
                >
                  <div className="flex items-start gap-3">
                    <PluginArt plugin={row.plugin} rank={row.rank} className="h-24 w-40" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-3">
                        <p className="truncate font-semibold">{row.plugin.name}</p>
                        <Pill tone={row.plugin.priceType === "paid" ? "tan" : "lime"}>
                          {row.plugin.priceType === "free" ? "Free" : row.plugin.priceType === "paid" ? "Paid" : "Free tier"}
                        </Pill>
                      </div>
                      <p className="truncate text-sm text-muted">{row.plugin.maker}</p>
                      <div className="mt-2">
                        <ScoreMeter elo={row.elo} />
                      </div>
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
