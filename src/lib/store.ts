import { create } from "zustand";
import { persist } from "zustand/middleware";
import { commitInsertion, touchStreak } from "./ranking";
import { seedFeed, seedPlugins, seedUsers } from "./seed";
import type { Category, Daw, FeedItem, Plugin, PriceFilter, PriceType, User } from "./types";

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
}

function slugId(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return base || "plugin";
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
    }),
    {
      name: "plugin-party-v8",
      partialize: (state) => ({
        users: state.users,
        plugins: state.plugins,
        feed: state.feed,
        currentUserId: state.currentUserId,
      }),
    },
  ),
);

export function currentUser(state: PartyState): User {
  return state.users.find((user) => user.id === state.currentUserId) ?? state.users[0];
}
