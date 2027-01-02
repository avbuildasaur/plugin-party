import { isMockAccount } from "./mock-accounts";
import { CATALOG } from "./catalog";
import { resolvePluginImage } from "./plugin-images";
import { usableName } from "./account-name";
import { isSolanaAddress } from "./solana";
import { isMainnetBoardingAddress } from "./bitcoin-address";
import { supabase } from "./supabase";
import { localDay } from "./social";
import { SONG_PLUGIN_ID, decodeSong, encodeSong, songFileTitle, type SongDay } from "./song-day";
import { CLIP_TITLE_CAP, GUIDE_BODY_CAP, GUIDE_TITLE_CAP, NOTE_CAP, capText, profileColumnsAfterError, profileFromRow, readProfileMeta, writeProfileMeta, type ProfileColumns } from "./profile-meta";
import { SAVE_FAILED, producerSaveError } from "./save-error";
import { blankRankings, CATEGORIES, type Category, type FeedItem, type Plugin, type PluginChain, type PluginClipPost, type PluginGuide, type PluginNote, type PostKind, type User, type Vote } from "./types";

export { readProfileMeta, writeProfileMeta } from "./profile-meta";

const ACCOUNT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isAccountId(id: string): boolean {
  return ACCOUNT_ID.test(id);
}

/** A profile URL is only for an account that signed in. Sample names are not. */
export function isRealProfile(id: string): boolean {
  return isAccountId(id) && !isMockAccount(id);
}

/** Sign-in time is stored on the profile because that table has no created_at column. */
export function readJoin(bio: string | null | undefined): { joinedAt?: number; bio: string } {
  const parsed = readProfileMeta(bio);
  return { joinedAt: parsed.joinedAt, bio: parsed.bio };
}

function stampJoin(bio: string | null | undefined, now = Date.now()): string {
  const parsed = readProfileMeta(bio);
  if (parsed.joinedAt) return bio ?? "";
  return writeProfileMeta({ ...parsed, joinedAt: now });
}

export function clipPublicUrl(path: string): string {
  const { data } = supabase.storage.from("clips").getPublicUrl(path);
  return data.publicUrl;
}

export function soundPublicUrl(path: string): string {
  const { data } = supabase.storage.from("sounds").getPublicUrl(path);
  return data.publicUrl;
}

/** A reference sound on a job. Stored in the sounds bucket. The path is what the job keeps. */
export async function uploadReferenceSound(userId: string, id: string, file: File): Promise<{ path: string } | { error: string }> {
  if (!isAccountId(userId)) return { error: "Sign in again." };
  const ext = file.name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || "mp3";
  const path = `${userId}/job-${id}.${ext.slice(0, 5) || "mp3"}`;
  const { error } = await supabase.storage.from("sounds").upload(path, file, {
    contentType: file.type || "audio/mpeg",
    upsert: false,
  });
  if (error) return { error: error.message };
  return { path };
}

const ZIP_MAX_BYTES = 50 * 1024 * 1024;

/** Project files for a job. The bucket is private. Only the poster and an approved worker can open it. */
export async function uploadJobZip(userId: string, file: File): Promise<{ path: string } | { error: string }> {
  if (!isAccountId(userId)) return { error: "Sign in again." };
  if (file.size > ZIP_MAX_BYTES) return { error: "That zip is over 50 MB." };
  const zip = file.name.toLowerCase().endsWith(".zip") || file.type === "application/zip" || file.type === "application/x-zip-compressed";
  if (!zip) return { error: "Upload a .zip file." };
  const path = `${userId}/${crypto.randomUUID()}.zip`;
  const { error } = await supabase.storage.from("job-files").upload(path, file, {
    contentType: "application/zip",
    upsert: false,
  });
  if (error) return { error: error.message };
  return { path };
}

export async function jobZipDownloadUrl(path: string): Promise<{ url: string } | { error: string }> {
  const { data, error } = await supabase.storage.from("job-files").createSignedUrl(path, 120);
  if (error || !data?.signedUrl) return { error: error?.message ?? "Couldn't open the files." };
  return { url: data.signedUrl };
}

type ProfileRow = {
  id: string;
  name: string;
  username?: string | null;
  solana_address?: string | null;
  email: string;
  behind_the_scenes: boolean;
  streak_current: number;
  streak_longest: number;
  streak_last_date: string | null;
  bio?: string | null;
  link?: string | null;
  avatar_url?: string | null;
  created_at?: string | null;
  tip_address?: string | null;
  tipping_enabled?: boolean | null;
  joined_at?: string | null;
  payouts?: unknown;
  preferred_payout?: string | null;
};

