export const SONG_PLUGIN_ID = "song-of-the-day";
export const SONG_MAX_BYTES = 42 * 1024 * 1024;
export const SONG_LINK_UNSUPPORTED = "This type of link is not supported.";
export const SONG_LINK_NOT_A_SONG = "Paste a song link.";

const AUDIO_EXT = new Set(["mp3", "wav", "aiff", "aif", "flac", "ogg", "oga", "m4a", "aac", "opus", "webm"]);

export type SongPick = "song" | "album";

export interface SongEmbed {
  pick: SongPick;
  page: string;
  embed: string;
  height: number;
  title: string;
}

export type SongLinkResult = { ok: true; embed: SongEmbed } | { ok: false; error: string };

export interface SongDay {
  id: string;
  userId: string;
  createdAt: number;
  pick: SongPick;
  via: "link" | "file";
  title: string;
  page?: string;
  embed?: string;
  height?: number;
  path?: string;
}

export function isAudioFile(file: { name: string; type: string }): boolean {
  if (file.type.startsWith("audio/")) return true;
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  return AUDIO_EXT.has(ext);
}

export function songFileTitle(name: string): string {
  const base = name.replace(/\.[^.]+$/, "").replace(/[_]+/g, " ").trim();
  return (base || "Sound").slice(0, 80);
}

export function encodeSong(song: SongDay): string {
  return JSON.stringify({
    sotd: 1,
    pick: song.pick,
    via: song.via,
    title: song.title,
    page: song.page,
    embed: song.embed,
    height: song.height,
    path: song.path,
  });
}

export function decodeSong(note: { id: string; userId: string; pluginId: string; body: string; createdAt: number }): SongDay | null {
  if (note.pluginId !== SONG_PLUGIN_ID) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(note.body);
  } catch {
    return null;
  }
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  if (row.sotd !== 1) return null;
  if (row.pick !== "song" && row.pick !== "album") return null;
  if (row.via !== "link" && row.via !== "file") return null;
  const title = typeof row.title === "string" && row.title.trim() ? row.title.trim() : row.pick === "album" ? "Album" : "Song";
  const song: SongDay = {
    id: note.id,
    userId: note.userId,
    createdAt: note.createdAt,
    pick: row.pick,
    via: row.via,
    title,
  };
  if (typeof row.page === "string" && row.page.startsWith("http")) song.page = row.page;
  if (typeof row.embed === "string" && row.embed.startsWith("https://")) song.embed = row.embed;
  if (typeof row.height === "number" && row.height > 40 && row.height < 800) song.height = row.height;
  if (typeof row.path === "string" && row.path && !row.path.includes("..")) song.path = row.path;
  if (song.via === "link" && !song.embed) return null;
  if (song.via === "file" && !song.path) return null;
  return song;
}

