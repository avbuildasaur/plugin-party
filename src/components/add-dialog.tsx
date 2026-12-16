import { useEffect, useId, useMemo, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { currentUser, useParty } from "@/lib/store";
import type { Category, Daw, PriceType } from "@/lib/types";
import { CATEGORIES, CATEGORY_LABEL, DAW_LABEL, PRICE_LABEL } from "@/lib/types";
import { CategoryButton, FieldLabel, GhostButton, PrimaryButton, SelectInput, TextInput } from "./ui";

const PRICES: PriceType[] = ["free", "paid", "free_tier"];
const DAWS: Daw[] = ["all", "logic", "ableton", "protools", "vst", "au"];

export function AddDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const plugins = useParty((state) => state.plugins);
  const addPlugin = useParty((state) => state.addPlugin);
  const user = useParty(currentUser);
  const navigate = useNavigate();
  const titleId = useId();
  const [category, setCategory] = useState<Category | null>(null);
  const [query, setQuery] = useState("");
  const [name, setName] = useState("");
  const [maker, setMaker] = useState("");
  const [priceType, setPriceType] = useState<PriceType>("paid");
  const [daw, setDaw] = useState<Daw>("all");
  const [error, setError] = useState("");

  const rankedIds = useMemo(() => {
    const ids = new Set<string>();
    for (const list of Object.values(user.rankings)) {
      for (const entry of list) ids.add(entry.pluginId);
    }
    return ids;
  }, [user.rankings]);

  const choices = useMemo(() => {
    const text = query.trim().toLowerCase().replace(/[^a-z0-9]/g, "");
    return plugins
      .filter((plugin) => !category || plugin.category === category)
      .filter((plugin) => !rankedIds.has(plugin.id))
      .filter((plugin) => {
        if (!text) return true;
        const name = plugin.name.toLowerCase().replace(/[^a-z0-9]/g, "");
        const maker = plugin.maker.toLowerCase().replace(/[^a-z0-9]/g, "");
        return name.includes(text) || maker.includes(text);
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [plugins, category, rankedIds, query]);

  const typed = query.trim();
  const exact = plugins.find((plugin) => plugin.name.toLowerCase().replace(/[^a-z0-9]/g, "") === typed.toLowerCase().replace(/[^a-z0-9]/g, ""));
  const showCustom = Boolean(typed && !exact);

  useEffect(() => {
    if (!open) return;
    setCategory(null);
    setQuery("");
    setName("");
    setMaker("");
    setPriceType("paid");
    setDaw("all");
    setError("");
  }, [open]);

  useEffect(() => {
    setName(typed);
  }, [typed]);

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  function start(id: string, nextCategory: Category) {
    useParty.getState().setActiveCategory(nextCategory);
    onClose();
    void navigate({ to: "/rank/$pluginId", params: { pluginId: id } });
  }

  function submitCustom() {
    if (!category) return;
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Name a plugin first.");
      return;
    }
    const existing = plugins.find((plugin) => plugin.name.toLowerCase() === trimmed.toLowerCase());
    if (existing) {
      start(existing.id, existing.category);
      return;
    }
    const id = addPlugin({ name: trimmed, maker, category, priceType, daw });
    start(id, category);
  }

  return (
    <div
      className="fixed inset-0 z-40 flex items-end justify-center bg-black/70 p-3 sm:items-center"
      onMouseDown={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="max-h-[90dvh] w-full max-w-lg overflow-y-auto border-2 border-line bg-surface p-5"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="mb-5 flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted">Add to your board</p>
            <h2 id={titleId} className="font-display text-2xl font-bold">
              Pick a plugin
            </h2>
          </div>
          <GhostButton type="button" onClick={onClose} className="h-10 px-3">
            Close
          </GhostButton>
        </div>

        <div className="flex flex-wrap gap-2">
          {CATEGORIES.map((item) => (
            <CategoryButton
              key={item}
              label={CATEGORY_LABEL[item]}
              active={category === item}
              onClick={() => {
                setCategory((current) => (current === item ? null : item));
                setError("");
              }}
            />
          ))}
        </div>
        <div className="mt-4">
          <FieldLabel htmlFor="plugin-search">Search or type a plugin</FieldLabel>
          <TextInput
            id="plugin-search"
            value={query}
            placeholder="Search the list, or type one we don't have"
            onChange={(event) => {
              setQuery(event.target.value);
              setError("");
            }}
          />
        </div>

        <ul className="mt-3 flex max-h-52 flex-col gap-2 overflow-y-auto">
          {choices.length === 0 && !typed ? (
            <li className="text-sm text-muted">Nothing in this list yet.</li>
          ) : null}
          {choices.map((plugin) => (
            <li key={plugin.id}>
              <button
                type="button"
                onClick={() => start(plugin.id, plugin.category)}
                className="flex w-full items-baseline justify-between gap-3 border-2 border-line bg-bg px-3 py-2 text-left hover:border-indigo"
              >
                <span className="min-w-0">
                  <span className="font-semibold">{plugin.name}</span>
                  <span className="ml-2 text-xs uppercase tracking-wide text-muted">{CATEGORY_LABEL[plugin.category]}</span>
                </span>
                <span className="truncate text-sm text-muted">{plugin.maker}</span>
              </button>
            </li>
          ))}
        </ul>

        {showCustom ? (
          <div className="mt-4 border-t-2 border-line pt-3">
            <p className="text-sm font-semibold">Add “{typed}”</p>
            <p className="mt-1 text-sm text-muted">
              {category ? "Not in the list. It goes on your board as a new plugin." : "Pick a category above, then add it."}
            </p>
            <div className="mt-3">
              <FieldLabel htmlFor="plugin-maker">Maker</FieldLabel>
              <TextInput
                id="plugin-maker"
                value={maker}
                placeholder="Maker"
                onChange={(event) => setMaker(event.target.value)}
              />
            </div>
            <div className="mt-3">
              <FieldLabel htmlFor="plugin-daw">DAW</FieldLabel>
              <SelectInput id="plugin-daw" value={daw} onChange={(event) => setDaw(event.target.value as Daw)}>
                {DAWS.map((item) => (
                  <option key={item} value={item}>
                    {DAW_LABEL[item]}
                  </option>
                ))}
              </SelectInput>
            </div>
            <div className="mt-3 grid grid-cols-3 gap-2">
              {PRICES.map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setPriceType(item)}
                  className={
                    priceType === item
                      ? "h-11 border-2 border-lime bg-lime text-sm font-bold text-ink"
                      : "h-11 border-2 border-line text-sm font-medium text-muted"
                  }
                >
                  {PRICE_LABEL[item]}
                </button>
              ))}
            </div>
            {error ? <p className="mt-3 text-sm text-hot">{error}</p> : null}
            <PrimaryButton type="button" className="mt-3 w-full" disabled={!category} onClick={submitCustom}>
              Add and rank
            </PrimaryButton>
          </div>
        ) : null}
      </div>
    </div>
  );
}
