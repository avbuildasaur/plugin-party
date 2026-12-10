import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type Category = 'eq' | 'compressor' | 'reverb' | 'delay' | 'saturation' | 'limiter' | 'utility';

export interface Plugin {
  id: string;
  name: string;
  maker: string;
  category: Category;
  priceType: 'free' | 'paid' | 'free_tier';
  daw: string;
}

export interface Ranking {
  pluginId: string;
  score: number;
  comparisons: { opponentId: string; won: boolean; timestamp: number }[];
}

export interface User {
  id: string;
  name: string;
  rankings: Record<Category, Ranking[]>;
  streak: { current: number; longest: number; lastDate: string | null };
  friends: string[];
}

export interface FeedItem {
  id: string;
  userId: string;
  userName: string;
  pluginName: string;
  category: Category;
  rank: number;
  timestamp: number;
}

interface Store {
  users: User[];
  plugins: Plugin[];
  currentUserId: string;
  feed: FeedItem[];
  switchUser: (id: string) => void;
  addPlugin: (plugin: Omit<Plugin, 'id'>) => string;
  rankPlugin: (category: Category, pluginId: string, comparisons: { opponentId: string; won: boolean }[]) => void;
  getUser: (id?: string) => User | undefined;
  getRankedPlugins: (userId: string, category: Category) => (Plugin & { score: number; rank: number })[];
}

const seedUsers: User[] = [
  { id: 'dave', name: 'Dave', rankings: { eq: [], compressor: [], reverb: [], delay: [], saturation: [], limiter: [], utility: [] }, streak: { current: 0, longest: 0, lastDate: null }, friends: ['sarah', 'mike', 'alex'] },
  { id: 'sarah', name: 'Sarah', rankings: { eq: [], compressor: [], reverb: [], delay: [], saturation: [], limiter: [], utility: [] }, streak: { current: 0, longest: 0, lastDate: null }, friends: ['dave', 'mike', 'alex'] },
  { id: 'mike', name: 'Mike', rankings: { eq: [], compressor: [], reverb: [], delay: [], saturation: [], limiter: [], utility: [] }, streak: { current: 0, longest: 0, lastDate: null }, friends: ['dave', 'sarah', 'alex'] },
  { id: 'alex', name: 'Alex', rankings: { eq: [], compressor: [], reverb: [], delay: [], saturation: [], limiter: [], utility: [] }, streak: { current: 0, longest: 0, lastDate: null }, friends: ['dave', 'sarah', 'mike'] },
];

const seedPlugins: Plugin[] = [
  { id: 'pro-q3', name: 'FabFilter Pro-Q 3', maker: 'FabFilter', category: 'eq', priceType: 'paid', daw: 'all' },
  { id: 'tdr-nova', name: 'TDR Nova', maker: 'Tokyo Dawn Records', category: 'eq', priceType: 'free', daw: 'all' },
  { id: 'saturn2', name: 'FabFilter Saturn 2', maker: 'FabFilter', category: 'saturation', priceType: 'paid', daw: 'all' },
  { id: 'sat-knob', name: 'Softube Saturation Knob', maker: 'Softube', category: 'saturation', priceType: 'free', daw: 'all' },
  { id: 'valhalla-room', name: 'Valhalla Room', maker: 'Valhalla DSP', category: 'reverb', priceType: 'paid', daw: 'all' },
  { id: 'ir1', name: 'Voxengo IR-1', maker: 'Voxengo', category: 'reverb', priceType: 'free', daw: 'all' },
  { id: 'echoboy', name: 'Soundtoys EchoBoy', maker: 'Soundtoys', category: 'delay', priceType: 'paid', daw: 'all' },
  { id: 'valhalla-delay', name: 'Valhalla Delay', maker: 'Valhalla DSP', category: 'delay', priceType: 'free', daw: 'all' },
  { id: 'pro-c2', name: 'FabFilter Pro-C 2', maker: 'FabFilter', category: 'compressor', priceType: 'paid', daw: 'all' },
  { id: 'kotelnikov', name: 'TDR Kotelnikov', maker: 'Tokyo Dawn Records', category: 'compressor', priceType: 'free', daw: 'all' },
  { id: 'pro-l2', name: 'FabFilter Pro-L 2', maker: 'FabFilter', category: 'limiter', priceType: 'paid', daw: 'all' },
  { id: 'youlean', name: 'Youlean Loudness Meter 2', maker: 'Youlean', category: 'utility', priceType: 'free', daw: 'all' },
  { id: 'ozone', name: 'iZotope Ozone', maker: 'iZotope', category: 'utility', priceType: 'paid', daw: 'all' },
  { id: 'valhalla-shimmer', name: 'Valhalla Shimmer', maker: 'Valhalla DSP', category: 'reverb', priceType: 'paid', daw: 'all' },
  { id: 'rc20', name: 'RC-20', maker: 'XLN Audio', category: 'delay', priceType: 'free', daw: 'all' },
];

export const useStore = create<Store>()(
  persist(
    (set, get) => ({
      users: seedUsers,
      plugins: seedPlugins,
      currentUserId: 'dave',
      feed: [],
      switchUser: (id) => set({ currentUserId: id }),
      addPlugin: (plugin) => {
        const id = plugin.name.toLowerCase().replace(/\s+/g, '-');
        set((state) => ({ plugins: [...state.plugins, { ...plugin, id }] }));
        return id;
      },
      rankPlugin: (category, pluginId, comparisons) => {
        const state = get();
        const user = state.users.find(u => u.id === state.currentUserId);
        if (!user) return;

        const wins = comparisons.filter(c => c.won).length;
        const score = comparisons.length > 0 ? (wins / comparisons.length) * 100 : 50;

        const newRanking = {
          pluginId,
          score,
          comparisons: comparisons.map(c => ({ ...c, timestamp: Date.now() })),
        };

        const updatedRankings = { ...user.rankings };
        const catRankings = updatedRankings[category].filter(r => r.pluginId !== pluginId);
        catRankings.push(newRanking);
        catRankings.sort((a, b) => b.score - a.score);
        updatedRankings[category] = catRankings;

        const rank = catRankings.findIndex(r => r.pluginId === pluginId) + 1;
        const plugin = state.plugins.find(p => p.id === pluginId);

        const feedItem = {
          id: `${Date.now()}`,
          userId: user.id,
          userName: user.name,
          pluginName: plugin?.name || pluginId,
          category,
          rank,
          timestamp: Date.now(),
        };

        set((s) => ({
          users: s.users.map(u => u.id === user.id ? { ...u, rankings: updatedRankings } : u),
          feed: [feedItem, ...s.feed].slice(0, 50),
        }));
      },
      getUser: (id) => get().users.find(u => u.id === (id || get().currentUserId)),
      getRankedPlugins: (userId, category) => {
        const user = get().users.find(u => u.id === userId);
        if (!user) return [];
        return user.rankings[category]
          .map((r, i) => {
            const plugin = get().plugins.find(p => p.id === r.pluginId);
            return plugin ? { ...plugin, score: r.score, rank: i + 1 } : null;
          })
          .filter(Boolean) as any;
      },
    }),
    { name: 'plugin-party-store' }
  )
);
