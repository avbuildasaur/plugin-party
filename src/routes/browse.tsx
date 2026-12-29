import { useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Shell } from "@/components/shell";
import { GhostButton, MakerLink, PluginArt, PluginBlurb, PluginMeta, SelectInput, TextInput, cn } from "@/components/ui";
import { filterCatalog, findStanding } from "@/lib/social";
import { currentUser, useParty } from "@/lib/store";
import { useSupabaseAuth } from "@/lib/supabase-auth";
import { CATEGORIES, CATEGORY_LABEL, DAW_LABEL, type Category, type Daw, type PriceFilter } from "@/lib/types";

export const Route = createFileRoute("/browse")({
  component: BrowsePage,
});

const PRICES: { id: PriceFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "free", label: "Free" },
  { id: "paid", label: "Paid" },
];

function PriceToggle({ value, onChange }: { value: PriceFilter; onChange: (next: PriceFilter) => void }) {
  const index = Math.max(0, PRICES.findIndex((item) => item.id === value));
  return (
    <div className="relative grid h-11 grid-cols-3 border-2 border-line bg-bg" role="group" aria-label="Price">
      <span
        aria-hidden
        className="absolute inset-y-0 w-1/3 bg-lime transition-transform duration-200 ease-out"
        style={{ transform: `translateX(${index * 100}%)` }}
      />
      {PRICES.map((item) => {
        const active = value === item.id;
        return (
          <button
            key={item.id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(item.id)}
            className={cn(
              "relative z-10 text-sm font-bold transition-colors duration-200",
              active ? "text-ink" : "text-muted hover:text-fg",
            )}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}

function BrowsePage() {
  const navigate = useNavigate();
  const plugins = useParty((state) => state.plugins);
  const user = useParty(currentUser);
  const setActiveCategory = useParty((state) => state.setActiveCategory);
  const { user: account } = useSupabaseAuth();
  const [text, setText] = useState("");
  const [category, setCategory] = useState<Category | "all">("all");
  const [price, setPrice] = useState<PriceFilter>("all");
  const [daw, setDaw] = useState<Daw | "any">("any");
  const results = filterCatalog(plugins, { text, category, price, daw });

  return (
    <Shell>
      <div className="mx-auto max-w-5xl">
        <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted">Plugin Catalog</p>
        <h1 className="font-display text-4xl font-bold tracking-tight">Browse Plugins</h1>
        <p className="mt-2 max-w-xl text-sm text-muted">Add the favorite plugins you use to your profile</p>
        <Link
          to={account ? "/plugins" : "/sign-in"}
          className="mt-4 inline-flex h-11 items-center border-2 border-lime bg-lime px-4 text-sm font-bold text-ink"
        >
          My Plugins
        </Link>

        <div className="mt-6 grid gap-3 md:grid-cols-4">
          <TextInput
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder="Search name or maker"
            aria-label="Search plugins"
            className="md:col-span-2"
          />
          <SelectInput
            aria-label="Category"
            value={category}
            onChange={(event) => setCategory(event.target.value as Category | "all")}
          >
            <option value="all">All categories</option>
            {CATEGORIES.map((item) => (
              <option key={item} value={item}>
                {CATEGORY_LABEL[item]}
              </option>
            ))}
          </SelectInput>
          <PriceToggle value={price} onChange={setPrice} />
          <SelectInput
            aria-label="DAW"
            value={daw}
            onChange={(event) => setDaw(event.target.value as Daw | "any")}
            className="md:col-span-2"
          >
            <option value="any">Any DAW</option>
            {(Object.keys(DAW_LABEL) as Daw[]).map((item) => (
              <option key={item} value={item}>
                {DAW_LABEL[item]}
              </option>
            ))}
          </SelectInput>
        </div>

        <p className="mt-4 text-sm text-muted">{results.length} plugins</p>
        {results.length === 0 ? (
          <p className="mt-6 text-sm text-muted">Nothing matches. Try a maker, or clear a filter.</p>
        ) : (
          <ul className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {results.map((plugin) => {
              const standing = findStanding(user, plugins, plugin.id);
              return (
                <li key={plugin.id} className="flex h-full min-w-0 flex-col border-2 border-line bg-surface transition-colors duration-150 hover:border-indigo">
                  <Link
                    to="/plugin/$pluginId"
                    params={{ pluginId: plugin.id }}
                    className="flex flex-1 flex-col gap-3 p-4 pb-0"
                  >
                    <PluginArt plugin={plugin} rank={account ? (standing?.rank ?? null) : null} className="aspect-video w-full" />
                    <div>
                      <p className="break-words font-semibold">{plugin.name}</p>
                      <p className="text-sm text-muted">{plugin.maker}</p>
                    </div>
                    <PluginBlurb plugin={plugin} />
                    <PluginMeta category={plugin.category} priceType={plugin.priceType} daw={plugin.daw} />
                    {account ? (
                      <p className="mt-auto text-sm font-semibold text-tan">
                        {standing ? `Your rank #${standing.rank}` : "Not ranked yet"}
                      </p>
                    ) : null}
                  </Link>
                  <div className="flex flex-col gap-3 px-4 pb-4 pt-3">
                    <MakerLink plugin={plugin} />
                    <GhostButton
                      type="button"
                      className="w-full !bg-bg"
                      onClick={() => {
                        setActiveCategory(plugin.category);
                        void navigate({ to: "/rank/$pluginId", params: { pluginId: plugin.id } });
                      }}
                    >
                      {account && standing ? "Re-rank" : "Add to profile"}
                    </GhostButton>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Shell>
  );
}
