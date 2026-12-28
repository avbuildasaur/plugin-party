import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ThemedAudio } from "@/components/themed-audio";
import { TipButton } from "@/components/tip-button";
import { Avatar, cn, FieldLabel, PrimaryButton, TextInput } from "@/components/ui";
import { publishSongDay, soundPublicUrl } from "@/lib/remote";
import { formatStamp, localDay } from "@/lib/social";
import { SONG_MAX_BYTES, checkSongLink, isAudioFile, prepareSongLink, audiusTrackPage, songFileTitle, type SongDay, type SongLinkResult } from "@/lib/song-day";
import { useParty } from "@/lib/store";
import { rememberReturn } from "@/lib/return-to";
import { useSupabaseAuth } from "@/lib/supabase-auth";

export function SongDayForm() {
  const { user } = useSupabaseAuth();
  const songDays = useParty((state) => state.songDays ?? []);
  const recordStreak = useParty((state) => state.recordStreak);
  const awardJobGas = useParty((state) => state.awardJobGas);
  const person = useParty((state) => state.users.find((item) => item.id === user?.id));
  const [mode, setMode] = useState<"link" | "file">("link");
  const [link, setLink] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [resolved, setResolved] = useState<SongLinkResult | null>(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (mode !== "link") return;
    const trimmed = link.trim();
    if (!trimmed) {
      setResolved(null);
      setChecking(false);
      return;
    }
    if (!audiusTrackPage(trimmed)) {
      setChecking(false);
      setResolved(checkSongLink(trimmed));
      return;
    }
    let live = true;
    setChecking(true);
    setResolved(null);
    const timer = window.setTimeout(() => {
      void prepareSongLink(trimmed).then((result) => {
        if (!live) return;
        setResolved(result);
        setChecking(false);
      });
    }, 250);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [link, mode]);

  if (!user) {
    return (
      <p className="mt-6 text-sm text-muted">
        <Link to="/sign-in" onClick={() => rememberReturn()} className="font-semibold text-lime">
          Sign in
        </Link>{" "}
        to post a song of the day.
      </p>
    );
  }

  const today = localDay(Date.now());
  const posted = songDays.some((item) => item.userId === user.id && localDay(item.createdAt) === today);
  if (posted) {
    return (
      <p className="mt-6 border-2 border-line bg-surface px-4 py-3 text-sm text-muted">
        You already posted a song today. One a day.
      </p>
    );
  }

  const checked = mode === "link" && link.trim() ? resolved : null;
  const linkError = checking ? "" : checked && !checked.ok ? checked.error : "";

  async function send(draft: Omit<SongDay, "id" | "userId" | "createdAt">, picked?: File) {
    if (!user) return;
    setBusy(true);
    const song: SongDay = {
      ...draft,
      id: crypto.randomUUID(),
      userId: user.id,
      createdAt: Date.now(),
    };
    const result = await publishSongDay({
      userId: user.id,
      name: person?.name || user.email?.split("@")[0] || "You",
      email: user.email ?? "",
      song,
      file: picked,
    });
    setBusy(false);
    if ("error" in result) {
      setError(result.error);
      return;
    }
    useParty.setState((state) => ({ songDays: [result.song, ...(state.songDays ?? [])] }));
    recordStreak(user.id);
    awardJobGas(user.id, `sotd:${result.song.id}`);
    setFile(null);
    setLink("");
  }

  async function submit() {
    setError("");
    if (mode === "link") {
      const result = await prepareSongLink(link);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      await send({
        pick: result.embed.pick,
        via: "link",
        title: result.embed.title,
        page: result.embed.page,
        embed: result.embed.embed,
        height: result.embed.height,
      });
      return;
    }
    if (!file || file.size > SONG_MAX_BYTES || !isAudioFile(file)) {
      setError(!file ? "Upload a sound." : file.size > SONG_MAX_BYTES ? "That file is over 42 MB." : "Upload a sound file.");
      return;
    }
    await send({ pick: "song", via: "file", title: songFileTitle(file.name) }, file);
  }

  return (
    <form
      className="mt-6 border-2 border-line bg-surface p-4"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <h2 className="font-display text-2xl font-bold">Song of the day</h2>
      <p className="mt-2 text-sm leading-relaxed text-muted">
        Once a day. It posts to the feed, counts toward your streak, and is worth 5 gas. Paste a song link, or upload a sound up to 42 MB.
      </p>
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={() => {
            setMode("link");
            setError("");
          }}
          className={cn(
            "h-9 border-2 px-3 text-xs font-bold uppercase tracking-[0.12em]",
            mode === "link" ? "border-lime bg-lime text-ink" : "border-line text-muted",
          )}
        >
          Link
        </button>
        <button
          type="button"
          onClick={() => {
            setMode("file");
            setError("");
          }}
          className={cn(
            "h-9 border-2 px-3 text-xs font-bold uppercase tracking-[0.12em]",
            mode === "file" ? "border-lime bg-lime text-ink" : "border-line text-muted",
          )}
        >
          Upload
        </button>
      </div>
      {mode === "link" ? (
        <div className="mt-3">
          <FieldLabel htmlFor="song-link">Song link</FieldLabel>
          <TextInput
            id="song-link"
            value={link}
            onChange={(event) => setLink(event.target.value)}
            placeholder="https://soundcloud.com/artist/track"
          />
          <p className="mt-2 text-xs leading-relaxed text-muted">
            {checking ? "Checking the link…" : "SoundCloud, Bandcamp, or Audius."}
          </p>
          {linkError ? <p className="mt-2 text-sm text-tan">{linkError}</p> : null}
        </div>
      ) : (
      <div className="mt-3">
        <FieldLabel htmlFor="song-file">Upload</FieldLabel>
        <input
          id="song-file"
          type="file"
          accept="audio/*,.mp3,.wav,.flac,.ogg,.m4a,.aac,.aiff"
          className="block w-full text-sm text-muted file:mr-3 file:border-2 file:border-line file:bg-bg file:px-3 file:py-2 file:text-sm file:font-bold file:text-fg"
          onChange={(event) => {
            const picked = event.target.files?.[0];
            event.target.value = "";
            if (!picked) return;
            if (picked.size > SONG_MAX_BYTES) {
              setFile(null);
              setError("That file is over 42 MB.");
              return;
            }
            if (!isAudioFile(picked)) {
              setFile(null);
              setError("Upload a sound file.");
              return;
            }
            setError("");
            setFile(picked);
          }}
        />
        <p className="mt-2 text-xs leading-relaxed text-muted">
          {file ? `${file.name} · streams from the feed.` : "Up to 42 MB. It streams from the feed."}
        </p>
      </div>
      )}
      {error && error !== linkError ? <p className="mt-2 text-sm text-tan">{error}</p> : null}
      <PrimaryButton type="submit" className="mt-3" disabled={busy || checking || (mode === "link" ? !checked?.ok : !file)}>
        {busy ? "Posting…" : "Post"}
      </PrimaryButton>
    </form>
  );
}

