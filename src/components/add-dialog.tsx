import { useEffect, useId, useMemo, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { currentUser, useParty } from "@/lib/store";
import type { Category, Daw, PriceType } from "@/lib/types";
import { CATEGORIES, CATEGORY_LABEL, DAW_LABEL, PRICE_LABEL, pluginLines } from "@/lib/types";
import { FieldLabel, GhostButton, PluginArt, PrimaryButton, SelectInput, TextInput } from "./ui";

const PRICES: PriceType[] = ["free", "paid", "free_tier"];
const DAWS: Daw[] = ["all", "logic", "ableton", "protools", "vst", "au"];

export function AddDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const plugins = useParty((state) => state.plugins);
  const activeCategory = useParty((state) => state.activeCategory);
  const addPlugin = useParty((state) => state.addPlugin);
  const user = useParty(currentUser);
  const navigate = useNavigate();
  const titleId = useId();
  const [category, setCategory] = useState<Category>(activeCategory);
  const [otherTypes, setOtherTypes] = useState(false);
  const [pluginId, setPluginId] = useState("");
  const [custom, setCustom] = useState(false);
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

  const choices = useMemo(
    () =>
      plugins
        .filter((plugin) => plugin.category === category && !rankedIds.has(plugin.id))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [plugins, category, rankedIds],
  );

  const selected = choices.find((plugin) => plugin.id === pluginId) ?? null;

  useEffect(() => {
    if (!open) return;
    setCategory(activeCategory);
    setOtherTypes(false);
    setPluginId("");
    setCustom(false);
    setName("");
    setMaker("");
    setPriceType("paid");
    setDaw("all");
    setError("");
  }, [open, activeCategory]);

  useEffect(() => {
    if (selected) return;
    setPluginId(choices[0]?.id ?? "");
  }, [choices, selected]);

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

  function submitCatalog() {
    if (!selected) {
      setError("Nothing left to add in this category.");
      return;
    }
    start(selected.id, selected.category);
  }

  function submitCustom() {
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

  const rankedOthers = user.rankings[selected?.category ?? category].filter(
    (entry) => entry.pluginId !== selected?.id,
  ).length;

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

        <div className="grid gap-4">
          <div>
            <FieldLabel htmlFor="add-plugin">{CATEGORY_LABEL[category]} plugins</FieldLabel>
            <SelectInput
              id="add-plugin"
              value={selected?.id ?? ""}
              disabled={choices.length === 0}
              onChange={(event) => {
                setPluginId(event.target.value);
                setError("");
              }}
            >
              {choices.length === 0 ? (
                <option value="">None left in {CATEGORY_LABEL[category]}</option>
              ) : (
                choices.map((plugin) => (
                  <option key={plugin.id} value={plugin.id}>
                    {plugin.name}
                  </option>
                ))
              )}
            </SelectInput>
            <p className="mt-2 text-sm text-muted">
              {category === activeCategory
                ? `Only ${CATEGORY_LABEL[category]} plugins, matching the board you have open.`
                : `Now showing ${CATEGORY_LABEL[category]}.`}
            </p>
            <button
              type="button"
              className="mt-1 text-sm font-semibold text-violet"
              onClick={() => setOtherTypes((value) => !value)}
            >
              {otherTypes ? "Keep this category" : "Add a different type"}
            </button>
          </div>
          {otherTypes && (
            <div>
              <FieldLabel htmlFor="add-category">Category</FieldLabel>
              <SelectInput
                id="add-category"
                value={category}
                onChange={(event) => {
                  setCategory(event.target.value as Category);
                  setPluginId("");
                  setError("");
                }}
              >
                {CATEGORIES.map((item) => (
                  <option key={item} value={item}>
                    {CATEGORY_LABEL[item]}
                  </option>
                ))}
              </SelectInput>
            </div>
          )}
        </div>

        {selected ? (
          <div className="mt-4 border-2 border-line bg-bg p-3">
            <div className="flex gap-3">
              <PluginArt plugin={selected} className="h-20 w-32" />
              <div className="min-w-0">
                <p className="font-semibold">{selected.name}</p>
                <p className="text-sm text-muted">{selected.maker}</p>
              </div>
            </div>
            <p className="mt-3 text-sm leading-snug text-muted">
              {pluginLines(selected).map((line) => (
                <span key={line} className="block">
                  {line}
                </span>
              ))}
            </p>
          </div>
        ) : (
          <p className="mt-4 text-sm text-muted">
            You've already ranked every {CATEGORY_LABEL[category].toLowerCase()} in the list. Switch category, or type one that isn't here.
          </p>
        )}

        {error && <p className="mt-3 text-sm text-hot">{error}</p>}

        <PrimaryButton type="button" className="mt-5 w-full" disabled={!selected} onClick={submitCatalog}>
          {rankedOthers > 0 ? "Start comparing" : "Rank as #1"}
        </PrimaryButton>

        <button
          type="button"
          className="mt-3 text-sm font-semibold text-violet"
          onClick={() => setCustom((value) => !value)}
        >
          {custom ? "Hide custom plugin" : "Not in the list? Type one"}
        </button>

        {custom && (
          <div className="mt-3 border-t-2 border-line pt-3">
            <FieldLabel htmlFor="plugin-name">Name</FieldLabel>
            <TextInput
              id="plugin-name"
              value={name}
              placeholder="A plugin we don't have yet"
              onChange={(event) => setName(event.target.value)}
            />
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <FieldLabel htmlFor="plugin-maker">Maker</FieldLabel>
                <TextInput
                  id="plugin-maker"
                  value={maker}
                  placeholder="Maker"
                  onChange={(event) => setMaker(event.target.value)}
                />
              </div>
              <div>
                <FieldLabel htmlFor="plugin-daw">DAW</FieldLabel>
                <SelectInput id="plugin-daw" value={daw} onChange={(event) => setDaw(event.target.value as Daw)}>
                  {DAWS.map((item) => (
                    <option key={item} value={item}>
                      {DAW_LABEL[item]}
                    </option>
                  ))}
                </SelectInput>
              </div>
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
            <GhostButton type="button" className="mt-3 w-full" onClick={submitCustom}>
              Add and rank
            </GhostButton>
          </div>
        )}
      </div>
    </div>
  );
}