export function checkSongLink(raw: string): SongLinkResult {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: false, error: SONG_LINK_NOT_A_SONG };
  if (/^spotify:/i.test(trimmed)) {
    return /^spotify:(track|album):/i.test(trimmed) ? unsupported() : notSong();
  }
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
  } catch {
    return { ok: false, error: SONG_LINK_NOT_A_SONG };
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return { ok: false, error: SONG_LINK_NOT_A_SONG };
  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  const path = url.pathname.split("/").filter(Boolean).map((part) => {
    try {
      return decodeURIComponent(part);
    } catch {
      return part;
    }
  });

  if (host === "open.spotify.com" || host === "spotify.com") {
    const result = spotifyPath(path);
    return result.ok ? unsupported() : result;
  }
  if (host === "music.apple.com" || host === "embed.music.apple.com" || host === "geo.music.apple.com") {
    return knownStream(path, ["album", "song", "music-video"]);
  }
  if (host === "youtube.com" || host === "m.youtube.com" || host === "music.youtube.com" || host === "youtu.be" || host === "youtube-nocookie.com") {
    const result = youtube(url, host, path);
    return result.ok ? unsupported() : result;
  }
  if (host === "soundcloud.com") return soundcloud(path);
  if (host === "on.soundcloud.com") return { ok: false, error: SONG_LINK_UNSUPPORTED };
  if (host === "deezer.com" || host === "widget.deezer.com") {
    const result = deezer(path);
    return result.ok ? unsupported() : result;
  }
  if (host === "deezer.page.link") return { ok: false, error: SONG_LINK_UNSUPPORTED };
  if (host.endsWith(".bandcamp.com") && host !== "bandcamp.com") return bandcamp(url, path);
  if (host === "audius.co") return audiusShape(path);
  if (host === "audiomack.com") return knownStream(path, ["song", "album", "embed"]);
  if (host === "tidal.com" || host === "listen.tidal.com") return knownStream(path, ["track", "album", "video"]);
  if (host === "music.amazon.com" || host.endsWith(".music.amazon.com")) return knownStream(path, ["albums", "tracks", "track", "album"]);
  if (host === "qobuz.com" || host === "open.qobuz.com" || host.endsWith(".qobuz.com")) return knownStream(path, ["album", "track"]);
  if (host === "pandora.com" || host === "boomplay.com" || host === "play.anghami.com" || host === "anghami.com") {
    return path.length >= 2 ? { ok: false, error: SONG_LINK_UNSUPPORTED } : { ok: false, error: SONG_LINK_NOT_A_SONG };
  }
  if (host === "iheart.com" || host.endsWith(".iheart.com")) return knownStream(path, ["songs", "albums", "song", "album"]);
  if (host === "napster.com" || host.endsWith(".napster.com")) return knownStream(path, ["track", "album"]);
  return { ok: false, error: SONG_LINK_NOT_A_SONG };
}

function ok(embed: SongEmbed): SongLinkResult {
  if (embed.pick === "album") return unsupported();
  return { ok: true, embed };
}

function unsupported(): SongLinkResult {
  return { ok: false, error: SONG_LINK_UNSUPPORTED };
}

function notSong(): SongLinkResult {
  return { ok: false, error: SONG_LINK_NOT_A_SONG };
}

function knownStream(path: string[], keys: string[]): SongLinkResult {
  const hit = path.some((part) => keys.includes(part.toLowerCase()));
  return hit ? unsupported() : notSong();
}

function label(slug: string, fallback: string): string {
  const words = slug.replace(/[-_]+/g, " ").trim();
  if (!words || /^[a-z0-9]{8,}$/i.test(slug)) return fallback;
  return words.slice(0, 80);
}

function spotify(pick: SongPick, id: string): SongEmbed {
  return {
    pick,
    page: `https://open.spotify.com/${pick === "album" ? "album" : "track"}/${id}`,
    embed: `https://open.spotify.com/embed/${pick === "album" ? "album" : "track"}/${id}`,
    height: pick === "album" ? 352 : 152,
    title: pick === "album" ? "Spotify album" : "Spotify song",
  };
}

function spotifyPath(path: string[]): SongLinkResult {
  const parts = path[0]?.startsWith("intl-") ? path.slice(1) : path;
  const kind = parts[0];
  const id = parts[1] ?? "";
  if (!/^[A-Za-z0-9]+$/.test(id)) return notSong();
  if (kind === "track") return ok(spotify("song", id));
  if (kind === "album") return ok(spotify("album", id));
  return notSong();
}