type PluginRow = {
  id: string;
  name: string;
  maker: string;
  category: Category;
  price_type: Plugin["priceType"];
  daw: Plugin["daw"];
  image: string | null;
  summary: string | null;
  url: string | null;
};

type RankingRow = {
  user_id: string;
  plugin_id: string;
  category: Category;
  elo: number;
  position: number;
  ranked_at: string;
  comparisons: User["rankings"][Category][number]["comparisons"];
};

export type PartySnapshot = {
  plugins: Plugin[];
  users: User[];
  notes: PluginNote[];
  guides: PluginGuide[];
  clips: PluginClipPost[];
  votes: Vote[];
  feed: FeedItem[];
  chains: PluginChain[];
  songDays: SongDay[];
  profilesMissing?: boolean;
  notesLoaded?: boolean;
};

function stamp(value: string): number {
  const time = Date.parse(value);
  return Number.isFinite(time) ? time : Date.now();
}

const PROFILE_COLUMNS = [
  "id",
  "name",
  "username",
  "solana_address",
  "behind_the_scenes",
  "streak_current",
  "streak_longest",
  "streak_last_date",
  "bio",
  "link",
  "avatar_url",
  "created_at",
  "tip_address",
  "tipping_enabled",
  "joined_at",
  "payouts",
  "preferred_payout",
];

async function loadProfiles() {
  let columns = [...PROFILE_COLUMNS];
  let res = await supabase.from("profiles").select(columns.join(", "));
  while (res.error && columns.length > 6) {
    const next = profileColumnsAfterError(columns, res.error.message ?? "");
    if (!next) break;
    columns = next;
    res = await supabase.from("profiles").select(columns.join(", "));
  }
  if (res.error) {
    res = await supabase.from("profiles").select("id, name, bio, behind_the_scenes, streak_current, streak_longest, streak_last_date");
  }
  if (res.error) {
    res = await supabase.from("profiles").select("id, name, behind_the_scenes, streak_current, streak_longest, streak_last_date");
  }
  return res;
}

