import { create } from "zustand";
import { persist } from "zustand/middleware";
import { commitInsertion, touchStreak } from "./ranking";
import { rankingVoteId, localDay, superCastId, superFireId } from "./social";
import { CATALOG } from "./catalog";
import { seedFeed } from "./seed";
import { blankRankings, CATEGORIES, type Category, type Daw, type FeedItem, type Plugin, type PluginChain, type PluginClipPost, type PluginGuide, type PluginNote, type PostKind, type PriceFilter, type PriceType, type User, type Vote } from "./types";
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

function mergeRankings(server: User, local: User): { user: User; dirty: Category[] } {
  const rankings = { ...server.rankings };
  const dirty: Category[] = [];
  for (const category of CATEGORIES) {
    const serverIds = new Set((server.rankings[category] ?? []).map((entry) => entry.pluginId));
    const extra = (local.rankings[category] ?? []).filter((entry) => !serverIds.has(entry.pluginId));
    if (!extra.length) continue;
    rankings[category] = [...(server.rankings[category] ?? []), ...extra];
    dirty.push(category);
  }
  const followedPlugins = [...new Set([...(server.followedPlugins ?? []), ...(local.followedPlugins ?? [])])];
  return { user: { ...server, rankings, followedPlugins }, dirty };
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
  addPluginNote: (pluginId: string, body: string) => Promise<string | null>;
  addPluginGuide: (pluginId: string, title: string, body: string) => Promise<string | null>;
  addPluginClip: (post: PluginClipPost) => void;
  recordStreak: () => void;
  votes: Vote[];
  toggleVote: (postId: string, kind: PostKind, authorId: string) => void;
  superFire: (postId: string, authorId: string) => void;
  gasOwnPost: (postId: string, kind: PostKind) => void;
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

export const useParty = create<PartyState>()(
  persist(
    (set, get) => ({
      users: [],
      plugins: CATALOG,
      feed: seedFeed,
      currentUserId: "",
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
        if (profile && isAccountId(profile.id)) {
          await upsertProfile(profile);
          if (ticket !== refreshTicket) return;
          if (profile.solanaAddress) await saveSolanaAddress(profile.id, profile.solanaAddress);
          if (ticket !== refreshTicket) return;
          await ensureCatalog(profile.id);
          if (ticket !== refreshTicket) return;
        }
        const snap = await fetchParty();
        if (!snap || ticket !== refreshTicket) return;
        const prior = get();
        const signedInId = profile && isAccountId(profile.id) ? profile.id : null;
        const signedInName = profile?.name.trim() && profile.name.trim() !== "You" ? profile.name.trim() : "";
        let users = snap.users;
        if (snap.profilesMissing) {
          const priorById = new Map(prior.users.map((person) => [person.id, person]));
          users = users.map((person) => {
            const previous = priorById.get(person.id);
            if (!previous) return person;
            return {
              ...person,
              name: previous.name && previous.name !== "New producer" ? previous.name : person.name,
              email: previous.email || person.email,
              avatarUrl: previous.avatarUrl || person.avatarUrl,
              bio: previous.bio || person.bio,
              link: previous.link || person.link,
              solanaAddress: previous.solanaAddress || person.solanaAddress,
            };
          });
        }
        const localUser = signedInId ? prior.users.find((person) => person.id === signedInId) : undefined;
        if (signedInId && !users.some((person) => person.id === signedInId)) {
          users = [
            ...users,
            localUser ?? {
              id: signedInId,
              name: signedInName || "You",
              email: profile?.email ?? "",
              rankings: blankRankings(),
              streak: { current: 0, longest: 0, lastDate: null },
              friends: [],
              followedPlugins: [],
            },
          ];
        }
        let dirtyCategories: Category[] = [];
        let newFollows: string[] = [];
        if (signedInId && localUser) {
          const serverUser = users.find((person) => person.id === signedInId);
          if (serverUser) {
            const merged = mergeRankings(serverUser, localUser);
            dirtyCategories = merged.dirty;
            const serverFollows = new Set(serverUser.followedPlugins ?? []);
            newFollows = (localUser.followedPlugins ?? []).filter((id) => !serverFollows.has(id));
            users = users.map((person) => (person.id === signedInId ? merged.user : person));
          }
        }
        if (signedInId && localUser && !snap.users.some((person) => person.id === signedInId)) {
          dirtyCategories = CATEGORIES.filter((category) => (localUser.rankings[category] ?? []).length > 0);
        }
        if (signedInId && signedInName) {
          users = users.map((person) =>
            person.id === signedInId && person.name !== signedInName ? { ...person, name: signedInName } : person,
          );
        }
        if (signedInId && profile?.solanaAddress) {
          const address = profile.solanaAddress;
          users = users.map((person) =>
            person.id === signedInId ? { ...person, solanaAddress: person.solanaAddress || address } : person,
          );
        }
        const plugins = new Map(snap.plugins.map((plugin) => [plugin.id, plugin]));
        for (const plugin of CATALOG) {
          if (!plugins.has(plugin.id)) plugins.set(plugin.id, plugin);
        }
        const noteIds = new Set(snap.notes.map((note) => note.id));
        const extraNotes = (prior.pluginNotes ?? []).filter(
          (note) => Boolean(signedInId) && note.userId === signedInId && !noteIds.has(note.id),
        );
        const guideIds = new Set(snap.guides.map((guide) => guide.id));
        const extraGuides = (prior.pluginGuides ?? []).filter(
          (guide) => Boolean(signedInId) && guide.userId === signedInId && !guideIds.has(guide.id),
        );
        const clipIds = new Set(snap.clips.map((clip) => clip.id));
        const extraClips = (prior.pluginClips ?? []).filter(
          (clip) => Boolean(signedInId) && clip.userId === signedInId && !clipIds.has(clip.id),
        );
        const voteIds = new Set(snap.votes.map((vote) => `${vote.postId}:${vote.voterId}`));
        const extraVotes = (prior.votes ?? []).filter(
          (vote) => Boolean(signedInId) && vote.voterId === signedInId && !voteIds.has(`${vote.postId}:${vote.voterId}`),
        );
        const feedIds = new Set(snap.feed.map((item) => `${item.userId}:${item.pluginId}`));
        const latest = get();
        const liveUser = signedInId ? latest.users.find((person) => person.id === signedInId) : undefined;
        if (signedInId && liveUser) {
          const serverUser = users.find((person) => person.id === signedInId);
          if (serverUser) {
            const merged = mergeRankings(serverUser, liveUser);
            dirtyCategories = [...new Set([...dirtyCategories, ...merged.dirty])];
            users = users.map((person) => (person.id === signedInId ? merged.user : person));
          }
        }
        const liveNotes = (latest.pluginNotes ?? []).filter(
          (note) => Boolean(signedInId) && note.userId === signedInId && !noteIds.has(note.id) && !extraNotes.some((item) => item.id === note.id),
        );
        extraNotes.push(...liveNotes);
        const liveGuides = (latest.pluginGuides ?? []).filter(
          (guide) => Boolean(signedInId) && guide.userId === signedInId && !guideIds.has(guide.id) && !extraGuides.some((item) => item.id === guide.id),
        );
        extraGuides.push(...liveGuides);
        const extraFeed = [...(prior.feed ?? []), ...(latest.feed ?? [])].filter(
          (item, index, list) =>
            Boolean(signedInId) &&
            item.userId === signedInId &&
            !feedIds.has(`${item.userId}:${item.pluginId}`) &&
            list.findIndex((other) => other.userId === item.userId && other.pluginId === item.pluginId) === index,
        );
        const preferred = signedInId ?? prior.currentUserId;
        if (ticket !== refreshTicket) return;
        set({
          plugins: [...plugins.values()],
          users,
          feed: [...extraFeed, ...snap.feed].slice(0, 80),
          pluginNotes: [...extraNotes, ...snap.notes],
          pluginGuides: [...extraGuides, ...snap.guides],
          pluginClips: [...extraClips, ...snap.clips],
          votes: [...extraVotes, ...snap.votes],
          chains: snap.chains,
          currentUserId: users.some((person) => person.id === preferred) ? preferred : signedInId ?? "",
        });
        if (!signedInId || ticket !== refreshTicket) return;
        const me = get().users.find((person) => person.id === signedInId);
        for (const category of dirtyCategories) {
          if (me) await saveCategory(signedInId, category, me.rankings[category] ?? []);
        }
        for (const note of extraNotes) {
          await saveNote(note, { name: me?.name || signedInName || "You", email: me?.email || profile?.email || "" });
        }
        for (const guide of extraGuides) {
          await saveGuide(guide, { name: me?.name || signedInName || "You", email: me?.email || profile?.email || "" });
        }
        for (const clip of extraClips) await saveClipRow(clip);
        for (const vote of extraVotes) {
          await saveGas({
            postId: vote.postId,
            kind: vote.kind,
            authorId: vote.authorId,
            voterId: vote.voterId,
            createdAt: vote.createdAt,
          });
        }
        for (const pluginId of newFollows) await saveFollow(signedInId, pluginId, true);
        if (ticket !== refreshTicket) return;
        const ranked = new Set(
          CATEGORIES.flatMap((category) => (me?.rankings[category] ?? []).map((entry) => entry.pluginId)),
        );
        const missing = [
          ...new Set(
            get()
              .pluginNotes.filter((note) => note.userId === signedInId)
              .map((note) => note.pluginId),
          ),
        ].filter((id) => !ranked.has(id));
        if (missing.length) get().placeOnBoard(missing);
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
      addPluginNote: (pluginId, body) => {
        const text = body.trim();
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
        const text = body.trim();
        const heading = title.trim();
        if (!text || !heading) return Promise.resolve("Write a title and a guide.");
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
      addPluginClip: (post) => {
        const known = get().users.some((user) => user.id === post.userId);
        const userId = known ? post.userId : get().currentUserId;
        set((current) => ({
          pluginClips: [post, ...(current.pluginClips ?? []).filter((item) => item.id !== post.id)],
          users: bumpStreak(current.users, userId, post.createdAt),
          votes: selfVote(current.votes, post.id, "clip", userId, post.createdAt),
        }));
        const saved = get().users.find((user) => user.id === userId);
        void saveClipRow({ ...post, userId });
        if (saved) void saveStreak(userId, saved.streak);
        void saveGas({ postId: post.id, kind: "clip", authorId: userId, voterId: userId, createdAt: post.createdAt });
      },
      recordStreak: () => {
        const meId = get().currentUserId;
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
        const saved = get().users.find((user) => user.id === id) ?? me;
        for (const category of CATEGORIES) {
          const list = saved.rankings[category] ?? [];
          if (list.length) await saveCategory(id, category, list);
        }
        const profile = { name: saved.name || "You", email: saved.email || "" };
        for (const note of (get().pluginNotes ?? []).filter((item) => item.userId === id)) {
          await saveNote(note, profile);
        }
        for (const guide of (get().pluginGuides ?? []).filter((item) => item.userId === id)) {
          await saveGuide(guide, profile);
        }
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
      name: "plugin-party-v12",
      partialize: (state) => ({
        activeCategory: state.activeCategory,
        priceFilter: state.priceFilter,
        currentUserId: state.currentUserId,
        users: state.users.filter((user) => user.id === state.currentUserId),
        pluginNotes: (state.pluginNotes ?? []).filter((note) => note.userId === state.currentUserId),
        pluginGuides: (state.pluginGuides ?? []).filter((guide) => guide.userId === state.currentUserId),
        pluginClips: (state.pluginClips ?? []).filter((clip) => clip.userId === state.currentUserId),
        votes: (state.votes ?? []).filter(
          (vote) => vote.voterId === state.currentUserId || vote.authorId === state.currentUserId,
        ),
        feed: (state.feed ?? []).filter((item) => item.userId === state.currentUserId),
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
