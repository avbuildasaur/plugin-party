import type {
  Category,
  Daw,
  FeedItem,
  Period,
  Plugin,
  PluginClipPost,
  PluginGuide,
  PluginNote,
  PriceFilter,
  PriceType,
  RankEntry,
  User,
  Vote,
} from "./types.ts";
import { CATEGORIES } from "./types.ts";
import { formatFireScore } from "./ranking.ts";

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

export function rankingVoteId(userId: string, pluginId: string): string {
  return `ranking-${userId}-${pluginId}`;
}

/** Guides are worth more than a note, clip, sound, or ranking. */
export const GAS_POINTS: Record<Vote["kind"], number> = {
  note: 1,
  guide: 3,
  clip: 1,
  sound: 1,
  ranking: 1,
};

/** Stored on the gas table as post_id prefixes so they fit the existing kind check. */
export const SUPER_FIRE_POINTS = 10;
export const SUPER_FIRE_CAST_POINTS = 2;

export function superFireId(postId: string): string {
  return `super:${postId}`;
}

export function superCastId(postId: string): string {
  return `supercast:${postId}`;
}

export function localDay(timestamp: number): string {
  const date = new Date(timestamp);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

export function gasPointsForKind(kind: Vote["kind"] | string | undefined): number {
  if (!kind) return 1;
  return GAS_POINTS[kind as Vote["kind"]] ?? 1;
}

export const JOB_GAS_POINTS = 5;
export const SONG_GAS_POINTS = 5;

export function gasPointsForVote(vote: { kind?: string; postId?: string }): number {
  if (vote.postId?.startsWith("super:")) return SUPER_FIRE_POINTS;
  if (vote.postId?.startsWith("supercast:")) return SUPER_FIRE_CAST_POINTS;
  if (vote.postId?.startsWith("jobpost:") || vote.postId?.startsWith("jobaccept:")) return JOB_GAS_POINTS;
  if (vote.postId?.startsWith("sotd:")) return SONG_GAS_POINTS;
  return gasPointsForKind(vote.kind);
}

export function contributorPoints(
  user: User,
  votes: Vote[],
  posts: { id: string; userId: string; createdAt: number; kind?: Vote["kind"] }[],
  period: Period,
  now: number,
): number {
  const cutoff = period === "week" ? now - WEEK : period === "month" ? now - MONTH : 0;
  const inPeriod = (timestamp: number) => timestamp >= cutoff;
  const votePoints = votes
    .filter((vote) => vote.authorId === user.id && inPeriod(vote.createdAt))
    .reduce((sum, vote) => sum + gasPointsForVote(vote), 0);
  const missingSelf = posts
    .filter(
      (post) =>
        post.userId === user.id &&
        inPeriod(post.createdAt) &&
        !votes.some((vote) => vote.postId === post.id && vote.voterId === user.id),
    )
    .reduce((sum, post) => sum + gasPointsForKind(post.kind), 0);
  const rankings = CATEGORIES.flatMap((category) => user.rankings[category]);
  const missingRanking = rankings.filter(
    (entry) =>
      inPeriod(entry.rankedAt) &&
      !votes.some((vote) => vote.postId === rankingVoteId(user.id, entry.pluginId)),
  ).length;
  return votePoints + missingSelf + missingRanking;
}

export function leaderboard(
  users: User[],
  votes: Vote[],
  posts: { id: string; userId: string; createdAt: number; kind?: Vote["kind"] }[],
  options: { period: Period; now: number },
): BoardRow[] {
  const rows = users
    .filter((user) => !user.behindTheScenes)
    .map((user) => ({
      user,
      count: contributorPoints(user, votes, posts, options.period, options.now),
    }));
  rows.sort((a, b) => b.count - a.count || a.user.name.localeCompare(b.user.name));
  return rows.slice(0, 10);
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