export function SongDayPost({ song, name, avatar, seed }: { song: SongDay; name: string; avatar?: string; seed: string }) {
  const which = song.pick === "album" ? "an album" : "a song";
  return (
    <div className="relative border-2 border-line bg-surface px-4 py-3 pb-14">
      <div className="flex items-start gap-3">
        <Link to="/profile/$userId" params={{ userId: song.userId }} className="shrink-0">
          <Avatar name={name} src={avatar} seed={seed} />
        </Link>
        <div className="min-w-0 flex-1">
          <p className="text-sm leading-6">
            <Link to="/profile/$userId" params={{ userId: song.userId }} className="font-semibold hover:text-lime">
              {name}
            </Link>{" "}
            posted {which} of the day.
          </p>
          {song.via === "file" ? <p className="mt-1 text-sm font-semibold text-tan">{song.title}</p> : null}
          {song.via === "link" && song.embed ? (
            <iframe
              src={song.embed}
              title={song.title}
              className="mt-3 w-full border-2 border-line bg-bg"
              style={{ height: song.height ?? 180 }}
              allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
              loading="lazy"
            />
          ) : null}
          {song.via === "file" && song.path ? (
            <div className="mt-3">
              <ThemedAudio src={soundPublicUrl(song.path)} />
            </div>
          ) : null}
          {song.page ? (
            <a href={song.page} target="_blank" rel="noreferrer" className="mt-2 inline-block text-sm font-semibold text-lime">
              Open the link
            </a>
          ) : null}
          <p className="mt-2 text-xs text-muted">{formatStamp(song.createdAt)}</p>
        </div>
      </div>
      <div className="absolute bottom-3 right-3">
        <TipButton userId={song.userId} />
      </div>
    </div>
  );
}