export async function fetchParty(): Promise<PartySnapshot | null> {
  const [pluginsRes, profilesRes, rankingsRes, friendsRes, followsRes, notesRes, guidesRes, clipsRes, gasRes, chainsRes] =
    await Promise.all([
      supabase.from("plugins").select("id, name, maker, category, price_type, daw, image, summary, url"),
      loadProfiles(),
      supabase.from("rankings").select("user_id, plugin_id, category, elo, position, ranked_at, comparisons"),
      supabase.from("friendships").select("user_id, friend_id"),
      supabase.from("follows").select("user_id, plugin_id"),
      supabase.from("notes").select("id, user_id, plugin_id, body, created_at"),
      supabase.from("guides").select("id, user_id, plugin_id, title, body, created_at"),
      supabase.from("clips").select("id, user_id, plugin_id, title, storage_path, created_at"),
      supabase.from("gas").select("post_kind, post_id, author_id, voter_id, created_at"),
      supabase.from("plugin_chains").select("user_id, slot, title, plugin_ids"),
    ]);

  if (pluginsRes.error && notesRes.error && rankingsRes.error) return null;

  const plugins: Plugin[] = ((pluginsRes.data ?? []) as PluginRow[])
    .filter((row) => row.id !== SONG_PLUGIN_ID)
    .map((row) => ({
    id: row.id,
    name: row.name,
    maker: row.maker,
    category: row.category,
    priceType: row.price_type,
    daw: row.daw,
    image: resolvePluginImage(row.id, row.image),
    summary: row.summary ?? undefined,
    url: row.url ?? undefined,
  }));

  const users = new Map<string, User>();
  if (!profilesRes.error) {
    for (const row of (profilesRes.data ?? []) as unknown as ProfileRow[]) {
      const meta = profileFromRow(row);
      users.set(row.id, {
        id: row.id,
        name: usableName(row.username) || row.name,
        email: row.email ?? "",
        rankings: blankRankings(),
        streak: {
          current: row.streak_current,
          longest: row.streak_longest,
          lastDate: row.streak_last_date,
        },
        friends: [],
        followedPlugins: [],
        behindTheScenes: row.behind_the_scenes,
        bio: meta.bio,
        link: row.link ?? "",
        avatarUrl: row.avatar_url ?? undefined,
        solanaAddress: isSolanaAddress(row.solana_address) ? row.solana_address?.trim() : undefined,
        joinedAt: meta.joinedAt,
        tipAddress: meta.tipAddress,
        tippingEnabled: meta.tippingEnabled,
        payouts: meta.payouts,
        preferredPayout: meta.preferredPayout,
      });
    }
  }

  const ensureUser = (id: string): User | undefined => {
    if (!id || isMockAccount(id)) return undefined;
    const existing = users.get(id);
    if (existing) return existing;
    const stub: User = {
      id,
      name: "New producer",
      email: "",
      rankings: blankRankings(),
      streak: { current: 0, longest: 0, lastDate: null },
      friends: [],
      followedPlugins: [],
    };
    users.set(id, stub);
    return stub;
  };

  const grouped = new Map<string, RankingRow[]>();
  for (const row of (rankingsRes.data ?? []) as RankingRow[]) {
    const key = `${row.user_id}:${row.category}`;
    const list = grouped.get(key) ?? [];
    list.push(row);
    grouped.set(key, list);
  }
  for (const [key, rows] of grouped) {
    const [userId, category] = key.split(":") as [string, Category];
    const user = ensureUser(userId);
    if (!user || !CATEGORIES.includes(category)) continue;
    rows.sort((a, b) => a.position - b.position);
    user.rankings[category] = rows.map((row) => ({
      pluginId: row.plugin_id,
      elo: row.elo,
      rankedAt: stamp(row.ranked_at),
      comparisons: Array.isArray(row.comparisons) ? row.comparisons : [],
    }));
  }

  for (const row of (friendsRes.data ?? []) as { user_id: string; friend_id: string }[]) {
    users.get(row.user_id)?.friends.push(row.friend_id);
  }
  for (const row of (followsRes.data ?? []) as { user_id: string; plugin_id: string }[]) {
    users.get(row.user_id)?.followedPlugins?.push(row.plugin_id);
  }

  for (const id of [...users.keys()]) {
    if (isMockAccount(id)) users.delete(id);
  }
  for (const user of users.values()) {
    user.friends = user.friends.filter((id) => users.has(id));
  }

  const parsedNotes = ((notesRes.data ?? []) as { id: string; user_id: string; plugin_id: string; body: string; created_at: string }[])
    .map((row) => ({
      id: row.id,
      pluginId: row.plugin_id,
      userId: row.user_id,
      body: row.body,
      createdAt: stamp(row.created_at),
    }))
    .filter((post) => !isMockAccount(post.userId));
  const songDays: SongDay[] = [];
  const notes: PluginNote[] = [];
  for (const post of parsedNotes) {
    const song = decodeSong(post);
    if (song) songDays.push(song);
    else if (post.pluginId !== SONG_PLUGIN_ID) notes.push(post);
  }
  notes.sort((a, b) => b.createdAt - a.createdAt);
  songDays.sort((a, b) => b.createdAt - a.createdAt);

  const guides: PluginGuide[] = ((guidesRes.data ?? []) as { id: string; user_id: string; plugin_id: string; title: string; body: string; created_at: string }[])
    .map((row) => ({
      id: row.id,
      pluginId: row.plugin_id,
      userId: row.user_id,
      title: row.title,
      body: row.body,
      createdAt: stamp(row.created_at),
    }))
    .sort((a, b) => b.createdAt - a.createdAt)
    .filter((post) => !isMockAccount(post.userId));

  const clips: PluginClipPost[] = ((clipsRes.data ?? []) as { id: string; user_id: string; plugin_id: string; title: string; storage_path: string; created_at: string }[])
    .map((row) => ({
      id: row.id,
      pluginId: row.plugin_id,
      userId: row.user_id,
      title: row.title,
      storagePath: row.storage_path,
      createdAt: stamp(row.created_at),
    }))
    .sort((a, b) => b.createdAt - a.createdAt)
    .filter((post) => !isMockAccount(post.userId));

  const votes: Vote[] = ((gasRes.data ?? []) as { post_kind: PostKind; post_id: string; author_id: string; voter_id: string; created_at: string }[])
    .map((row) => ({
      postId: row.post_id,
      kind: row.post_kind,
      authorId: row.author_id,
      voterId: row.voter_id,
      createdAt: stamp(row.created_at),
    }))
    .filter((vote) => !isMockAccount(vote.authorId) && !isMockAccount(vote.voterId));

  const feed: FeedItem[] = [];
  for (const user of users.values()) {
    for (const category of CATEGORIES) {
      user.rankings[category].forEach((entry, index) => {
        feed.push({
          id: `feed-${user.id}-${entry.pluginId}`,
          userId: user.id,
          pluginId: entry.pluginId,
          category,
          rank: index + 1,
          timestamp: entry.rankedAt,
        });
      });
    }
  }
  feed.sort((a, b) => b.timestamp - a.timestamp);

  const chains: PluginChain[] = chainsRes.error
    ? []
    : ((chainsRes.data ?? []) as { user_id: string; slot: number; title: string; plugin_ids: string[] | null }[]).map((row) => ({
        userId: row.user_id,
        slot: row.slot,
        title: row.title ?? "",
        pluginIds: Array.isArray(row.plugin_ids) ? row.plugin_ids : [],
      }))
    .filter((chain) => !isMockAccount(chain.userId));

  for (const post of notes) ensureUser(post.userId);
  for (const post of songDays) ensureUser(post.userId);
  for (const post of guides) ensureUser(post.userId);
  for (const post of clips) ensureUser(post.userId);
  for (const vote of votes) {
    ensureUser(vote.authorId);
    ensureUser(vote.voterId);
  }

  const seen = (id: string, time: number) => {
    const user = users.get(id);
    if (!user || !Number.isFinite(time)) return;
    if (user.joinedAt == null || time < user.joinedAt) user.joinedAt = time;
  };
  for (const user of users.values()) {
    for (const category of CATEGORIES) {
      for (const entry of user.rankings[category]) seen(user.id, entry.rankedAt);
    }
  }
  for (const post of notes) seen(post.userId, post.createdAt);
  for (const post of songDays) seen(post.userId, post.createdAt);
  for (const post of guides) seen(post.userId, post.createdAt);
  for (const post of clips) seen(post.userId, post.createdAt);

  return {
    plugins,
    users: [...users.values()],
    notes,
    guides,
    clips,
    votes,
    feed: feed.slice(0, 80),
    chains,
    songDays,
    profilesMissing: Boolean(profilesRes.error),
    notesLoaded: !notesRes.error,
  };
}

