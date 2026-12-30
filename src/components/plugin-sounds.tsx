import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { supabase } from "@/lib/supabase";
import { useSupabaseAuth } from "@/lib/supabase-auth";
import { ThemedAudio } from "@/components/themed-audio";
import { cn, FieldLabel, LimitWarning, PrimaryButton, TextInput } from "@/components/ui";
import { UpvoteButton } from "@/components/upvote";
import { TipButton } from "@/components/tip-button";
import { useParty } from "@/lib/store";
import { isMockAccount } from "@/lib/mock-accounts";
import type { Category } from "@/lib/types";
import { clipDuration, listUtilityClips, saveUtilityClip, utilityClipUrl, type UtilityClip } from "@/lib/utility-clips";
import { clipPublicUrl, isAccountId, uploadClipFile } from "@/lib/remote";
import { GUIDE_BODY_CAP, GUIDE_TITLE_CAP, NOTE_CAP } from "@/lib/profile-meta";
import { encodePostTarget, notifyFollowers } from "@/lib/notifications";
import { rememberReturn } from "@/lib/return-to";

type Sound = {
  id: string;
  user_id: string;
  title: string | null;
  storage_path: string;
  created_at: string;
};

const BUCKET = "sounds";
const MAX_CLIP_SECONDS = 30;

export function PluginSounds({
  pluginId,
  pluginName,
  category,
  highlight = "",
}: {
  pluginId: string;
  pluginName: string;
  category: Category;
  highlight?: string;
}) {
  if (category === "utility") {
    return <UtilityUse pluginId={pluginId} pluginName={pluginName} visualOnly highlight={highlight} />;
  }
  return (
    <>
      <AudioSounds pluginId={pluginId} pluginName={pluginName} highlight={highlight} />
      <UtilityUse pluginId={pluginId} pluginName={pluginName} highlight={highlight} />
    </>
  );
}

function displayName(users: { id: string; name: string }[], id: string) {
  const known = users.find((person) => person.id === id);
  if (known) return known.name;
  return "Someone";
}

function scrollToPost(id: string) {
  if (!id.startsWith("post-")) return;
  document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "center" });
}

function postBox(active: boolean) {
  return cn("scroll-mt-24 border-2", active ? "border-tan bg-tan/20" : "border-line bg-bg");
}