function apple(url: URL, path: string[]): SongLinkResult {
  const kindAt = path.findIndex((part) => ["album", "song", "playlist", "artist", "music-video", "station"].includes(part));
  if (kindAt < 0) return notSong();
  const kind = path[kindAt];
  if (kind !== "album" && kind !== "song") return notSong();
  const id = path[path.length - 1] ?? "";
  if (!/^\d+$/.test(id)) return notSong();
  const songId = url.searchParams.get("i");
  const pick: SongPick = kind === "song" || (songId && /^\d+$/.test(songId)) ? "song" : "album";
  const page = new URL(`https://music.apple.com/${path.map(encodeURIComponent).join("/")}`);
  if (pick === "song" && songId && kind === "album") page.searchParams.set("i", songId);
  const embed = new URL(page.href);
  embed.hostname = "embed.music.apple.com";
  const slug = path[kindAt + 1] && path[kindAt + 1] !== id ? path[kindAt + 1] : "";
  return ok({
    pick,
    page: page.href,
    embed: embed.href,
    height: pick === "album" ? 450 : 175,
    title: label(slug, pick === "album" ? "Apple Music album" : "Apple Music song"),
  });
}

function youtube(url: URL, host: string, path: string[]): SongLinkResult {
  let video = "";
  if (host === "youtu.be") video = path[0] ?? "";
  else if (path[0] === "embed" || path[0] === "shorts" || path[0] === "live") video = path[1] ?? "";
  else if (path[0] === "watch") video = url.searchParams.get("v") ?? "";
  if (path[0] === "shorts" || path[0] === "live") return notSong();
  if (/^[A-Za-z0-9_-]{6,}$/.test(video)) {
    return ok({
      pick: "song",
      page: `https://www.youtube.com/watch?v=${video}`,
      embed: `https://www.youtube.com/embed/${video}`,
      height: 180,
      title: "YouTube song",
    });
  }
  const list = url.searchParams.get("list") ?? "";
  if (path[0] === "playlist" || (host === "music.youtube.com" && list)) {
    if (list.startsWith("OLAK")) {
      return ok({
        pick: "album",
        page: `https://music.youtube.com/playlist?list=${encodeURIComponent(list)}`,
        embed: `https://www.youtube.com/embed/videoseries?list=${encodeURIComponent(list)}`,
        height: 280,
        title: "YouTube Music album",
      });
    }
    return notSong();
  }
  if (path[0] === "browse") return unsupported();
  return notSong();
}

function soundcloud(path: string[]): SongLinkResult {
  if (path.length < 2) return notSong();
  const [user, second, third] = path;
  if (!user || user === "discover" || user === "you" || user === "feed" || user === "search") return notSong();
  let pick: SongPick = "song";
  let pagePath = "";
  if (second === "sets" && third) {
    pick = "album";
    pagePath = `${encodeURIComponent(user)}/sets/${encodeURIComponent(third)}`;
  } else if (second && second !== "likes" && second !== "reposts" && second !== "popular-tracks" && second !== "albums" && second !== "tracks" && second !== "sets") {
    pagePath = `${encodeURIComponent(user)}/${encodeURIComponent(second)}`;
  } else {
    return notSong();
  }
  const page = `https://soundcloud.com/${pagePath}`;
  return ok({
    pick,
    page,
    embed: `https://w.soundcloud.com/player/?url=${encodeURIComponent(page)}&color=%23c8f54a&auto_play=false&hide_related=true&show_comments=false&show_user=true&show_reposts=false&show_teaser=false&visual=false`,
    height: pick === "album" ? 300 : 166,
    title: label(pick === "album" ? third : second, pick === "album" ? "SoundCloud album" : "SoundCloud song"),
  });
}

function deezer(path: string[]): SongLinkResult {
  const kindAt = path.findIndex((part) => part === "track" || part === "album" || part === "playlist" || part === "artist");
  if (kindAt < 0) return notSong();
  const kind = path[kindAt];
  if (kind !== "track" && kind !== "album") return notSong();
  const id = path[kindAt + 1] ?? "";
  if (!/^\d+$/.test(id)) return notSong();
  const pick: SongPick = kind === "album" ? "album" : "song";
  return ok({
    pick,
    page: `https://www.deezer.com/${kind}/${id}`,
    embed: `https://widget.deezer.com/widget/dark/${kind}/${id}`,
    height: pick === "album" ? 300 : 152,
    title: pick === "album" ? "Deezer album" : "Deezer song",
  });
}

