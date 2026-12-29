export const CATEGORIES = [
  "eq",
  "compressor",
  "reverb",
  "delay",
  "saturation",
  "limiter",
  "utility",
  "other",
] as const;

export type Category = (typeof CATEGORIES)[number];
export type PriceType = "free" | "paid" | "free_tier";
export type Daw = "logic" | "ableton" | "protools" | "vst" | "au" | "all";
export type PriceFilter = "all" | "free" | "paid";
export type Period = "week" | "month" | "all";

export interface Plugin {
  id: string;
  name: string;
  maker: string;
  category: Category;
  priceType: PriceType;
  daw: Daw;
  /** Public URL (Supabase Storage) for product art. Omitted for plugins added by hand. */
  image?: string;
  /** Four short lines: what it is good at, and what it is known for. */
  summary?: string;
  /** Product page on the maker's site. */
  url?: string;
}

export interface Comparison {
  opponentId: string;
  won: boolean;
  timestamp: number;
}

export interface RankEntry {
  pluginId: string;
  elo: number;
  rankedAt: number;
  comparisons: Comparison[];
}

export interface Streak {
  current: number;
  longest: number;
  lastDate: string | null;
}

export interface User {
  id: string;
  name: string;
  email: string;
  rankings: Record<Category, RankEntry[]>;
  streak: Streak;
  friends: string[];
  /** Plugin ids this producer is watching for new sounds. */
  followedPlugins?: string[];
  /** Hide gas points and omit from contributor and streak boards. */
  behindTheScenes?: boolean;
  bio?: string;
  link?: string;
  avatarUrl?: string;
  /** Solana address for producers who signed in with a Solana wallet. */
  solanaAddress?: string;
  /** Earliest sign-in or post we can see for this producer. */
  joinedAt?: number;
  /** Wavelength receive address. Hidden while tipping is off, but not deleted. */
  tipAddress?: string;
  tippingEnabled?: boolean;
  /** Venmo, Cash App, or any other way this producer wants to be paid. */
  payouts?: PayoutMethod[];
  /** "bitcoin" or a payout id. The method shown first when someone tips them. */
  preferredPayout?: string;
}

export interface PluginChain {
  userId: string;
  slot: number;
  title: string;
  pluginIds: string[];
}

export interface PluginNote {
  id: string;
  pluginId: string;
  userId: string;
  body: string;
  createdAt: number;
}

export interface PluginGuide {
  id: string;
  pluginId: string;
  userId: string;
  title: string;
  body: string;
  createdAt: number;
}

export interface PluginClipPost {
  id: string;
  pluginId: string;
  userId: string;
  title: string;
  createdAt: number;
  storagePath?: string;
}

export type PostKind = "note" | "guide" | "clip" | "sound" | "ranking";

export type PayoutKind = "venmo" | "cashapp" | "other";

export interface PayoutMethod {
  id: string;
  kind: PayoutKind;
  label: string;
  /** What they typed: a handle, cashtag, link, or address. */
  detail: string;
}

export interface Vote {
  postId: string;
  kind: PostKind;
  authorId: string;
  voterId: string;
  createdAt: number;
}

export interface FeedItem {
  id: string;
  userId: string;
  pluginId: string;
  category: Category;
  rank: number;
  timestamp: number;
}

export const CATEGORY_LABEL: Record<Category, string> = {
  eq: "EQ",
  compressor: "Compressor",
  reverb: "Reverb",
  delay: "Delay",
  saturation: "Saturation",
  limiter: "Limiter",
  utility: "Utility",
  other: "Other",
};

export const PRICE_LABEL: Record<PriceType, string> = {
  free: "Free",
  paid: "Paid",
  free_tier: "Free tier",
};

export const DAW_LABEL: Record<Daw, string> = {
  logic: "Logic",
  ableton: "Ableton",
  protools: "Pro Tools",
  vst: "VST",
  au: "AU",
  all: "All DAWs",
};

export function blankRankings(): Record<Category, RankEntry[]> {
  return {
    eq: [],
    compressor: [],
    reverb: [],
    delay: [],
    saturation: [],
    limiter: [],
    utility: [],
    other: [],
  };
}

export function isCategory(value: string): value is Category {
  return (CATEGORIES as readonly string[]).includes(value);
}

export function pluginLines(plugin: Plugin): string[] {
  if (plugin.summary?.trim()) {
    return plugin.summary
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(0, 4);
  }
  const kind = CATEGORY_LABEL[plugin.category].toLowerCase();
  return [
    `${plugin.name} is a ${kind} from ${plugin.maker}.`,
    "Added by hand, so there is no researched note yet.",
    "Rank it against the plugins you already trust here.",
    "What it is good at is whatever you reach for it to do.",
  ];
}
