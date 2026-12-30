import { useMemo, useState } from "react";
import { createFileRoute, Link, Navigate } from "@tanstack/react-router";
import { Check } from "lucide-react";
import { Shell } from "@/components/shell";
import { GhostButton, LimitWarning, PluginArt, PrimaryButton, TextInput, cn } from "@/components/ui";
import { markStarted, savePending } from "@/lib/start";
import { savePickedPlugins, upsertProfile } from "@/lib/remote";
import { currentUser, useParty } from "@/lib/store";
import { useSupabaseAuth } from "@/lib/supabase-auth";
import { CATEGORIES } from "@/lib/types";

export const Route = createFileRoute("/start")({
  component: StartPage,
});

function StartPage() {
  const { user: account, loading } = useSupabaseAuth();
  const user = useParty(currentUser);
  const plugins = useParty((state) => state.plugins);
  const notes = useParty((state) => state.pluginNotes ?? []);
  const placeOnBoard = useParty((state) => state.placeOnBoard);
  const addPluginNote = useParty((state) => state.addPluginNote);
  const toggleFollowPlugin = useParty((state) => state.toggleFollowPlugin);
  const [step, setStep] = useState<"pick" | "note" | "done">("pick");
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [placed, setPlaced] = useState<string[]>([]);
  const [pending, setPending] = useState<string[]>([]);
  const [notePlugin, setNotePlugin] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const ranked = CATEGORIES.some((category) => (user.rankings[category]?.length ?? 0) > 0);
  const wrote = notes.some((item) => item.userId === user.id);
  const already = Boolean(account) && (ranked || wrote);

  const matches = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const list = needle
      ? plugins.filter(
          (plugin) =>
            plugin.name.toLowerCase().includes(needle) || plugin.maker.toLowerCase().includes(needle),
        )
      : plugins;
    const selected = picked
      .map((id) => plugins.find((plugin) => plugin.id === id))
      .filter((plugin): plugin is NonNullable<typeof plugin> => Boolean(plugin));
    const rest = list.filter((plugin) => !picked.includes(plugin.id)).slice(0, 8);
    return [...selected, ...rest];
  }, [plugins, query, picked]);

  if (loading) {
    return (
      <div className="grid min-h-dvh place-items-center bg-bg text-sm text-muted">Loading…</div>
    );
  }
  if (!account) return <Navigate to="/sign-in" replace />;
  if (already && step === "pick") return <Navigate to="/plugins" replace />;

  function toggle(id: string) {
    setPicked((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  }

  async function continueToNote() {
    if (!account || saving) return;
    setSaving(true);
    setError("");
    const me = useParty.getState().users.find((item) => item.id === account.id);
    const name = me?.name || "You";
    useParty.getState().adoptAccount({ id: account.id, name, email: account.email ?? "" });
    const profileError = await upsertProfile({ id: account.id, name, email: account.email ?? "" });
    if (profileError) {
      setSaving(false);
      setError(profileError);
      return;
    }
    const result = placeOnBoard(picked);
    const message = await result.saved;
    if (message) {
      setSaving(false);
      setError(message);
      return;
    }
    const followError = await savePickedPlugins(account.id, picked);
    if (followError) {
      setSaving(false);
      setError(followError);
      return;
    }
    const followed = useParty.getState().users.find((item) => item.id === account.id)?.followedPlugins ?? [];
    for (const id of picked) {
      if (!followed.includes(id)) toggleFollowPlugin(id);
    }
    setPlaced(result.placed);
    setPending(result.pending);
    savePending(account.id, result.pending);
    setNotePlugin(picked[0] ?? "");
    setSaving(false);
    setStep("note");
  }

  async function finish(post: boolean) {
    if (!account || saving) return;
    setSaving(true);
    setError("");
    if (post && notePlugin && note.trim()) {
      const me = useParty.getState().users.find((item) => item.id === account.id);
      useParty.getState().adoptAccount({ id: account.id, name: me?.name || "You", email: account.email ?? "" });
      const message = await addPluginNote(notePlugin, note);
      if (message) {
        setSaving(false);
        setError(message);
        return;
      }
    }
    markStarted(account.id);
    setSaving(false);
    setStep("done");
  }

  const chosen = picked
    .map((id) => plugins.find((plugin) => plugin.id === id))
    .filter((plugin): plugin is NonNullable<typeof plugin> => Boolean(plugin));

  return (
    <Shell>
      <div className="mx-auto max-w-2xl">
        {step === "pick" ? (
          <>
            <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted">Start</p>
            <h1 className="font-display text-4xl font-bold tracking-tight">Pick plugins you already use</h1>
            <p className="mt-2 text-sm text-muted">
              One is enough, and more than three is fine. The first one in a category lands at #1. Another in that same category waits until you rank it.
            </p>
            <TextInput
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search the catalog"
              aria-label="Search the catalog"
              className="mt-6"
            />
            <ul className="mt-4 flex flex-col gap-2">
              {matches.map((plugin) => {
                const on = picked.includes(plugin.id);
                return (
                  <li key={plugin.id}>
                    <button
                      type="button"
                      onClick={() => toggle(plugin.id)}
                      className={cn(
                        "flex w-full items-center gap-3 border-2 bg-surface px-3 py-2 text-left",
                        on ? "border-lime" : "border-line hover:border-indigo",
                      )}
                    >
                      <PluginArt plugin={plugin} className="h-12 w-12" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold">{plugin.name}</span>
                        <span className="block truncate text-sm text-muted">{plugin.maker}</span>
                      </span>
                      {on ? <Check className="h-5 w-5 shrink-0 text-lime" aria-hidden /> : null}
                    </button>
                  </li>
                );
              })}
            </ul>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <PrimaryButton type="button" disabled={picked.length < 1 || saving} onClick={() => void continueToNote()}>
                {saving ? "Saving…" : "Continue"}
              </PrimaryButton>
              <GhostButton
                type="button"
                onClick={() => {
                  markStarted(account.id);
                  setStep("done");
                }}
              >
                Skip for now
              </GhostButton>
              <p className="text-sm text-muted">{picked.length === 1 ? "1 selected" : `${picked.length} selected`}</p>
            </div>
            {error ? <p className="mt-3 text-sm text-tan">{error}</p> : null}
          </>
        ) : null}

        {step === "note" ? (
          <>
            <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted">Start</p>
            <h1 className="font-display text-4xl font-bold tracking-tight">Leave a note on one of them</h1>
            <p className="mt-2 text-sm text-muted">One or two lines. What you actually use it for.</p>
            <div className="mt-6 flex flex-col gap-2">
              {chosen.map((plugin) => (
                <button
                  key={plugin.id}
                  type="button"
                  onClick={() => setNotePlugin(plugin.id)}
                  className={cn(
                    "flex items-center gap-3 border-2 bg-surface px-3 py-2 text-left",
                    notePlugin === plugin.id ? "border-lime" : "border-line hover:border-indigo",
                  )}
                >
                  <PluginArt plugin={plugin} className="h-12 w-12" />
                  <span className="min-w-0 flex-1 truncate font-semibold">{plugin.name}</span>
                </button>
              ))}
            </div>
            <label className="mt-5 block text-xs font-medium uppercase tracking-[0.16em] text-muted" htmlFor="start-note">
              Note
            </label>
            <textarea
              id="start-note"
              value={note}
              onChange={(event) => setNote(event.target.value.slice(0, 1000))}
              maxLength={1000}
              rows={3}
              placeholder="I leave this on the vocal bus because…"
              className="mt-2 w-full border-2 border-line bg-bg px-3 py-2 text-sm text-fg placeholder:text-muted"
            />
            <LimitWarning reached={note.length >= 1000} message="Notes stop at 1,000 characters." />
            <p className="mt-1 text-xs text-muted">Short is fine.</p>
            <div className="mt-5 flex flex-wrap gap-3">
              <PrimaryButton type="button" disabled={!note.trim() || !notePlugin || saving} onClick={() => void finish(true)}>
                {saving ? "Saving…" : "Post note"}
              </PrimaryButton>
              <GhostButton type="button" disabled={saving} onClick={() => void finish(false)}>
                Skip
              </GhostButton>
            </div>
            {error ? <p className="mt-3 text-sm text-tan">{error}</p> : null}
          </>
        ) : null}

        {step === "done" ? (
          <>
            <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted">Start</p>
            <h1 className="font-display text-4xl font-bold tracking-tight">You're in.</h1>
            <p className="mt-2 text-sm text-muted">
              {placed.length
                ? `${placed
                    .map((id) => plugins.find((plugin) => plugin.id === id)?.name)
                    .filter(Boolean)
                    .join(", ")} ${placed.length === 1 ? "is" : "are"} #1 in ${placed.length === 1 ? "its" : "their"} category.`
                : "You can add plugins from Browse whenever you want."}
            </p>
            {pending.length ? (
              <div className="mt-5 border-2 border-line bg-surface px-4 py-4">
                <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted">Still to rank</p>
                <p className="mt-1 text-sm text-muted">These share a category with one you already placed. Rank them when you want.</p>
                <ul className="mt-3 flex flex-col gap-2">
                  {pending.map((id) => {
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
            {note.trim() && notePlugin ? (
              <div className="mt-5 border-2 border-line bg-surface px-4 py-3 text-sm">{note.trim()}</div>
            ) : null}
            <p className="mt-5 text-sm leading-relaxed text-muted">
              Gas up other people's notes and guides with the small flame whenever they help. The larger teal flame is a
              super fire. You only get one a day, for the best thing you saw. They get 10 gas points. You get 2.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link to="/plugins">
                <PrimaryButton type="button">See your plugins</PrimaryButton>
              </Link>
              <Link
                to="/browse"
                className="inline-flex h-11 items-center border-2 border-line bg-surface px-4 text-sm font-bold text-fg"
              >
                Browse the catalog
              </Link>
            </div>
          </>
        ) : null}
      </div>
    </Shell>
  );
}