function audiusShape(path: string[]): SongLinkResult {
  if (path.length === 3 && (path[1] === "album" || path[1] === "playlist")) return unsupported();
  return notSong();
}

const AUDIUS_RESERVED = new Set(["explore", "trending", "feed", "search", "signup", "signin", "sign-in", "embed", "upload", "dashboard"]);

export function audiusTrackPage(raw: string): string | null {
  const trimmed = raw.trim();
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  if (host !== "audius.co") return null;
  const path = url.pathname.split("/").filter(Boolean);
  if (path.length !== 2) return null;
  const [handle, slug] = path;
  if (!handle || !slug || AUDIUS_RESERVED.has(handle.toLowerCase())) return null;
  if (slug === "album" || slug === "playlist") return null;
  return `https://audius.co/${encodeURIComponent(handle)}/${encodeURIComponent(slug)}`;
}

export async function prepareSongLink(raw: string): Promise<SongLinkResult> {
  const page = audiusTrackPage(raw);
  if (!page) return checkSongLink(raw);
  try {
    const endpoint = `https://discoveryprovider.audius.co/v1/resolve?url=${encodeURIComponent(page)}&app_name=pluginparty`;
    const response = await fetch(endpoint);
    if (!response.ok) return { ok: false, error: "Couldn't open that Audius track. Try again, or upload the sound." };
    const body = (await response.json()) as { data?: { id?: string; title?: string; permalink?: string; playlist_name?: string } };
    const data = body.data;
    const parts = (data?.permalink ?? "").split("/").filter(Boolean);
    if (!data?.id || data.playlist_name || parts.length !== 2) return unsupported();
    return ok({
      pick: "song",
      page,
      embed: `https://audius.co/embed/track/${encodeURIComponent(data.id)}?flavor=compact`,
      height: 180,
      title: (data.title || "Audius song").slice(0, 80),
    });
  } catch {
    return { ok: false, error: "Couldn't open that Audius track. Try again, or upload the sound." };
  }
}

function bandcamp(url: URL, path: string[]): SongLinkResult {
  const kind = path[0];
  const slug = path[1] ?? "";
  if ((kind !== "track" && kind !== "album") || !slug) return notSong();
  const page = `https://${url.hostname.toLowerCase()}/${kind}/${encodeURIComponent(slug)}`;
  const pick: SongPick = kind === "album" ? "album" : "song";
  const size = pick === "album" ? "large" : "small";
  return ok({
    pick,
    page,
    embed: `https://bandcamp.com/EmbeddedPlayer/url=${encodeURIComponent(page)}/size=${size}/bgcol=121722/linkcol=c8f54a/minimal=true/transparent=true/`,
    height: pick === "album" ? 241 : 120,
    title: label(slug, pick === "album" ? "Bandcamp album" : "Bandcamp song"),
  });
}

function audiomack(path: string[]): SongLinkResult {
  let artist = "";
  let kind = "";
  let slug = "";
  if ((path[0] === "song" || path[0] === "album" || path[0] === "embed") && path[2]) {
    kind = path[0] === "embed" ? path[1] : path[0];
    artist = path[0] === "embed" ? path[2] : path[1];
    slug = path[0] === "embed" ? path[3] ?? "" : path[2];
  } else if (path[1] === "song" || path[1] === "album") {
    artist = path[0];
    kind = path[1];
    slug = path[2] ?? "";
  } else {
    return notSong();
  }
  if (!artist || !slug || (kind !== "song" && kind !== "album")) return notSong();
  const pick: SongPick = kind === "album" ? "album" : "song";
  return ok({
    pick,
    page: `https://audiomack.com/${encodeURIComponent(artist)}/${kind}/${encodeURIComponent(slug)}`,
    embed: `https://audiomack.com/embed/${kind}/${encodeURIComponent(artist)}/${encodeURIComponent(slug)}`,
    height: pick === "album" ? 420 : 252,
    title: label(slug, pick === "album" ? "Audiomack album" : "Audiomack song"),
  });
}
