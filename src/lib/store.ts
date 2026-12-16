import { create } from "zustand";
import { persist } from "zustand/middleware";
import { commitInsertion, touchStreak } from "./ranking";
import { rankingVoteId } from "./social";
import { pluginImageUrl } from "./plugin-images";
import { seedFeed, seedPlugins, seedUsers } from "./seed";
import type { Category, Daw, FeedItem, Plugin, PluginClipPost, PluginGuide, PluginNote, PostKind, PriceFilter, PriceType, User, Vote } from "./types";
import { blankRankings } from "./types";

const seedImageById = new Map(seedPlugins.map((plugin) => [plugin.id, plugin.image]));

/** Rewrite legacy `/plugins/*.jpg` paths (and refresh seed URLs) after Storage migration. */
function withStorageImages(plugins: Plugin[]): Plugin[] {
  return plugins.map((plugin) => {
    const fromSeed = seedImageById.get(plugin.id);
    if (fromSeed) return { ...plugin, image: fromSeed };
    if (plugin.image?.startsWith("/plugins/")) {
      const file = plugin.image.slice("/plugins/".length);
      const id = file.replace(/\.[^.]+$/, "") || plugin.id;
      return { ...plugin, image: pluginImageUrl(id) };
    }
    return plugin;
  });
}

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
  activeCategory: Category;
  priceFilter: PriceFilter;
  switchUser: (id: string) => void;
  /** Create or update a party user for a real Supabase auth session (wallets, Discord, email). */
  ensureAuthPartyUser: (id: string, name: string, email: string) => void;
  setActiveCategory: (category: Category) => void;
  setPriceFilter: (filter: PriceFilter) => void;
  addPlugin: (input: NewPluginInput) => string;
  commitRanking: (
    pluginId: string,
    insertionIndex: number,
    comparisons: { opponentId: string; won: boolean }[],
  ) => void;
  addFriend: (email: string) => { ok: true } | { ok: false; error: string };
  removeFriend: (friendId: string) => void;
  toggleFollowPlugin: (pluginId: string) => void;
  pluginNotes: PluginNote[];
  pluginGuides: PluginGuide[];
  pluginClips: PluginClipPost[];
  addPluginNote: (pluginId: string, body: string) => void;
  addPluginGuide: (pluginId: string, title: string, body: string) => void;
  addPluginClip: (post: PluginClipPost) => void;
  recordStreak: () => void;
  votes: Vote[];
  toggleVote: (postId: string, kind: PostKind, authorId: string) => void;
  gasOwnPost: (postId: string, kind: PostKind) => void;
  setBehindTheScenes: (value: boolean) => void;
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

export const useParty = create<PartyState>()(
  persist(
    (set, get) => ({
      users: seedUsers,
      plugins: seedPlugins,
      feed: seedFeed,
      currentUserId: "ankit",
      activeCategory: "utility",
      priceFilter: "all",
      switchUser: (id) => {
        if (get().users.some((user) => user.id === id)) set({ currentUserId: id });
      },
      ensureAuthPartyUser: (id, name, email) => {
        const cleanName = name.trim() || "Producer";
        const cleanEmail = email.trim() || `${id}@wallet.plugin.party`;
        set((state) => {
          const existing = state.users.find((user) => user.id === id);
          if (existing) {
            return {
              currentUserId: id,
              users: state.users.map((user) =>
                user.id === id
                  ? {
                      ...user,
                      name: cleanName,
                      email: cleanEmail,
                    }
                  : user,
              ),
            };
          }
          const created: User = {
            id,
            name: cleanName,
            email: cleanEmail,
            rankings: blankRankings(),
            streak: { current: 0, longest: 0, lastDate: null },
            friends: [],
            followedPlugins: [],
          };
          return {
            currentUserId: id,
            users: [...state.users, created],
          };
        });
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
        return id;
      },
      commitRanking: (pluginId, insertionIndex, comparisons) => {
        const state = get();
        const plugin = state.plugins.find((item) => item.id === pluginId);
        const user = state.users.find((item) => item.id === state.currentUserId);
        if (!plugin || !user) return;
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
        set((current) => ({
          users: current.users.map((item) => {
            if (item.id !== user.id) return item;
            return {
              ...item,
              rankings: { ...item.rankings, [plugin.category]: nextList },
              streak: previous ? item.streak : touchStreak(item.streak, now),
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
      },
      addFriend: (email) => {
        const state = get();
        const target = state.users.find((user) => user.email.toLowerCase() === email.trim().toLowerCase());
        if (!target) return { ok: false, error: "No producer uses that email." };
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
      },
      pluginNotes: [],
      pluginGuides: [],
      pluginClips: [],
      addPluginNote: (pluginId, body) => {
        const text = body.trim();
        if (!text) return;
        const note: PluginNote = {
          id: `note-${Date.now().toString(36)}`,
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
      },
      addPluginGuide: (pluginId, title, body) => {
        const text = body.trim();
        const heading = title.trim();
        if (!text || !heading) return;
        const guide: PluginGuide = {
          id: `guide-${Date.now().toString(36)}`,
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
      },
      addPluginClip: (post) => {
        const known = get().users.some((user) => user.id === post.userId);
        const userId = known ? post.userId : get().currentUserId;
        set((current) => ({
          pluginClips: [post, ...(current.pluginClips ?? []).filter((item) => item.id !== post.id)],
          users: bumpStreak(current.users, userId, post.createdAt),
          votes: selfVote(current.votes, post.id, "clip", userId, post.createdAt),
        }));
      },
      recordStreak: () => {
        const meId = get().currentUserId;
        const now = Date.now();
        set((current) => ({ users: bumpStreak(current.users, meId, now) }));
      },
      votes: [],
      toggleVote: (postId, kind, authorId) => {
        const voterId = get().currentUserId;
        const author = partyUserId(authorId);
        if (!postId || voterId === author) return;
        set((current) => {
          const votes = current.votes ?? [];
          const existing = votes.find((vote) => vote.postId === postId && vote.voterId === voterId);
          if (existing) return { votes: votes.filter((vote) => vote !== existing) };
          return {
            votes: [...votes, { postId, kind, authorId: author, voterId, createdAt: Date.now() }],
          };
        });
      },
      gasOwnPost: (postId, kind) => {
        const userId = get().currentUserId;
        if (!postId) return;
        set((current) => ({
          votes: selfVote(current.votes, postId, kind, userId, Date.now()),
        }));
      },
      setBehindTheScenes: (value) => {
        const meId = get().currentUserId;
        set((current) => ({
          users: current.users.map((user) => (user.id === meId ? { ...user, behindTheScenes: value } : user)),
        }));
      },
    }),
    {
      name: "plugin-party-v8",
      partialize: (state) => ({
        users: state.users,
        plugins: state.plugins,
        feed: state.feed,
        currentUserId: state.currentUserId,
        pluginNotes: state.pluginNotes,
        pluginGuides: state.pluginGuides,
        pluginClips: state.pluginClips,
        votes: state.votes,
      }),
      merge: (persisted, current) => {
        if (!persisted || typeof persisted !== "object") return current;
        const saved = persisted as Partial<PartyState>;
        return {
          ...current,
          ...saved,
          plugins: withStorageImages(saved.plugins ?? current.plugins),
        };
      },
    },
  ),
);

export function currentUser(state: PartyState): User {
  return state.users.find((user) => user.id === state.currentUserId) ?? state.users[0];
}
