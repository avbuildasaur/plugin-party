import { create } from "zustand";
import { persist } from "zustand/middleware";
import { commitInsertion, touchStreak } from "./ranking";
import { rankingVoteId, localDay, superCastId, superFireId } from "./social";
import { blankRankings, CATEGORIES, type Category, type Daw, type FeedItem, type Plugin, type PluginChain, type PluginClipPost, type PluginGuide, type PluginNote, type PostKind, type PriceFilter, type PriceType, type User, type Vote } from "./types";
import type { SongDay } from "./song-day";
import { CLIP_TITLE_CAP, GUIDE_BODY_CAP, GUIDE_TITLE_CAP, NOTE_CAP, capText } from "./profile-meta";
import { mergePendingPosts, mergePendingVotes } from "./pending-posts";
import {
  isAccountId,
  removeFriendship,
  removeGas,
  savePluginChains,
  saveProfileDetails,
  saveDisplayName,
  saveSolanaAddress,
  saveBehindTheScenes,
  saveCategory,
  saveClipRow,
  saveFollow,
  saveFriendship,
  saveGas,
  saveGuide,
  saveNote,
  savePlugin,
  saveStreak,
  upsertProfile,
  ensureCatalog,
  fetchParty,
} from "./remote";

let refreshTicket = 0;

export interface NewPluginInput {
  name: string;
  maker: string;
  category: Category;
  priceType: PriceType;
  daw: Daw;
}

interface PartyState {
  users: User[];
  plugins: Plugin[];
  feed: FeedItem[];
  currentUserId: string;
  profilesLoaded: boolean;
  activeCategory: Category;
  priceFilter: PriceFilter;
  switchUser: (id: string) => void;
  adoptAccount: (profile: { id: string; name: string; email: string }) => void;
  refreshFromServer: (profile: { id: string; name: string; email: string; solanaAddress?: string } | null) => Promise<void>;
  setActiveCategory: (category: Category) => void;
  setPriceFilter: (filter: PriceFilter) => void;
  addPlugin: (input: NewPluginInput) => string;
  commitRanking: (
    pluginId: string,
    insertionIndex: number,
    comparisons: { opponentId: string; won: boolean }[],
  ) => Promise<string | null>;
  placeOnBoard: (pluginIds: string[]) => { placed: string[]; pending: string[]; saved: Promise<string | null> };
  addFriend: (id: string) => { ok: true } | { ok: false; error: string };
  removeFriend: (friendId: string) => void;
  toggleFollowPlugin: (pluginId: string) => void;
  pluginNotes: PluginNote[];
  pluginGuides: PluginGuide[];
  pluginClips: PluginClipPost[];
  songDays: SongDay[];
  addPluginNote: (pluginId: string, body: string) => Promise<string | null>;
  addPluginGuide: (pluginId: string, title: string, body: string) => Promise<string | null>;
  addPluginClip: (post: PluginClipPost) => Promise<string | null>;
  recordStreak: (userId?: string) => void;
  votes: Vote[];
  toggleVote: (postId: string, kind: PostKind, authorId: string) => void;
  superFire: (postId: string, authorId: string) => void;
  gasOwnPost: (postId: string, kind: PostKind) => void;
  awardJobGas: (userId: string, postId: string) => void;
  setBehindTheScenes: (value: boolean) => void;
  updateProfile: (patch: { bio: string; link: string; avatarUrl?: string }) => Promise<string | null>;
  setDisplayName: (name: string) => Promise<string | null>;
  syncMine: () => Promise<void>;
  chains: PluginChain[];
  saveChains: (chains: PluginChain[]) => Promise<string | null>;
}

function bumpStreak(users: User[], userId: string, now: number): User[] {
  return users.map((user) => (user.id === userId ? { ...user, streak: touchStreak(user.streak, now) } : user));
}

function slugId(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return base || "plugin";
}

function partyUserId(id: string): string {
  return id.startsWith("dev-") ? id.slice(4) : id;
}

function selfVote(votes: Vote[] | undefined, postId: string, kind: PostKind, userId: string, createdAt: number): Vote[] {
  const list = votes ?? [];
  if (list.some((vote) => vote.postId === postId && vote.voterId === userId)) return list;
  return [...list, { postId, kind, authorId: userId, voterId: userId, createdAt }];
}

function partyView(
  snap: NonNullable<Awaited<ReturnType<typeof fetchParty>>>,
  signedInId: string | null,
) {
  return {
    plugins: snap.plugins,
    users: snap.users,
    feed: snap.feed,
    pluginNotes: snap.notes,
    pluginGuides: snap.guides,
    pluginClips: snap.clips,
    songDays: snap.songDays,
    votes: snap.votes,
    chains: snap.chains,
    currentUserId: signedInId && snap.users.some((person) => person.id === signedInId) ? signedInId : "",
  };
}