const OWN_META = "bio, tip_address, tipping_enabled, joined_at, payouts, preferred_payout";

async function readOwnMeta(userId: string): Promise<{ meta: ReturnType<typeof profileFromRow> } | { error: string }> {
  const full = await supabase.from("profiles").select(OWN_META).eq("id", userId).maybeSingle();
  if (!full.error) return { meta: profileFromRow((full.data ?? {}) as ProfileColumns) };
  if (/column|schema cache|permission denied/i.test(full.error.message ?? "")) {
    const bioOnly = await supabase.from("profiles").select("bio").eq("id", userId).maybeSingle();
    if (bioOnly.error) return { error: SAVE_FAILED };
    return { meta: profileFromRow({ bio: bioOnly.data?.bio }) };
  }
  return { error: SAVE_FAILED };
}

function metaColumns(meta: {
  tipAddress?: string;
  tippingEnabled: boolean;
  joinedAt?: number;
  payouts?: User["payouts"];
  preferredPayout?: string;
}) {
  return {
    tip_address: meta.tipAddress ?? null,
    tipping_enabled: Boolean(meta.tipAddress) && meta.tippingEnabled,
    joined_at: meta.joinedAt ? new Date(meta.joinedAt).toISOString() : null,
    payouts: meta.payouts ?? [],
    preferred_payout: meta.preferredPayout ?? null,
  };
}

async function updateProfileRow(userId: string, patch: Record<string, unknown>): Promise<string | null> {
  const first = await supabase.from("profiles").update(patch).eq("id", userId).select("id");
  if (!first.error) return null;
  if (!/column|schema cache|permission denied/i.test(first.error.message)) return producerSaveError(first.error.message);
  const legacy: Record<string, unknown> = { ...patch };
  for (const key of ["tip_address", "tipping_enabled", "joined_at", "payouts", "preferred_payout"]) delete legacy[key];
  if (Object.keys(legacy).length === 0) return null;
  const second = await supabase.from("profiles").update(legacy).eq("id", userId).select("id");
  return second.error ? producerSaveError(second.error.message) : null;
}

export async function saveProfileDetails(
  userId: string,
  details: { bio: string; link: string; avatarUrl?: string },
): Promise<string | null> {
  if (!isAccountId(userId)) return SAVE_FAILED;
  const own = await readOwnMeta(userId);
  if ("error" in own) return own.error;
  const bio = writeProfileMeta({ ...own.meta, bio: details.bio });
  const stored = readProfileMeta(bio);
  return updateProfileRow(userId, {
    bio,
    link: details.link,
    ...metaColumns(stored),
    ...(details.avatarUrl ? { avatar_url: details.avatarUrl } : {}),
  });
}