function UtilityUse({
  pluginId,
  pluginName,
  visualOnly = false,
  highlight = "",
}: {
  pluginId: string;
  pluginName: string;
  visualOnly?: boolean;
  highlight?: string;
}) {
  const { user } = useSupabaseAuth();
  const catalogUsers = useParty((state) => state.users);
  const allNotes = useParty((state) => state.pluginNotes);
  const allGuides = useParty((state) => state.pluginGuides);
  const allClips = useParty((state) => state.pluginClips);
  const notes = (allNotes ?? []).filter((item) => item.pluginId === pluginId);
  const guides = (allGuides ?? []).filter((item) => item.pluginId === pluginId);
  const addPluginNote = useParty((state) => state.addPluginNote);
  const addPluginGuide = useParty((state) => state.addPluginGuide);
  const addPluginClip = useParty((state) => state.addPluginClip);
  const [note, setNote] = useState("");
  const [guideTitle, setGuideTitle] = useState("");
  const [guideBody, setGuideBody] = useState("");
  const [clips, setClips] = useState<(UtilityClip & { url: string })[]>([]);
  const [savingClip, setSavingClip] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const clipInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    const urls: string[] = [];
    listUtilityClips(pluginId)
      .then(async (rows) => {
        const ready = await Promise.all(
          rows.map(async (clip) => {
            const url = await utilityClipUrl(clip.id);
            if (url) urls.push(url);
            return url ? { ...clip, url } : null;
          }),
        );
        if (!cancelled) setClips(ready.filter((clip): clip is UtilityClip & { url: string } => Boolean(clip)));
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Couldn't load clips.");
      });
    return () => {
      cancelled = true;
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [pluginId, tick]);

  useEffect(() => {
    scrollToPost(highlight);
  }, [highlight, notes.length, guides.length, clips.length]);

  const postNote = async () => {
    if (!user) return;
    setError(null);
    const known = catalogUsers.find((person) => person.id === user.id);
    useParty.getState().adoptAccount({
      id: user.id,
      name: known?.name && known.name !== "New producer" ? known.name : "You",
      email: user.email ?? "",
    });
    const message = await addPluginNote(pluginId, note);
    if (message) {
      setError(message);
      return;
    }
    setNote("");
  };

  const postGuide = async () => {
    if (!user) return;
    setError(null);
    const known = catalogUsers.find((person) => person.id === user.id);
    useParty.getState().adoptAccount({
      id: user.id,
      name: known?.name && known.name !== "New producer" ? known.name : "You",
      email: user.email ?? "",
    });
    const message = await addPluginGuide(pluginId, guideTitle, guideBody);
    if (message) {
      setError(message);
      return;
    }
    setGuideTitle("");
    setGuideBody("");
  };

  const saveClip = async (picked: File) => {
    if (!user) return;
    setSavingClip(true);
    setError(null);
    try {
      if (picked.size > 12 * 1024 * 1024) {
        setError("That clip is too big. Keep it short.");
        return;
      }
      const duration = await clipDuration(picked);
      if (!Number.isFinite(duration) || duration > MAX_CLIP_SECONDS) {
        setError(`Keep clips under ${MAX_CLIP_SECONDS} seconds.`);
        return;
      }
      const clip = {
        id: crypto.randomUUID(),
        pluginId,
        userId: user.id.startsWith("dev-") ? user.id.slice(4) : user.id,
        title: picked.name,
        createdAt: Date.now(),
      };
      if (isAccountId(clip.userId)) {
        const storagePath = await uploadClipFile(clip.userId, clip.id, picked);
        const saved = await addPluginClip({ ...clip, storagePath });
        if (saved) setError(saved);
      } else {
        await saveUtilityClip(clip, picked);
        addPluginClip(clip);
        setTick((value) => value + 1);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save that clip.");
    } finally {
      setSavingClip(false);
    }
  };

  const byline = (userId: string) => (
    <Link
      to="/profile/$userId"
      params={{ userId }}
      className="font-semibold text-tan underline decoration-2 underline-offset-2 hover:text-lime"
    >
      {displayName(catalogUsers, userId)}
    </Link>
  );

  return (
    <div className="mt-6 flex flex-col gap-6">
      <section className="border-2 border-line bg-surface p-5">
        <h2 className="font-display text-2xl font-bold">Notes</h2>
        <p className="mt-2 text-sm text-muted">
          A short take on {pluginName}: what you like, what you don't, and how it feels in a session. The orange flame
          is gas up. The teal flame is a super fire, once a day, for the best thing you saw. They get 10 gas.
          You get 2.
        </p>
        {user ? (
          <form
            className="mt-4 flex flex-col gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              postNote();
            }}
          >
            <textarea
              id="plugin-note"
              value={note}
              onChange={(event) => setNote(event.target.value.slice(0, NOTE_CAP))}
              maxLength={NOTE_CAP}
              className="min-h-28 w-full border-2 border-line bg-bg px-3 py-2 text-sm leading-relaxed text-fg"
            />
            <LimitWarning reached={note.length >= NOTE_CAP} message="Notes stop at 2,000 characters." />
            <PrimaryButton type="submit" disabled={!note.trim()} className="self-start">
              Post note
            </PrimaryButton>
          </form>
        ) : (
          <p className="mt-4 text-sm text-muted">
            <Link to="/sign-in" onClick={() => rememberReturn()} className="font-semibold text-lime underline decoration-2 underline-offset-4">
              Sign in
            </Link>{" "}
            to post a note.
          </p>
        )}
        <div className="mt-5 flex flex-col gap-3">
          {notes.length === 0 ? <p className="text-sm text-muted">No notes yet.</p> : null}
          {notes.map((item) => (
            <article id={`post-note-${item.id}`} key={item.id} className={cn(postBox(highlight === `post-note-${item.id}`), "relative px-4 py-3 pb-14")}>
              <div className="flex items-start justify-between gap-3">
                <p className="text-sm leading-relaxed text-fg">{item.body}</p>
                <div className="shrink-0">
                  <UpvoteButton postId={item.id} kind="note" authorId={item.userId} pluginId={pluginId} />
                </div>
              </div>
              <p className="mt-2 text-xs text-muted">{byline(item.userId)}</p>
              <div className="absolute bottom-3 right-3">
                <TipButton userId={item.userId} />
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="border-2 border-line bg-surface p-5">
        <h2 className="font-display text-2xl font-bold">Guides</h2>
        <p className="mt-2 text-sm text-muted">
          A longer writeup. Walk through how you set {pluginName} up, what to watch for, and when you reach for it.
        </p>
        {user ? (
          <form
            className="mt-4 flex flex-col gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              postGuide();
            }}
          >
            <FieldLabel htmlFor="guide-title">Title</FieldLabel>
            <TextInput
              id="guide-title"
              value={guideTitle}
              maxLength={GUIDE_TITLE_CAP}
              onChange={(event) => setGuideTitle(event.target.value.slice(0, GUIDE_TITLE_CAP))}
            />
            <LimitWarning reached={guideTitle.length >= GUIDE_TITLE_CAP} message="Titles stop at 120 characters." />
            <FieldLabel htmlFor="guide-body">Guide</FieldLabel>
            <textarea
              id="guide-body"
              value={guideBody}
              maxLength={GUIDE_BODY_CAP}
              onChange={(event) => setGuideBody(event.target.value.slice(0, GUIDE_BODY_CAP))}
              className="min-h-72 w-full border-2 border-line bg-bg px-3 py-3 text-base leading-relaxed text-fg"
            />
            <LimitWarning reached={guideBody.length >= GUIDE_BODY_CAP} message="Guides stop at 2,000 characters." />
            <PrimaryButton type="submit" disabled={!guideTitle.trim() || !guideBody.trim()} className="self-start">
              Publish guide
            </PrimaryButton>
          </form>
        ) : (
          <p className="mt-4 text-sm text-muted">
            <Link to="/sign-in" onClick={() => rememberReturn()} className="font-semibold text-lime underline decoration-2 underline-offset-4">
              Sign in
            </Link>{" "}
            to publish a guide.
          </p>
        )}
        <div className="mt-5 flex flex-col gap-3">
          {guides.length === 0 ? <p className="text-sm text-muted">No guides yet.</p> : null}
          {guides.map((item) => (
            <article id={`post-guide-${item.id}`} key={item.id} className={cn(postBox(highlight === `post-guide-${item.id}`), "relative px-4 py-4 pb-14")}>
              <div className="flex items-start justify-between gap-3">
                <h3 className="font-display text-2xl font-bold tracking-tight">{item.title}</h3>
                <div className="shrink-0">
                  <UpvoteButton postId={item.id} kind="guide" authorId={item.userId} pluginId={pluginId} />
                </div>
              </div>
              <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-fg">{item.body}</p>
              <p className="mt-3 text-xs text-muted">{byline(item.userId)}</p>
              <div className="absolute bottom-3 right-3">
                <TipButton userId={item.userId} />
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="border-2 border-line bg-surface p-5">
        <h2 className="font-display text-2xl font-bold">Clips</h2>
        <p className="mt-2 text-sm text-muted">
          {visualOnly
            ? `A short clip of ${pluginName} on screen. No audio bounces — this plugin doesn't change the sound.`
            : `A short clip of ${pluginName} in use. Audio bounces still belong in Sounds.`}
        </p>
        {user ? (
          <div className="mt-4">
            <input
              ref={clipInput}
              type="file"
              accept="video/mp4,video/webm,video/quicktime"
              className="sr-only"
              onChange={(event) => {
                const picked = event.target.files?.[0];
                event.target.value = "";
                if (picked) void saveClip(picked);
              }}
            />
            <PrimaryButton type="button" disabled={savingClip} onClick={() => clipInput.current?.click()} className="self-start">
              {savingClip ? "Uploading…" : "Upload clip"}
            </PrimaryButton>
            <p className="mt-2 text-xs text-muted">Up to {MAX_CLIP_SECONDS} seconds.</p>
          </div>
        ) : (
          <p className="mt-4 text-sm text-muted">
            <Link to="/sign-in" onClick={() => rememberReturn()} className="font-semibold text-lime underline decoration-2 underline-offset-4">
              Sign in
            </Link>{" "}
            to add a clip.
          </p>
        )}
        {error ? <p className="mt-3 text-sm font-medium text-tan">{error}</p> : null}
        <div className="mt-5 flex flex-col gap-3">
          {(() => {
            const remote = (allClips ?? [])
              .filter((clip) => clip.pluginId === pluginId && clip.storagePath)
              .map((clip) => ({ ...clip, url: clipPublicUrl(clip.storagePath ?? "") }));
            const visible = [...remote, ...clips.filter((clip) => !remote.some((item) => item.id === clip.id))];
            if (visible.length === 0) return <p className="text-sm text-muted">No clips yet.</p>;
            return visible.map((clip) => (
            <article id={`post-clip-${clip.id}`} key={clip.id} className={cn(postBox(highlight === `post-clip-${clip.id}`), "relative p-3 pb-14")}>
              <div className="flex items-start justify-between gap-3">
                <p className="font-semibold">{clip.title}</p>
                <div className="shrink-0">
                  <UpvoteButton postId={clip.id} kind="clip" authorId={clip.userId} pluginId={pluginId} />
                </div>
              </div>
              <p className="mb-2 text-xs text-muted">{byline(clip.userId)}</p>
              <video src={clip.url} controls className="aspect-video w-full bg-black" preload="metadata" />
              <div className="absolute bottom-3 right-3">
                <TipButton userId={clip.userId} />
              </div>
            </article>
            ));
          })()}
        </div>
      </section>
    </div>
  );
}

function AudioSounds({ pluginId, pluginName, highlight = "" }: { pluginId: string; pluginName: string; highlight?: string }) {
  const { user } = useSupabaseAuth();
  const catalogUsers = useParty((state) => state.users);
  const [sounds, setSounds] = useState<Sound[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const soundInput = useRef<HTMLInputElement>(null);

  const load = async () => {
    setLoading(true);
    const { data, error: err } = await supabase
      .from("sound_plugins")
      .select("sounds(id, user_id, title, storage_path, created_at)")
      .eq("plugin_id", pluginId);

    if (err) {
      setError(err.message);
      setSounds([]);
    } else {
      const rows = (data ?? [])
        .map((row: { sounds: Sound | Sound[] | null }) => row.sounds)
        .flat()
        .filter(Boolean)
        .filter((sound) => !isMockAccount((sound as Sound).user_id)) as Sound[];
      setSounds(rows);
    }
    setLoading(false);
  };

  useEffect(() => {
    void load();
  }, [pluginId]);

  useEffect(() => {
    if (!loading) scrollToPost(highlight);
  }, [highlight, loading, sounds.length]);

  const handleUpload = async (picked: File) => {
    if (!user) return;
    setUploading(true);
    setError(null);

    const ext = picked.name.split(".").pop() || "wav";
    const path = `${user.id}/${crypto.randomUUID()}.${ext}`;

    const { error: upErr } = await supabase.storage.from(BUCKET).upload(path, picked, {
      contentType: picked.type || "audio/wav",
      upsert: false,
    });
    if (upErr) {
      setError(upErr.message);
      setUploading(false);
      return;
    }

    const { data: sound, error: insErr } = await supabase
      .from("sounds")
      .insert({
        user_id: user.id,
        title: picked.name,
        storage_path: path,
      })
      .select()
      .single();

    if (insErr || !sound) {
      setError(insErr?.message ?? "Failed to save metadata");
      setUploading(false);
      return;
    }

    const linked = await supabase.from("sound_plugins").insert({
      sound_id: sound.id,
      plugin_id: pluginId,
    });
    if (!linked.error) void notifyFollowers(pluginId, encodePostTarget("sound", pluginId, sound.id));

    setUploading(false);
    useParty.getState().recordStreak();
    useParty.getState().gasOwnPost(sound.id, "sound");
    void load();
  };

  const publicUrl = (path: string) => {
    const { data } = supabase.storage.from(BUCKET).getPublicUrl(path);
    return data.publicUrl;
  };

  return (
    <section className="mt-6 border-2 border-line bg-surface p-5">
      <h2 className="font-display text-2xl font-bold">Sounds using {pluginName}</h2>

      {user && (
        <div className="mt-4">
          <input
            ref={soundInput}
            type="file"
            accept="audio/*,.wav,.mp3,.ogg,.flac"
            className="sr-only"
            onChange={(event) => {
              const picked = event.target.files?.[0];
              event.target.value = "";
              if (picked) void handleUpload(picked);
            }}
          />
          <PrimaryButton type="button" disabled={uploading} onClick={() => soundInput.current?.click()}>
            {uploading ? "Uploading…" : "Upload sound"}
          </PrimaryButton>
          {error ? <p className="mt-3 text-sm font-medium text-tan">{error}</p> : null}
        </div>
      )}

      <div className="mt-5 flex flex-col gap-3">
        {loading && <p className="text-sm text-muted">Loading sounds…</p>}
        {!loading && sounds.length === 0 && <p className="text-sm text-muted">No sounds yet for this plugin.</p>}
        {sounds.map((sound) => (
          <div id={`post-sound-${sound.id}`} key={sound.id} className={cn(postBox(highlight === `post-sound-${sound.id}`), "relative p-3 pb-14")}>
            <div className="flex items-start justify-between gap-3">
              <p className="font-medium">{sound.title || "Untitled"}</p>
              <div className="shrink-0">
                <UpvoteButton postId={sound.id} kind="sound" authorId={sound.user_id} pluginId={pluginId} />
              </div>
            </div>
            <p className="mb-2 text-xs text-muted">
              by{" "}
              <Link
                to="/profile/$userId"
                params={{ userId: sound.user_id }}
                className="font-semibold text-tan underline decoration-2 underline-offset-2 hover:text-lime"
              >
                {displayName(catalogUsers, sound.user_id)}
              </Link>
            </p>
            <ThemedAudio src={publicUrl(sound.storage_path)} />
            <div className="absolute bottom-3 right-3">
              <TipButton userId={sound.user_id} />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
