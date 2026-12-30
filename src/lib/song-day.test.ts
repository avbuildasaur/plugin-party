import assert from "node:assert/strict";
import test from "node:test";
import { SONG_LINK_NOT_A_SONG, SONG_LINK_UNSUPPORTED, checkSongLink, decodeSong, encodeSong, type SongDay } from "./song-day.ts";

function page(result: ReturnType<typeof checkSongLink>): string {
  assert.equal(result.ok, true);
  if (!result.ok) throw new Error("expected a player");
  return result.embed.embed;
}

test("embeds song links that have a player", () => {
  assert.match(page(checkSongLink("https://soundcloud.com/flume/say-it")), /w\.soundcloud\.com\/player/);
  assert.match(page(checkSongLink("https://artist.bandcamp.com/track/hello-there")), /bandcamp\.com\/EmbeddedPlayer\/url=/);
});

test("blocks albums and links that cannot embed", () => {
  for (const link of [
    "https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT",
    "https://youtu.be/dQw4w9WgXcQ",
    "https://www.deezer.com/us/track/12345",
    "spotify:album:1abcXYZ",
    "https://music.youtube.com/playlist?list=OLAK5uy_example",
    "https://soundcloud.com/flume/sets/skin",
    "https://www.deezer.com/us/album/12345",
    "https://music.apple.com/us/album/blonde/1146195596?i=1146195612",
    "https://artist.bandcamp.com/album/hello-there",
    "https://audius.co/someone/album/hello",
    "https://audiomack.com/davido/song/unavailable",
    "https://listen.tidal.com/album/999",
    "https://music.amazon.com/albums/B08N5WRWNW",
    "https://open.qobuz.com/track/123",
    "https://www.pandora.com/artist/adele/hello/AL123",
    "https://on.soundcloud.com/abc123",
  ]) {
    const result = checkSongLink(link);
    assert.equal(result.ok, false, link);
    if (!result.ok) assert.equal(result.error, SONG_LINK_UNSUPPORTED);
  }
});

test("rejects pages that are not a song or album", () => {
  for (const link of [
    "https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M",
    "https://open.spotify.com/artist/0OdUWJ0sBjDrqHygGUXeCF",
    "https://music.apple.com/us/playlist/heavy/pl.u-abc",
    "https://www.youtube.com/playlist?list=PLxxxxxxxx",
    "https://soundcloud.com/flume",
    "https://example.com/not-music",
    "",
  ]) {
    const result = checkSongLink(link);
    assert.equal(result.ok, false, link);
    if (!result.ok) assert.equal(result.error, SONG_LINK_NOT_A_SONG);
  }
});

test("song posts round-trip and ignore other notes", () => {
  const song: SongDay = {
    id: "1",
    userId: "u",
    createdAt: 1,
    pick: "album",
    via: "link",
    title: "Skin",
    page: "https://soundcloud.com/flume/sets/skin",
    embed: "https://w.soundcloud.com/player/?url=x",
    height: 300,
  };
  const decoded = decodeSong({ id: "1", userId: "u", pluginId: "song-of-the-day", body: encodeSong(song), createdAt: 1 });
  assert.equal(decoded?.title, "Skin");
  assert.equal(decoded?.embed, song.embed);
  assert.equal(decodeSong({ id: "1", userId: "u", pluginId: "pro-q", body: encodeSong(song), createdAt: 1 }), null);
});

test("a file song does not put a storage path in the note", () => {
  const song: SongDay = {
    id: "1",
    userId: "u",
    createdAt: 1,
    pick: "song",
    via: "file",
    title: "Demo",
    path: "11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222.mp3",
  };
  const body = encodeSong(song);
  assert.equal(body.includes("22222222-2222-4222-8222-222222222222"), false);
  assert.equal(body.includes('"path"'), false);
  const decoded = decodeSong({ id: "1", userId: "u", pluginId: "song-of-the-day", body, createdAt: 1 });
  assert.equal(decoded?.via, "file");
  assert.equal(decoded?.path, undefined);
  const legacy = decodeSong({
    id: "1",
    userId: "u",
    pluginId: "song-of-the-day",
    body: JSON.stringify({ sotd: 1, pick: "song", via: "file", title: "Old", path: "u/old.mp3" }),
    createdAt: 1,
  });
  assert.equal(legacy?.via, "file");
  assert.equal(legacy?.path, undefined);
  assert.equal(JSON.stringify(legacy).includes("old.mp3"), false);
});