export async function saveWaveTip(userId: string, address: string, enabled: boolean): Promise<string | null> {
  if (!isAccountId(userId) || !isMainnetBoardingAddress(address)) return "That receive address is not a mainnet bitcoin address.";
  const { data: sessionData } = await supabase.auth.getSession();
  if (!sessionData.session || sessionData.session.user.id !== userId) return "Sign in again.";
  const own = await readOwnMeta(userId);
  if ("error" in own) return own.error;
  const bio = writeProfileMeta({ ...own.meta, tipAddress: address, tippingEnabled: enabled });
  const stored = readProfileMeta(bio);
  return updateProfileRow(userId, { bio, ...metaColumns(stored) });
}

export async function savePayouts(
  userId: string,
  methods: NonNullable<User["payouts"]>,
  preferred: string,
): Promise<string | null> {
  if (!isAccountId(userId)) return "Sign in again.";
  const { data: sessionData } = await supabase.auth.getSession();
  if (!sessionData.session || sessionData.session.user.id !== userId) return "Sign in again.";
  const own = await readOwnMeta(userId);
  if ("error" in own) return own.error;
  const bio = writeProfileMeta({ ...own.meta, payouts: methods, preferredPayout: preferred });
  const stored = readProfileMeta(bio);
  return updateProfileRow(userId, { bio, ...metaColumns(stored) });
}

export async function savePluginChains(userId: string, chains: PluginChain[]): Promise<string | null> {
  if (!isAccountId(userId)) return SAVE_FAILED;
  const rows = [1, 2, 3].map((slot) => {
    const chain = chains.find((item) => item.slot === slot);
    return {
      user_id: userId,
      slot,
      title: chain?.title.trim() ?? "",
      plugin_ids: (chain?.pluginIds ?? []).slice(0, 8),
    };
  });
  const { error } = await supabase.from("plugin_chains").upsert(rows, { onConflict: "user_id,slot" });
  return error ? producerSaveError(error.message) : null;
}

export async function uploadAvatar(userId: string, file: File): Promise<string> {
  const ext = file.name.split(".").pop()?.toLowerCase() || "jpg";
  const path = `${userId}/avatar.${ext}`;
  const { error } = await supabase.storage.from("avatars").upload(path, file, {
    contentType: file.type || "image/jpeg",
    upsert: true,
  });
  if (error) throw error;
  const { data } = supabase.storage.from("avatars").getPublicUrl(path);
  return `${data.publicUrl}?v=${Date.now()}`;
}

export async function ensureCatalog(userId: string): Promise<void> {
  if (!isAccountId(userId)) return;
  const { data, error } = await supabase.from("plugins").select("id");
  if (error) return;
  const have = new Set((data ?? []).map((row: { id: string }) => row.id));
  for (const plugin of CATALOG) {
    if (!have.has(plugin.id)) await ensurePluginRow(plugin.id, userId);
  }
}

const STALE_SIGN_IN = "That sign-in was removed. Sign in again, then pick your plugins.";

async function forgetStaleSignIn(): Promise<void> {
  try {
    sessionStorage.setItem("plugin-party-auth-notice", STALE_SIGN_IN);
  } catch {
    // Storage can be blocked. Signing out still sends them to the sign-in screen.
  }
  await supabase.auth.signOut();
}

async function liveAccountId(): Promise<{ id: string } | { error: string }> {
  const { data, error } = await supabase.auth.getUser();
  if (data.user && isAccountId(data.user.id)) return { id: data.user.id };
  const status = error && "status" in error ? Number((error as { status?: number }).status) : 0;
  if (status === 401 || status === 403 || status === 404) {
    await forgetStaleSignIn();
    return { error: STALE_SIGN_IN };
  }
  return { error: "Sign in again." };
}

async function putProfile(row: { id: string; name: string; bio?: string; email?: string }): Promise<string | null> {
  const { error } = await supabase.from("profiles").upsert(row, { onConflict: "id" }).select("id");
  if (!error) return null;
  if (/profiles_id_fkey|foreign key constraint/i.test(error.message)) {
    await forgetStaleSignIn();
    return STALE_SIGN_IN;
  }
  return error.message;
}

export async function upsertProfile(profile: { id: string; name: string; email: string }): Promise<string | null> {
  const account = await liveAccountId();
  if ("error" in account) return account.error;
  const incoming = usableName(profile.name);
  let name = incoming;
  const existing = await supabase.from("profiles").select("name, bio").eq("id", account.id).maybeSingle();
  if (!name) name = usableName(existing.data?.name) || "You";
  const bio = stampJoin(existing.data?.bio);
  const attempts = [
    { id: account.id, name, bio },
    { id: account.id, name },
    { id: account.id, name, email: profile.email },
  ];
  let last = "Couldn't save your profile.";
  for (const row of attempts) {
    const saved = await putProfile(row);
    if (!saved) return null;
    if (saved === STALE_SIGN_IN) return saved;
    last = saved;
    if (!/column|schema cache|permission denied|null value|email/i.test(saved)) return saved;
  }
  return last;
}

