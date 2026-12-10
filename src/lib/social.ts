import type {
  Category,
  Daw,
  FeedItem,
  Period,
  Plugin,
  PriceFilter,
  PriceType,
  RankEntry,
  User,
} from "./types";
import { CATEGORIES } from "./types";
import { formatFireScore } from "./ranking";

const WEEK = 7 * 24 * 60 * 60 * 1000;
const MONTH = 30 * 24 * 60 * 60 * 1000;

export interface Standing {
  plugin: Plugin;
  elo: number;
  rank: number;
  ranking: RankEntry;
}

export function priceVisible(price: PriceType, filter: PriceFilter): boolean {
  if (filter === "all") return true;
  if (filter === "free") return price === "free" || price === "free_tier";
  return price === "paid" || price === "free_tier";
}

export function standings(
  user: User,
  plugins: Plugin[],
  category: Category,
  filter: PriceFilter = "all",
): Standing[] {
  const byId = new Map(plugins.map((plugin) => [plugin.id, plugin]));
  const rows: Standing[] = [];
  user.rankings[category].forEach((ranking, index) => {
    const plugin = byId.get(ranking.pluginId);
    if (!plugin) return;
    if (!priceVisible(plugin.priceType, filter)) return;
    rows.push({ plugin, elo: ranking.elo, rank: index + 1, ranking });
  });
  return rows;
}

export function findStanding(
  user: User,
  plugins: Plugin[],
  pluginId: string,
): (Standing & { category: Category }) | null {
  for (const category of CATEGORIES) {
    const row = standings(user, plugins, category).find((item) => item.plugin.id === pluginId);
    if (row) return { ...row, category };
  }
  return null;
}

export function communityElo(users: User[], pluginId: string, category: Category): number | null {
  const scores: number[] = [];
  for (const user of users) {
    const ranking = user.rankings[category].find((entry) => entry.pluginId === pluginId);
    if (ranking) scores.push(ranking.elo);
  }
  if (scores.length === 0) return null;
  return scores.reduce((sum, score) => sum + score, 0) / scores.length;
}

export function rankers(users: User[], pluginId: string, category: Category): number {
  return users.filter((user) =>
    user.rankings[category].some((entry) => entry.pluginId === pluginId),
  ).length;
}

/**
 * Share of pairwise orderings that agree, within each category.
 * Null when the two people share fewer than two plugins in every category.
 */
export function matchScore(a: User, b: User): number | null {
  let agree = 0;
  let pairs = 0;
  for (const category of CATEGORIES) {
    const orderA = new Map(a.rankings[category].map((entry, index) => [entry.pluginId, index]));
    const shared = b.rankings[category]
      .map((entry) => entry.pluginId)
      .filter((id) => orderA.has(id));
    for (let i = 0; i < shared.length; i += 1) {
      for (let j = i + 1; j < shared.length; j += 1) {
        const left = shared[i];
        const right = shared[j];
        const aPref = (orderA.get(left) ?? 0) < (orderA.get(right) ?? 0);
        const bIndexLeft = b.rankings[category].findIndex((entry) => entry.pluginId === left);
        const bIndexRight = b.rankings[category].findIndex((entry) => entry.pluginId === right);
        const bPref = bIndexLeft < bIndexRight;
        pairs += 1;
        if (aPref === bPref) agree += 1;
      }
    }
  }
  if (pairs === 0) return null;
  return agree / pairs;
}

export function friendFeed(feed: FeedItem[], user: User, limit = 50): FeedItem[] {
  const ids = new Set(user.friends);
  return feed.filter((item) => ids.has(item.userId)).slice(0, limit);
}

export interface BoardRow {
  user: User;
  count: number;
}

export function leaderboard(
  users: User[],
  options: { category: Category | "all"; period: Period; now: number },
): BoardRow[] {
  const cutoff =
    options.period === "week"
      ? options.now - WEEK
      : options.period === "month"
        ? options.now - MONTH
        : 0;
  const categories = options.category === "all" ? CATEGORIES : [options.category];
  const rows = users.map((user) => {
    let count = 0;
    for (const category of categories) {
      for (const ranking of user.rankings[category]) {
        if (ranking.rankedAt >= cutoff) count += 1;
      }
    }
    return { user, count };
  });
  rows.sort((a, b) => b.count - a.count || a.user.name.localeCompare(b.user.name));
  return rows.slice(0, 20);
}

export function totalRanked(user: User): number {
  return CATEGORIES.reduce((sum, category) => sum + user.rankings[category].length, 0);
}

export interface CatalogQuery {
  text: string;
  category: Category | "all";
  price: PriceFilter;
  daw: Daw | "any";
}

export function filterCatalog(plugins: Plugin[], query: CatalogQuery): Plugin[] {
  const text = query.text.trim().toLowerCase();
  return plugins.filter((plugin) => {
    if (query.category !== "all" && plugin.category !== query.category) return false;
    if (!priceVisible(plugin.priceType, query.price)) return false;
    if (query.daw !== "any" && plugin.daw !== "all" && plugin.daw !== query.daw) return false;
    if (text && !`${plugin.name} ${plugin.maker}`.toLowerCase().includes(text)) return false;
    return true;
  });
}

export function formatStamp(ts: number): string {
  const date = new Date(ts);
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${months[date.getUTCMonth()]} ${date.getUTCDate()}`;
}

export function formatElo(elo: number): string {
  return formatFireScore(elo);
}

export function formatMatch(score: number | null): string {
  if (score == null) return "Not enough overlap";
  return `${Math.round(score * 100)}% taste match`;
}
