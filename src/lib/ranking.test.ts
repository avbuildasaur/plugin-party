import assert from "node:assert/strict";
import test from "node:test";
import {
  applyElo,
  commitInsertion,
  explainRanking,
  insertionIndex,
  touchStreak,
} from "./ranking.ts";
import { filterCatalog, matchScore } from "./social.ts";
import type { RankEntry, User } from "./types.ts";
import { blankRankings } from "./types.ts";

function entry(pluginId: string, elo: number): RankEntry {
  return { pluginId, elo, rankedAt: 1, comparisons: [] };
}

function user(id: string, rankings: Partial<User["rankings"]>): User {
  return {
    id,
    name: id,
    email: `${id}@plugin.party`,
    friends: [],
    streak: { current: 0, longest: 0, lastDate: null },
    rankings: { ...blankRankings(), ...rankings },
  };
}

test("binary insertion sends an undefeated plugin to rank 1", () => {
  const { index, comparisons } = insertionIndex(5, () => true);
  assert.equal(index, 0);
  assert.ok(comparisons.length <= 3);
});

test("binary insertion sends a plugin that loses every duel to the bottom", () => {
  const { index } = insertionIndex(5, () => false);
  assert.equal(index, 5);
});

test("elo moves toward the winner", () => {
  const next = applyElo(1500, 1500, true);
  assert.ok(next.a > 1500);
  assert.ok(next.b < 1500);
});

test("commit keeps the insertion slot and a descending score", () => {
  const order = [entry("a", 1600), entry("b", 1500), entry("c", 1400)];
  const next = commitInsertion(
    order,
    "d",
    0,
    [
      { opponentId: "b", won: true },
      { opponentId: "a", won: true },
    ],
    10,
  );
  assert.equal(next[0].pluginId, "d");
  assert.equal(next[0].comparisons.length, 2);
  const champion = next.find((entry) => entry.pluginId === "a");
  assert.ok(champion?.comparisons.some((comparison) => comparison.opponentId === "d" && !comparison.won));
  for (let i = 1; i < next.length; i += 1) {
    assert.ok(next[i - 1].elo > next[i].elo, `${next[i - 1].elo} should beat ${next[i].elo}`);
  }
});

test("explain names wins and losses from the audit trail", () => {
  const text = explainRanking(
    {
      pluginId: "room",
      elo: 1600,
      rankedAt: 1,
      comparisons: [
        { opponentId: "ir1", won: true, timestamp: 1 },
        { opponentId: "shimmer", won: false, timestamp: 2 },
      ],
    },
    (id) => (id === "ir1" ? "Voxengo IR-1" : "Valhalla Shimmer"),
  );
  assert.match(text, /Beat Voxengo IR-1/);
  assert.match(text, /Lost to Valhalla Shimmer/);
});

test("streak grows on the next day and does not double-count today", () => {
  const start = new Date(2026, 11, 9, 12).getTime();
  const day = touchStreak({ current: 3, longest: 3, lastDate: "2026-12-08" }, start);
  assert.equal(day.current, 4);
  assert.equal(day.longest, 4);
  const again = touchStreak(day, start + 60_000);
  assert.equal(again.current, 4);
  const gap = touchStreak(day, new Date(2026, 11, 12, 12).getTime());
  assert.equal(gap.current, 1);
});

test("match score is the share of agreed plugin pairs", () => {
  const dave = user("dave", {
    reverb: [entry("shimmer", 10), entry("ir1", 9)],
    eq: [entry("pro-q3", 10), entry("nova", 9)],
  });
  const sarah = user("sarah", {
    reverb: [entry("ir1", 10), entry("shimmer", 9)],
    eq: [entry("pro-q3", 10), entry("nova", 9)],
  });
  const score = matchScore(dave, sarah);
  assert.equal(score, 0.5);
});

test("catalog filter matches name, price, and daw", () => {
  const plugins = [
    {
      id: "a",
      name: "Valhalla Room",
      maker: "Valhalla DSP",
      category: "reverb" as const,
      priceType: "paid" as const,
      daw: "all" as const,
    },
    {
      id: "b",
      name: "TDR Nova",
      maker: "Tokyo Dawn Records",
      category: "eq" as const,
      priceType: "free" as const,
      daw: "vst" as const,
    },
  ];
  const found = filterCatalog(plugins, {
    text: "valhalla",
    category: "all",
    price: "paid",
    daw: "logic",
  });
  assert.deepEqual(
    found.map((plugin) => plugin.id),
    ["a"],
  );
});