async function writeProfileName(userId: string, clean: string, includeUsername: boolean): Promise<string | null> {
  const patch = includeUsername ? { name: clean, username: clean } : { name: clean };
  const updated = await supabase.from("profiles").update(patch).eq("id", userId).select("id");
  if (!updated.error && (updated.data?.length ?? 0) > 0) return null;
  if (updated.error && includeUsername && /username/i.test(updated.error.message) && /column|schema cache/i.test(updated.error.message)) {
    return writeProfileName(userId, clean, false);
  }
  if (updated.error && !/permission denied/i.test(updated.error.message)) return updated.error.message;

  const inserted = await supabase
    .from("profiles")
    .insert({ id: userId, name: clean, bio: stampJoin(""), ...(includeUsername ? { username: clean } : {}) })
    .select("id");
  if (!inserted.error && (inserted.data?.length ?? 0) > 0) return null;
  if (inserted.error && includeUsername && /username/i.test(inserted.error.message) && /column|schema cache/i.test(inserted.error.message)) {
    return writeProfileName(userId, clean, false);
  }
  if (inserted.error && /permission denied/i.test(inserted.error.message) && includeUsername) {
    return writeProfileName(userId, clean, false);
  }
  return inserted.error?.message ?? updated.error?.message ?? "Couldn't save your username.";
}

export async function saveDisplayName(userId: string, name: string, email: string): Promise<string | null> {
  const clean = usableName(name);
  if (!isAccountId(userId) || !clean) return "Pick a username.";
  const { data: sessionData } = await supabase.auth.getSession();
  if (!sessionData.session) return "Sign in again, then save your username.";
  const writeError = await writeProfileName(userId, clean, true);
  if (writeError) return writeError;
  await supabase.auth.updateUser({
    data: { username: clean, preferred_username: clean, name: clean },
  });
  return null;
}

export async function saveSolanaAddress(userId: string, address: string): Promise<void> {
  if (!isAccountId(userId) || !isSolanaAddress(address)) return;
  const updated = await supabase.from("profiles").update({ solana_address: address }).eq("id", userId).select("id");
  if (updated.error || (updated.data?.length ?? 0) === 0) return;
  const { data } = await supabase.auth.getSession();
  if (data.session?.user.user_metadata?.solana_address === address) return;
  await supabase.auth.updateUser({ data: { solana_address: address } });
}

export async function savePlugin(plugin: Plugin, userId: string): Promise<void> {
  await supabase.from("plugins").insert({
    id: plugin.id,
    name: plugin.name,
    maker: plugin.maker,
    category: plugin.category,
    price_type: plugin.priceType,
    daw: plugin.daw,
    image: plugin.image ?? null,
    summary: plugin.summary ?? null,
    url: plugin.url ?? null,
    created_by: isAccountId(userId) ? userId : null,
  });
}

function alreadyThere(message: string | undefined): boolean {
  return Boolean(message && /duplicate|23505|already exists/i.test(message));
}

async function ensurePluginRow(pluginId: string, userId: string): Promise<string | null> {
  if (!isAccountId(userId)) return "Sign in again.";
  const { data } = await supabase.from("plugins").select("id").eq("id", pluginId).maybeSingle();
  if (data) return null;
  const plugin = CATALOG.find((item) => item.id === pluginId);
  if (!plugin) return "That plugin isn't available yet.";
  const row = {
    id: plugin.id,
    name: plugin.name,
    maker: plugin.maker,
    category: plugin.category,
    price_type: plugin.priceType,
    daw: plugin.daw,
    image: plugin.image ?? null,
    summary: plugin.summary ?? null,
    url: plugin.url ?? null,
    created_by: userId,
  };
  const first = await supabase.from("plugins").insert(row);
  if (!first.error || alreadyThere(first.error.message)) return null;
  if (/column|schema cache/i.test(first.error.message)) {
    const second = await supabase.from("plugins").insert({
      id: plugin.id,
      name: plugin.name,
      maker: plugin.maker,
      category: plugin.category,
      price_type: plugin.priceType,
      daw: plugin.daw,
      created_by: userId,
    });
    if (!second.error || alreadyThere(second.error.message)) return null;
    return second.error.message;
  }
  return first.error.message;
}

