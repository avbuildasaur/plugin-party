import type { RankEntry, Streak } from "./types.ts";

/**
 * Binary insertion + Elo.
 *
 * Each new (or re-ranked) plugin is placed by pairwise comparisons against the
 * current best-to-worst list — about log2(n) questions, not n. Every answer is
 * stored. Elo (K=32) moves both scores. The new plugin is then seated in the
 * gap its answers earned, so rank #1 stays the highest score without flattening
 * everyone else. The audit trail can explain it ("Beat X. Lost to Y.").
 */
export const ELO_K = 32;
export const ELO_BASE = 1500;

export function expectedScore(a: number, b: number): number {
  return 1 / (1 + 10 ** ((b - a) / 400));
}

export function applyElo(a: number, b: number, aWins: boolean): { a: number; b: number } {
  const ea = expectedScore(a, b);
  const eb = expectedScore(b, a);
  const sa = aWins ? 1 : 0;
  return {
    a: a + ELO_K * (sa - ea),
    b: b + ELO_K * (1 - sa - eb),
  };
}

/** How many comparisons binary insertion needs in the worst case. */
export function maxComparisons(opponentCount: number): number {
  if (opponentCount <= 0) return 0;
  return Math.ceil(Math.log2(opponentCount + 1));
}

/**
 * Interactive binary insertion step.
 * `high` is exclusive. Returns the opponent index to show, or null when done.
 */
export function nextOpponent(low: number, high: number): number | null {
  if (low >= high) return null;
  return Math.floor((low + high) / 2);
}

export function insertionIndex(
  count: number,
  beats: (opponentIndex: number) => boolean,
): { index: number; comparisons: number[] } {
  let low = 0;
  let high = count;
  const comparisons: number[] = [];
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    comparisons.push(mid);
    if (beats(mid)) high = mid;
    else low = mid + 1;
  }
  return { index: low, comparisons };
}

function cloneEntry(entry: RankEntry): RankEntry {
  return {
    ...entry,
    comparisons: entry.comparisons.map((c) => ({ ...c })),
  };
}

/** Keep the inserted plugin's score inside its new slot without crushing neighbors. */
export function seatInOrder(list: RankEntry[], pluginId: string): void {
  const index = list.findIndex((entry) => entry.pluginId === pluginId);
  if (index < 0) return;
  const above = index > 0 ? list[index - 1].elo : null;
  const below = index < list.length - 1 ? list[index + 1].elo : null;
  let elo = list[index].elo;
  if (above == null && below != null) elo = Math.max(elo, below + 24);
  else if (below == null && above != null) elo = Math.min(elo, above - 24);
  else if (above != null && below != null) {
    const low = below + 1;
    const high = above - 1;
    elo = low <= high ? Math.min(high, Math.max(low, elo)) : (above + below) / 2;
  }
  list[index].elo = Math.round(elo);
  for (let i = 1; i < list.length; i += 1) {
    if (list[i].elo >= list[i - 1].elo) list[i].elo = list[i - 1].elo - 1;
  }
}

export function commitInsertion(
  order: RankEntry[],
  pluginId: string,
  insertionIndexValue: number,
  comparisons: { opponentId: string; won: boolean }[],
  now: number,
  previous?: RankEntry,
): RankEntry[] {
  const arranged = order
    .filter((entry) => entry.pluginId !== pluginId)
    .map(cloneEntry);
  let elo = previous?.elo ?? ELO_BASE;
  const recorded = comparisons.map((comparison) => {
    const opponent = arranged.find((entry) => entry.pluginId === comparison.opponentId);
    if (opponent) {
      const next = applyElo(elo, opponent.elo, comparison.won);
      elo = next.a;
      opponent.elo = next.b;
      opponent.comparisons.push({
        opponentId: pluginId,
        won: !comparison.won,
        timestamp: now,
      });
    }
    return {
      opponentId: comparison.opponentId,
      won: comparison.won,
      timestamp: now,
    };
  });

  const candidate: RankEntry = {
    pluginId,
    elo,
    rankedAt: now,
    comparisons: [...(previous ? cloneEntry(previous).comparisons : []), ...recorded],
  };
  const index = Math.max(0, Math.min(insertionIndexValue, arranged.length));
  arranged.splice(index, 0, candidate);
  seatInOrder(arranged, pluginId);
  return arranged;
}

function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(", ")}, and ${names[names.length - 1]}`;
}

export function explainRanking(entry: RankEntry, nameOf: (id: string) => string): string {
  if (entry.comparisons.length === 0) {
    return "First in this category — nothing to compare yet.";
  }
  const latest = new Map<string, boolean>();
  for (let i = entry.comparisons.length - 1; i >= 0; i -= 1) {
    const comparison = entry.comparisons[i];
    if (!latest.has(comparison.opponentId)) latest.set(comparison.opponentId, comparison.won);
  }
  const wins: string[] = [];
  const losses: string[] = [];
  for (const [id, won] of latest) {
    const bucket = won ? wins : losses;
    if (bucket.length < 4) bucket.push(nameOf(id));
  }
  const parts: string[] = [];
  if (wins.length) parts.push(`Beat ${joinNames(wins)}`);
  if (losses.length) parts.push(`Lost to ${joinNames(losses)}`);
  return `${parts.join(". ")}.`;
}

export function localISODate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function shiftISODate(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(y, (m ?? 1) - 1, d ?? 1));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function touchStreak(streak: Streak, now: number): Streak {
  const today = localISODate(new Date(now));
  if (streak.lastDate === today) return streak;
  const yesterdayDate = new Date(now);
  yesterdayDate.setDate(yesterdayDate.getDate() - 1);
  const yesterday = localISODate(yesterdayDate);
  const current = streak.lastDate === yesterday ? streak.current + 1 : 1;
  return {
    current,
    longest: Math.max(streak.longest, current),
    lastDate: today,
  };
}

/** Raw Elo as a 0–10 fire score. 100 Elo is one fire, 700 is zero, 1700 and above is 10. */
export function fireScore(elo: number): number {
  if (!Number.isFinite(elo)) return 0;
  const score = (elo - 700) / 100;
  return Math.min(10, Math.max(0, score));
}

export function formatFireScore(elo: number): string {
  return fireScore(elo).toFixed(1);
}

export function eloPercent(elo: number): number {
  const pct = ((elo - 1300) / 500) * 100;
  return Math.max(8, Math.min(100, Math.round(pct)));
}