function withPendingPosts<T extends ReturnType<typeof partyView>>(current: { pluginNotes: PluginNote[]; pluginGuides: PluginGuide[]; pluginClips: PluginClipPost[]; votes: Vote[] }, view: T) {
  const pluginNotes = mergePendingPosts(current.pluginNotes, view.pluginNotes);
  const pluginGuides = mergePendingPosts(current.pluginGuides, view.pluginGuides);
  const pluginClips = mergePendingPosts(current.pluginClips, view.pluginClips);
  const remoteIds = new Set([...view.pluginNotes, ...view.pluginGuides, ...view.pluginClips].map((item) => item.id));
  const pendingIds = new Set([...pluginNotes, ...pluginGuides, ...pluginClips].filter((item) => !remoteIds.has(item.id)).map((item) => item.id));
  return { ...view, pluginNotes, pluginGuides, pluginClips, votes: mergePendingVotes(current.votes, view.votes, pendingIds) };
}

export const useParty = create<PartyState>()(
  // The server is the source of truth. Persisted state is a cache and is replaced by refreshFromServer.
  persist(
    (set, get) => ({
      users: [],
      plugins: [],
      feed: [],
      currentUserId: "",
      profilesLoaded: false,
      activeCategory: "utility",
      priceFilter: "all",
      switchUser: (id) => {
        if (get().users.some((user) => user.id === id)) set({ currentUserId: id });
      },
      adoptAccount: (profile) => {
        const id = partyUserId(profile.id);
        if (!id) return;
        const name = profile.name.trim() || "You";
        const email = profile.email.trim();
        const current = get();
        const existing = current.users.find((user) => user.id === id);
        if (existing && current.currentUserId === id && existing.name === name && (!email || existing.email === email)) {
          return;
        }
        set((state) => {
          const exists = state.users.some((user) => user.id === id);
          const users = exists
            ? state.users.map((user) => (user.id === id ? { ...user, name, email: email || user.email } : user))
            : [
                ...state.users,
                {
                  id,
                  name,
                  email,
                  rankings: blankRankings(),
                  streak: { current: 0, longest: 0, lastDate: null },
                  friends: [],
                  followedPlugins: [],
                },
              ];
          return { users, currentUserId: id };
        });
      },
      refreshFromServer: async (profile) => {
        const ticket = ++refreshTicket;
        const signedInId = profile && isAccountId(profile.id) ? profile.id : null;
        const first = await fetchParty();
        if (!first || ticket !== refreshTicket) return;
        set((current) => ({ ...withPendingPosts(current, partyView(first, signedInId)), profilesLoaded: true }));
        if (!signedInId || ticket !== refreshTicket) return;
        await upsertProfile({
          id: signedInId,
          name: profile?.name.trim() || "You",
          email: profile?.email ?? "",
        });
        if (ticket !== refreshTicket) return;
        if (profile?.solanaAddress) await saveSolanaAddress(signedInId, profile.solanaAddress);
        if (ticket !== refreshTicket) return;
        await ensureCatalog(signedInId);
        if (ticket !== refreshTicket) return;
        const snap = await fetchParty();
        if (!snap || ticket !== refreshTicket) return;
        set((current) => ({ ...withPendingPosts(current, partyView(snap, signedInId)), profilesLoaded: true }));
      },
      setActiveCategory: (category) => set({ activeCategory: category }),
      setPriceFilter: (filter) => set({ priceFilter: filter }),
      addPlugin: (input) => {
        const name = input.name.trim();
        const existing = get().plugins.find((plugin) => plugin.name.toLowerCase() === name.toLowerCase());
        if (existing) return existing.id;
        let id = slugId(name);
        if (get().plugins.some((plugin) => plugin.id === id)) {
          id = `${id}-${Date.now().toString(36)}`;
        }
        const plugin: Plugin = {
          id,
          name,
          maker: input.maker.trim() || "Unknown",
          category: input.category,
          priceType: input.priceType,
          daw: input.daw,
        };
        set((state) => ({ plugins: [...state.plugins, plugin] }));
        if (isAccountId(get().currentUserId)) void savePlugin(plugin, get().currentUserId);
        return id;
      },
      commitRanking: (pluginId, insertionIndex, comparisons) => {
        const state = get();
        const plugin = state.plugins.find((item) => item.id === pluginId);
        const user = state.users.find((item) => item.id === state.currentUserId);
        if (!plugin || !user) return Promise.resolve("Couldn't save that ranking.");
        const now = Date.now();
        const previous = user.rankings[plugin.category].find((entry) => entry.pluginId === pluginId);
        const others = user.rankings[plugin.category].filter((entry) => entry.pluginId !== pluginId);
        const nextList = commitInsertion(others, pluginId, insertionIndex, comparisons, now, previous);
        const rank = nextList.findIndex((entry) => entry.pluginId === pluginId) + 1;
        const feedItem: FeedItem = {
          id: `feed-${now}-${user.id}-${pluginId}`,
          userId: user.id,
          pluginId,
          category: plugin.category,
          rank,
          timestamp: now,
        };
        const nextStreak = previous ? user.streak : touchStreak(user.streak, now);
        set((current) => ({
          users: current.users.map((item) => {
            if (item.id !== user.id) return item;
            return {
              ...item,
              rankings: { ...item.rankings, [plugin.category]: nextList },
              streak: nextStreak,
            };
          }),
          feed: [feedItem, ...current.feed].slice(0, 50),
          activeCategory: plugin.category,
          votes: previous
            ? current.votes ?? []
            : [
                ...(current.votes ?? []).filter((vote) => vote.postId !== rankingVoteId(user.id, pluginId)),
                {
                  postId: rankingVoteId(user.id, pluginId),
                  kind: "ranking" as const,
                  authorId: user.id,
                  voterId: user.id,
                  createdAt: now,
                },
              ],
        }));
        if (!isAccountId(user.id)) return Promise.resolve(null);
        return (async () => {
          const profileError = await upsertProfile({ id: user.id, name: user.name || "You", email: user.email || "" });
          if (profileError) return profileError;
          const saved = await saveCategory(user.id, plugin.category, nextList);
          if (!previous) {
            void saveStreak(user.id, nextStreak);
            void saveGas({
              postId: rankingVoteId(user.id, pluginId),
              kind: "ranking",
              authorId: user.id,
              voterId: user.id,
              createdAt: now,
            });
          }
          return saved;
        })();
      },
      placeOnBoard: (pluginIds) => {
        const state = get();
        const user = state.users.find((item) => item.id === state.currentUserId);
        if (!user) return { placed: [], pending: pluginIds, saved: Promise.resolve("Sign in again.") };
        const placed: string[] = [];
        const pending: string[] = [];
        const seen = new Set<string>();
        const writes: Promise<string | null>[] = [];
        for (const pluginId of pluginIds) {
          const plugin = state.plugins.find((item) => item.id === pluginId);
          if (!plugin || seen.has(plugin.category)) {
            if (plugin && !pending.includes(pluginId)) pending.push(pluginId);
            continue;
          }
          seen.add(plugin.category);
          const list = user.rankings[plugin.category] ?? [];
          const already = list.some((entry) => entry.pluginId === pluginId);
          if (already) {
            placed.push(pluginId);
            writes.push(saveCategory(user.id, plugin.category, list));
            continue;
          }
          if (list.length > 0) {
            pending.push(pluginId);
            continue;
          }
          writes.push(get().commitRanking(pluginId, 0, []));
          placed.push(pluginId);
        }
        return {
          placed,
          pending,
          saved: Promise.all(writes).then((results) => results.find((item) => item) ?? null),
        };
      },
      addFriend: (id: string) => {
        const state = get();
        const target = state.users.find((user) => user.id === id);
        if (!target) return { ok: false, error: "No Plugin Party account matches that." };
        if (target.id === state.currentUserId) return { ok: false, error: "That's you." };
        const me = state.users.find((user) => user.id === state.currentUserId);
        if (!me) return { ok: false, error: "Switch to a producer first." };
        if (me.friends.includes(target.id)) return { ok: false, error: "Already friends." };
        set((current) => ({
          users: current.users.map((user) => {
            if (user.id === me.id) return { ...user, friends: [...user.friends, target.id] };
            if (user.id === target.id && !user.friends.includes(me.id)) {
              return { ...user, friends: [...user.friends, me.id] };
            }
            return user;
          }),
        }));
        void saveFriendship(me.id, target.id);
        return { ok: true };
      },
      removeFriend: (friendId) => {
        const meId = get().currentUserId;
        set((current) => ({
          users: current.users.map((user) => {
            if (user.id === meId) return { ...user, friends: user.friends.filter((id) => id !== friendId) };
            if (user.id === friendId) return { ...user, friends: user.friends.filter((id) => id !== meId) };
            return user;
          }),
        }));
        void removeFriendship(meId, friendId);
      },
      toggleFollowPlugin: (pluginId) => {
        const meId = get().currentUserId;
        set((current) => ({
          users: current.users.map((user) => {
            if (user.id !== meId) return user;
            const currentList = user.followedPlugins ?? [];
            const next = currentList.includes(pluginId)
              ? currentList.filter((id) => id !== pluginId)
              : [...currentList, pluginId];
            return { ...user, followedPlugins: next };
          }),
        }));
        const following = (get().users.find((user) => user.id === meId)?.followedPlugins ?? []).includes(pluginId);
        void saveFollow(meId, pluginId, following);
      },
      pluginNotes: [],
      pluginGuides: [],
      pluginClips: [],
      songDays: [],
      addPluginNote: (pluginId, body) => {
        const text = capText(body, NOTE_CAP);
        if (!text) return Promise.resolve("Write a note.");
        const note: PluginNote = {
          id: crypto.randomUUID(),
          pluginId,
          userId: get().currentUserId,
          body: text,
          createdAt: Date.now(),
        };
        set((current) => ({
          pluginNotes: [note, ...(current.pluginNotes ?? [])],
          users: bumpStreak(current.users, note.userId, note.createdAt),
          votes: selfVote(current.votes, note.id, "note", note.userId, note.createdAt),
        }));
        const saved = get().users.find((user) => user.id === note.userId);
        return saveNote(note, { name: saved?.name || "You", email: saved?.email || "" }).then((error) => {
          if (!error) {
            if (saved) void saveStreak(note.userId, saved.streak);
            void saveGas({ postId: note.id, kind: "note", authorId: note.userId, voterId: note.userId, createdAt: note.createdAt });
            return null;
          }
          set((current) => ({
            pluginNotes: (current.pluginNotes ?? []).filter((item) => item.id !== note.id),
          }));
          return error;
        });
      },
      addPluginGuide: (pluginId, title, body) => {
        const text = capText(body, GUIDE_BODY_CAP);
        const heading = capText(title, GUIDE_TITLE_CAP);
        const words = text ? text.split(/\s+/).length : 0;
        if (!heading || words < 200) return Promise.resolve("Guides need more room than a note. Write at least 200 words.");
        const guide: PluginGuide = {
          id: crypto.randomUUID(),
          pluginId,
          userId: get().currentUserId,
          title: heading,
          body: text,
          createdAt: Date.now(),
        };
        set((current) => ({
          pluginGuides: [guide, ...(current.pluginGuides ?? [])],
          users: bumpStreak(current.users, guide.userId, guide.createdAt),
          votes: selfVote(current.votes, guide.id, "guide", guide.userId, guide.createdAt),
        }));
        const saved = get().users.find((user) => user.id === guide.userId);
        return saveGuide(guide, { name: saved?.name || "You", email: saved?.email || "" }).then((error) => {
          if (!error) {
            if (saved) void saveStreak(guide.userId, saved.streak);
            void saveGas({ postId: guide.id, kind: "guide", authorId: guide.userId, voterId: guide.userId, createdAt: guide.createdAt });
            return null;
          }
          set((current) => ({
            pluginGuides: (current.pluginGuides ?? []).filter((item) => item.id !== guide.id),
          }));
          return error;
        });
      },
      addPluginClip: async (post) => {
        const known = get().users.some((user) => user.id === post.userId);
        const userId = known ? post.userId : get().currentUserId;
        const title = capText(post.title, CLIP_TITLE_CAP) || "Clip";
        const clip = { ...post, userId, title };
        set((current) => ({
          pluginClips: [clip, ...(current.pluginClips ?? []).filter((item) => item.id !== clip.id)],
          users: bumpStreak(current.users, userId, clip.createdAt),
          votes: selfVote(current.votes, clip.id, "clip", userId, clip.createdAt),
        }));
        const saved = get().users.find((user) => user.id === userId);
        const error = await saveClipRow(clip);
        if (saved) void saveStreak(userId, saved.streak);
        void saveGas({ postId: clip.id, kind: "clip", authorId: userId, voterId: userId, createdAt: clip.createdAt });
        return error;
      },
      recordStreak: (userId) => {
        const meId = userId || get().currentUserId;
        if (!meId || meId === "guest") return;
        const now = Date.now();
        set((current) => ({ users: bumpStreak(current.users, meId, now) }));
        const saved = get().users.find((user) => user.id === meId);
        if (saved) void saveStreak(meId, saved.streak);
      },
      votes: [],
      toggleVote: (postId, kind, authorId) => {
        const voterId = get().currentUserId;
        const author = partyUserId(authorId);
        if (!postId || voterId === author) return;
        const existing = (get().votes ?? []).find((vote) => vote.postId === postId && vote.voterId === voterId);
        set((current) => {
          const votes = current.votes ?? [];
          if (existing) return { votes: votes.filter((vote) => vote.postId !== postId || vote.voterId !== voterId) };
          return {
            votes: [...votes, { postId, kind, authorId: author, voterId, createdAt: Date.now() }],
          };
        });
        if (existing) void removeGas(kind, postId, voterId);
        else void saveGas({ postId, kind, authorId: author, voterId, createdAt: Date.now() });
      },
      superFire: (postId, authorId) => {
        const voterId = get().currentUserId;
        const author = partyUserId(authorId);
        if (!postId || voterId === author) return;
        const today = localDay(Date.now());
        const votes = get().votes ?? [];
        const usedToday = votes.some(
          (vote) => vote.voterId === voterId && vote.postId.startsWith("super:") && localDay(vote.createdAt) === today,
        );
        if (usedToday) return;
        const createdAt = Date.now();
        const received: Vote = { postId: superFireId(postId), kind: "note", authorId: author, voterId, createdAt };
        const cast: Vote = { postId: superCastId(postId), kind: "note", authorId: voterId, voterId, createdAt };
        set((current) => ({ votes: [...(current.votes ?? []), received, cast] }));
        void saveGas(received);
        void saveGas(cast);
      },
      gasOwnPost: (postId, kind) => {
        const userId = get().currentUserId;
        if (!postId) return;
        const createdAt = Date.now();
        set((current) => ({
          votes: selfVote(current.votes, postId, kind, userId, createdAt),
        }));
        void saveGas({ postId, kind, authorId: userId, voterId: userId, createdAt });
      },
      awardJobGas: (userId, postId) => {
        if (!userId || userId === "guest" || !postId) return;
        if ((get().votes ?? []).some((vote) => vote.postId === postId && vote.authorId === userId)) return;
        const createdAt = Date.now();
        const vote: Vote = { postId, kind: "note", authorId: userId, voterId: userId, createdAt };
        set((current) => ({ votes: [...(current.votes ?? []), vote] }));
        void saveGas(vote);
      },
      setBehindTheScenes: (value) => {
        const meId = get().currentUserId;
        set((current) => ({
          users: current.users.map((user) => (user.id === meId ? { ...user, behindTheScenes: value } : user)),
        }));
        void saveBehindTheScenes(meId, value);
      },
      updateProfile: async (patch) => {
        const meId = get().currentUserId;
        set((current) => ({
          users: current.users.map((user) =>
            user.id === meId
              ? { ...user, bio: patch.bio, link: patch.link, avatarUrl: patch.avatarUrl || user.avatarUrl }
              : user,
          ),
        }));
        return saveProfileDetails(meId, patch);
      },
      setDisplayName: async (name) => {
        const meId = get().currentUserId;
        const email = get().users.find((user) => user.id === meId)?.email ?? "";
        const error = await saveDisplayName(meId, name, email);
        if (error) return error;
        const clean = name.trim();
        set((current) => ({
          users: current.users.map((user) => (user.id === meId ? { ...user, name: clean } : user)),
        }));
        return null;
      },
      syncMine: async () => {
        const id = get().currentUserId;
        if (!isAccountId(id)) return;
        const me = get().users.find((user) => user.id === id);
        if (!me) return;
        await upsertProfile({ id, name: me.name || "You", email: me.email || "" });
        await ensureCatalog(id);
      },
      chains: [],
      saveChains: async (chains) => {
        const meId = get().currentUserId;
        const next = [1, 2, 3].map((slot) => {
          const chain = chains.find((item) => item.slot === slot);
          return {
            userId: meId,
            slot,
            title: chain?.title ?? "",
            pluginIds: (chain?.pluginIds ?? []).slice(0, 8),
          };
        });
        set((current) => ({
          chains: [...(current.chains ?? []).filter((chain) => chain.userId !== meId), ...next],
        }));
        return savePluginChains(meId, next);
      },
    }),
    {
      name: "plugin-party-v13",
      partialize: (state) => ({
        activeCategory: state.activeCategory,
        priceFilter: state.priceFilter,
      }),
    },
  ),
);

const guestUser: User = {
  id: "guest",
  name: "You",
  email: "",
  rankings: blankRankings(),
  streak: { current: 0, longest: 0, lastDate: null },
  friends: [],
};

export function currentUser(state: PartyState): User {
  return state.users.find((user) => user.id === state.currentUserId) ?? guestUser;
}