export async function saveCategory(userId: string, category: Category, list: User["rankings"][Category]): Promise<string | null> {
  if (!isAccountId(userId) || list.length === 0) return null;
  for (const entry of list) {
    const pluginError = await ensurePluginRow(entry.pluginId, userId);
    if (pluginError) return pluginError;
  }
  const rows = list.map((entry, position) => ({
    user_id: userId,
    plugin_id: entry.pluginId,
    category,
    elo: entry.elo,
    position,
    ranked_at: new Date(entry.rankedAt).toISOString(),
    comparisons: entry.comparisons,
  }));
  const first = await supabase.from("rankings").upsert(rows, { onConflict: "user_id,plugin_id" });
  if (!first.error) return null;
  const second = await supabase.from("rankings").upsert(rows, { onConflict: "user_id,plugin_id" });
  return second.error?.message ?? null;
}

export async function saveStreak(userId: string, streak: User["streak"]): Promise<void> {
  if (!isAccountId(userId)) return;
  await supabase
    .from("profiles")
    .update({
      streak_current: streak.current,
      streak_longest: streak.longest,
      streak_last_date: streak.lastDate,
    })
    .eq("id", userId);
}

function toldFollowers(pluginId: string, kind: PostKind, postId: string) {
  if (kind === "ranking") return;
  void import("./notifications").then(({ encodePostTarget, notifyFollowers }) =>
    notifyFollowers(pluginId, encodePostTarget(kind, pluginId, postId)),
  );
}

export async function saveNote(note: PluginNote, profile?: { name: string; email: string }): Promise<string | null> {
  if (!isAccountId(note.userId)) return "Sign in again.";
  if (profile) await upsertProfile({ id: note.userId, name: profile.name, email: profile.email });
  const pluginError = await ensurePluginRow(note.pluginId, note.userId);
  if (pluginError) return pluginError;
  const row = {
    id: note.id,
    user_id: note.userId,
    plugin_id: note.pluginId,
    body: note.pluginId === SONG_PLUGIN_ID ? note.body : capText(note.body, NOTE_CAP),
    created_at: new Date(note.createdAt).toISOString(),
  };
  const first = await supabase.from("notes").insert(row);
  if (!first.error) {
    toldFollowers(note.pluginId, "note", note.id);
    return null;
  }
  if (alreadyThere(first.error.message)) return null;
  const second = await supabase.from("notes").insert(row);
  if (!second.error) {
    toldFollowers(note.pluginId, "note", note.id);
    return null;
  }
  if (alreadyThere(second.error.message)) return null;
  return producerSaveError(second.error.message);
}

async function ensureSongPlugin(userId: string): Promise<string | null> {
  const { data } = await supabase.from("plugins").select("id").eq("id", SONG_PLUGIN_ID).maybeSingle();
  if (data?.id) return null;
  const { error } = await supabase.from("plugins").insert({
    id: SONG_PLUGIN_ID,
    name: "Song of the day",
    maker: "Plugin Party",
    category: "other",
    price_type: "free",
    daw: "all",
    summary: "A song or album posted once a day.",
    created_by: userId,
  });
  if (!error || alreadyThere(error.message)) return null;
  return error.message;
}

export async function publishSongDay(input: {
  userId: string;
  name: string;
  email: string;
  song: SongDay;
  file?: File;
}): Promise<{ song: SongDay } | { error: string }> {
  if (!isAccountId(input.userId)) return { error: "Sign in again." };
  const pluginError = await ensureSongPlugin(input.userId);
  if (pluginError) return { error: pluginError };
  const existing = await supabase.from("notes").select("created_at").eq("user_id", input.userId).eq("plugin_id", SONG_PLUGIN_ID);
  if (existing.error) return { error: existing.error.message };
  const today = localDay(Date.now());
  const already = (existing.data ?? []).some((row) => localDay(stamp(String(row.created_at))) === today);
  if (already) return { error: "You already posted a song or album today." };

  let song = input.song;
  if (input.file) {
    const ext = input.file.name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || "mp3";
    const path = `${input.userId}/sotd-${song.id}.${ext.slice(0, 5) || "mp3"}`;
    const { error } = await supabase.storage.from("sounds").upload(path, input.file, {
      contentType: input.file.type || "audio/mpeg",
      upsert: false,
    });
    if (error) return { error: error.message };
    song = { ...song, via: "file", path, title: song.title || songFileTitle(input.file.name) };
  }

  const saved = await saveNote(
    { id: song.id, pluginId: SONG_PLUGIN_ID, userId: song.userId, body: encodeSong(song), createdAt: song.createdAt },
    { name: input.name, email: input.email },
  );
  if (saved) return { error: saved };
  return { song };
}

export async function saveGuide(guide: PluginGuide, profile?: { name: string; email: string }): Promise<string | null> {
  if (!isAccountId(guide.userId)) return "Sign in again.";
  if (profile) await upsertProfile({ id: guide.userId, name: profile.name, email: profile.email });
  const pluginError = await ensurePluginRow(guide.pluginId, guide.userId);
  if (pluginError) return pluginError;
  const row = {
    id: guide.id,
    user_id: guide.userId,
    plugin_id: guide.pluginId,
    title: capText(guide.title, GUIDE_TITLE_CAP),
    body: capText(guide.body, GUIDE_BODY_CAP),
    created_at: new Date(guide.createdAt).toISOString(),
  };
  const first = await supabase.from("guides").insert(row);
  if (!first.error) {
    toldFollowers(guide.pluginId, "guide", guide.id);
    return null;
  }
  if (alreadyThere(first.error.message)) return null;
  const second = await supabase.from("guides").insert(row);
  if (!second.error) {
    toldFollowers(guide.pluginId, "guide", guide.id);
    return null;
  }
  if (alreadyThere(second.error.message)) return null;
  return producerSaveError(second.error.message);
}

export async function saveClipRow(clip: PluginClipPost): Promise<string | null> {
  if (!isAccountId(clip.userId) || !clip.storagePath) return null;
  const { error } = await supabase.from("clips").insert({
    id: clip.id,
    user_id: clip.userId,
    plugin_id: clip.pluginId,
    title: capText(clip.title, CLIP_TITLE_CAP) || "Clip",
    storage_path: clip.storagePath,
    created_at: new Date(clip.createdAt).toISOString(),
  });
  if (!error) {
    toldFollowers(clip.pluginId, "clip", clip.id);
    return null;
  }
  if (alreadyThere(error.message)) return null;
  const message = producerSaveError(error.message);
  console.error(message);
  return message;
}

export async function uploadClipFile(userId: string, clipId: string, file: File): Promise<string> {
  const ext = file.name.split(".").pop()?.toLowerCase() || "mp4";
  const path = `${userId}/${clipId}.${ext}`;
  const { error } = await supabase.storage.from("clips").upload(path, file, {
    contentType: file.type || "video/mp4",
    upsert: false,
  });
  if (error) throw error;
  return path;
}

export async function saveGas(vote: Vote): Promise<string | null> {
  if (!isAccountId(vote.voterId) || !isAccountId(vote.authorId)) return null;
  const { error } = await supabase.from("gas").insert({
      post_kind: vote.kind,
      post_id: vote.postId,
      author_id: vote.authorId,
      voter_id: vote.voterId,
      created_at: new Date(vote.createdAt).toISOString(),
    },
  );
  if (!error || alreadyThere(error.message)) return null;
  const message = producerSaveError(error.message);
  console.error(message);
  return message;
}

export async function removeGas(kind: PostKind, postId: string, voterId: string): Promise<void> {
  if (!isAccountId(voterId)) return;
  await supabase.from("gas").delete().eq("post_kind", kind).eq("post_id", postId).eq("voter_id", voterId);
}

export async function saveFriendship(userId: string, friendId: string): Promise<void> {
  if (!isAccountId(userId) || !isAccountId(friendId)) return;
  await supabase.from("friendships").insert({ user_id: userId, friend_id: friendId });
}

export async function removeFriendship(userId: string, friendId: string): Promise<void> {
  if (!isAccountId(userId)) return;
  await supabase.from("friendships").delete().or(`and(user_id.eq.${userId},friend_id.eq.${friendId}),and(user_id.eq.${friendId},friend_id.eq.${userId})`);
}

export async function savePickedPlugins(userId: string, pluginIds: string[]): Promise<string | null> {
  if (!isAccountId(userId)) return "Sign in again.";
  for (const pluginId of pluginIds) {
    const pluginError = await ensurePluginRow(pluginId, userId);
    if (pluginError) return pluginError;
    const { error } = await supabase.from("follows").insert({ user_id: userId, plugin_id: pluginId });
    if (error && !alreadyThere(error.message)) return error.message;
  }
  return null;
}

export async function saveFollow(userId: string, pluginId: string, following: boolean): Promise<void> {
  if (!isAccountId(userId)) return;
  if (following) {
    await supabase.from("follows").insert({ user_id: userId, plugin_id: pluginId });
  } else {
    await supabase.from("follows").delete().eq("user_id", userId).eq("plugin_id", pluginId);
  }
}

export async function saveBehindTheScenes(userId: string, value: boolean): Promise<void> {
  if (!isAccountId(userId)) return;
  await supabase.from("profiles").update({ behind_the_scenes: value }).eq("id", userId);
}
