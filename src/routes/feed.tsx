import { useEffect, useState, type ReactNode } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Shell } from "@/components/shell";
import { Avatar, cn } from "@/components/ui";
import { formatStamp, friendFeed, leaderboard } from "@/lib/social";
import { currentUser, useParty } from "@/lib/store";
import { supabase } from "@/lib/supabase";
import { isMockAccount } from "@/lib/mock-accounts";
import { useSupabaseAuth } from "@/lib/supabase-auth";
import { CATEGORIES, CATEGORY_LABEL } from "@/lib/types";

export const Route = createFileRoute("/feed")({
  component: FeedPage,
});

type SoundRow = {
  id: string;
  user_id: string;
  title: string | null;
  created_at: string;
  sound_plugins: { plugin_id: string }[] | null;
};

type Activity =
  | {
      kind: "rank";
      id: string;
      timestamp: number;
      userId: string;
      pluginId: string;
      category: string;
      rank: number;
    }
  | {
      kind: "sound";
      id: string;
      soundId: string;
      timestamp: number;
      userId: string;
      title: string;
      pluginIds: string[];
      reason: "friend" | "follow" | "contributor";
    }
  | {
      kind: "note";
      id: string;
      timestamp: number;
      userId: string;
      pluginId: string;
      body: string;
    }
  | {
      kind: "guide";
      id: string;
      timestamp: number;
      userId: string;
      pluginId: string;
      title: string;
      body: string;
    }
  | {
      kind: "clip";
      id: string;
      timestamp: number;
      userId: string;
      pluginId: string;
      title: string;
    };

function PostLink({ item, className, children }: { item: Activity; className?: string; children: ReactNode }) {
  const box = cn("block border-2 border-line bg-surface px-4 py-3 hover:border-tan", className);
  if (item.kind === "rank") {
    return (
      <Link to="/profile/$userId" params={{ userId: item.userId }} hash={`post-rank-${item.pluginId}`} className={box}>
        {children}
      </Link>
    );
  }
  if (item.kind === "sound") {
    const pluginId = item.pluginIds[0];
    if (!pluginId) return <div className={box}>{children}</div>;
    return (
      <Link to="/plugin/$pluginId" params={{ pluginId }} hash={`post-sound-${item.soundId}`} className={box}>
        {children}
      </Link>
    );
  }
  return (
    <Link to="/plugin/$pluginId" params={{ pluginId: item.pluginId }} hash={`post-${item.kind}-${item.id}`} className={box}>
      {children}
    </Link>
  );
}

function partyId(id: string): string {
  return id.startsWith("dev-") ? id.slice(4) : id;
}

function FeedPage() {
  const user = useParty(currentUser);
  const users = useParty((state) => state.users);
  const plugins = useParty((state) => state.plugins);
  const feed = useParty((state) => state.feed);
  const notes = useParty((state) => state.pluginNotes ?? []);
  const guides = useParty((state) => state.pluginGuides ?? []);
  const clips = useParty((state) => state.pluginClips ?? []);
  const { user: account, loading } = useSupabaseAuth();
  const votes = useParty((state) => state.votes ?? []);
  const rankingItems = friendFeed(feed, user);
  const [sounds, setSounds] = useState<SoundRow[]>([]);

  useEffect(() => {
    let cancelled = false;
    supabase
      .from("sounds")
      .select("id, user_id, title, created_at, sound_plugins(plugin_id)")
      .order("created_at", { ascending: false })
      .limit(40)
      .then(({ data }) => {
        if (!cancelled) setSounds(((data as SoundRow[]) ?? []).filter((row) => !isMockAccount(row.user_id)));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const friendIds = new Set(user.friends);
  const followed = new Set(user.followedPlugins ?? []);
  const publicFeed = !account;
  const topIds = publicFeed
    ? new Set(
        leaderboard(
          users,
          votes,
          [
            ...notes.map((post) => ({ ...post, kind: "note" as const })),
            ...guides.map((post) => ({ ...post, kind: "guide" as const })),
            ...clips.map((post) => ({ ...post, kind: "clip" as const })),
          ],
          { period: "all", now: Date.now() },
        )
          .filter((row) => row.count > 0)
          .map((row) => row.user.id),
      )
    : null;

  const visible = (userId: string, pluginId: string) =>
    topIds ? topIds.has(userId) : friendIds.has(userId) || followed.has(pluginId);

  const guestRanks: Activity[] = topIds
    ? users.flatMap((person) =>
        topIds.has(person.id)
          ? CATEGORIES.flatMap((category) =>
              person.rankings[category].map(
                (entry, index): Activity => ({
                  kind: "rank",
                  id: `feed-${person.id}-${entry.pluginId}`,
                  timestamp: entry.rankedAt,
                  userId: person.id,
                  pluginId: entry.pluginId,
                  category,
                  rank: index + 1,
                }),
              ),
            )
          : [],
      )
    : [];

  const activities: Activity[] = [
    ...(topIds
      ? guestRanks
      : rankingItems.map(
          (item): Activity => ({
            kind: "rank",
            id: item.id,
            timestamp: item.timestamp,
            userId: item.userId,
            pluginId: item.pluginId,
            category: item.category,
            rank: item.rank,
          }),
        )),
    ...notes.flatMap((item): Activity[] =>
      visible(item.userId, item.pluginId)
        ? [{ kind: "note", id: item.id, timestamp: item.createdAt, userId: item.userId, pluginId: item.pluginId, body: item.body }]
        : [],
    ),
    ...guides.flatMap((item): Activity[] =>
      visible(item.userId, item.pluginId)
        ? [
            {
              kind: "guide",
              id: item.id,
              timestamp: item.createdAt,
              userId: item.userId,
              pluginId: item.pluginId,
              title: item.title,
              body: item.body,
            },
          ]
        : [],
    ),
    ...clips.flatMap((item): Activity[] =>
      visible(item.userId, item.pluginId)
        ? [{ kind: "clip", id: item.id, timestamp: item.createdAt, userId: item.userId, pluginId: item.pluginId, title: item.title }]
        : [],
    ),
    ...sounds.flatMap((sound): Activity[] => {
      const actorId = partyId(sound.user_id);
      const pluginIds = (sound.sound_plugins ?? []).map((row) => row.plugin_id);
      const isFriend = friendIds.has(actorId);
      const followedHit = pluginIds.some((id) => followed.has(id));
      const fromTop = Boolean(topIds?.has(actorId));
      if (!fromTop && !isFriend && !followedHit) return [];
      const reason = fromTop ? "contributor" : isFriend ? "friend" : "follow";
      return [
        {
          kind: "sound",
          id: `sound-${sound.id}-${reason}`,
          soundId: sound.id,
          timestamp: new Date(sound.created_at).getTime(),
          userId: actorId,
          title: sound.title || "Untitled",
          pluginIds,
          reason,
        },
      ];
    }),
  ].sort((a, b) => b.timestamp - a.timestamp);
  const shown = topIds ? activities.slice(0, 40) : activities;

  if (loading) return null;

  return (
    <Shell>
      <div className="mx-auto max-w-3xl">
        <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted">{publicFeed ? "Top contributors" : "Friends"}</p>
        <h1 className="font-display text-4xl font-bold tracking-tight">Feed</h1>
        <p className="mt-2 text-sm text-muted">
          {publicFeed
            ? "Latest rankings, notes, guides, clips, and sounds from the people at the top of the board."
            : "Rankings, notes, guides, and clips from friends, plus sounds on plugins you follow."}
        </p>

        {shown.length === 0 ? (
          <p className="mt-8 text-sm text-muted">
            {publicFeed
              ? "Nothing from the top contributors yet."
              : "Nothing yet. Rank a plugin, follow one, or have a friend post a note, guide, or clip."}
          </p>
        ) : (
          <ol className="mt-6 flex flex-col gap-2">
            {shown.map((item) => {
              const actor = users.find((person) => person.id === item.userId);
              const name = actor?.name ?? item.userId;
              if (item.kind === "rank") {
                const plugin = plugins.find((entry) => entry.id === item.pluginId);
                const pluginName = plugin?.name ?? "a plugin";
                const category = CATEGORY_LABEL[item.category as keyof typeof CATEGORY_LABEL] ?? item.category;
                return (
                  <li key={item.id}>
                    <PostLink item={item}>
                      <div className="flex items-start gap-3">
                        <Avatar name={name} src={actor?.avatarUrl} seed={actor?.id ?? item.userId} />
                        <div className="min-w-0">
                          <p className="text-sm leading-6">
                            <span className="font-semibold">{name}</span> ranked{" "}
                            <span className="font-semibold text-lime">{pluginName}</span>{" "}
                            <span className="font-semibold tabular-nums">#{item.rank}</span> in {category}.
                          </p>
                          <p className="text-xs text-muted">{formatStamp(item.timestamp)}</p>
                        </div>
                      </div>
                    </PostLink>
                  </li>
                );
              }

              if (item.kind === "note" || item.kind === "guide" || item.kind === "clip") {
                const plugin = plugins.find((entry) => entry.id === item.pluginId);
                const pluginName = plugin?.name ?? "a plugin";
                const verb = item.kind === "note" ? "wrote a note on" : item.kind === "guide" ? "published a guide for" : "posted a clip of";
                return (
                  <li key={item.id}>
                    <PostLink item={item}>
                      <div className="flex items-start gap-3">
                        <Avatar name={name} src={actor?.avatarUrl} seed={actor?.id ?? item.userId} />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm leading-6">
                            <span className="font-semibold">{name}</span> {verb}{" "}
                            <span className="font-semibold text-lime">{pluginName}</span>.
                          </p>
                          {item.kind === "guide" ? (
                            <p className="mt-1 font-display text-xl font-bold tracking-tight">{item.title}</p>
                          ) : null}
                          {item.kind === "clip" ? <p className="mt-1 text-sm text-tan">{item.title}</p> : null}
                          {item.kind !== "clip" ? (
                            <p className="mt-2 line-clamp-6 whitespace-pre-wrap text-sm leading-relaxed text-fg">{item.body}</p>
                          ) : null}
                          <p className="mt-2 text-xs text-muted">{formatStamp(item.timestamp)}</p>
                        </div>
                      </div>
                    </PostLink>
                  </li>
                );
              }

              const tagged = item.pluginIds
                .map((id) => plugins.find((entry) => entry.id === id))
                .filter((plugin): plugin is NonNullable<typeof plugin> => Boolean(plugin));
              const headline =
                item.reason === "follow"
                  ? "A plugin you follow was tagged in a new sound"
                  : `${name} uploaded a sound`;
              return (
                <li key={item.id}>
                  <PostLink item={item} className="border-tan/60">
                    <div className="flex items-start gap-3">
                      <Avatar name={name} src={actor?.avatarUrl} seed={actor?.id ?? item.userId} />
                      <div className="min-w-0">
                        <p className="text-sm leading-6">
                          <span className="font-semibold">{headline}</span>
                          {item.reason === "follow" ? ` by ${name}` : ""}. <span className="text-tan">{item.title}</span>
                          {tagged.length > 0 && (
                            <>
                              {" "}
                              using {tagged.map((plugin) => plugin.name).join(", ")}
                            </>
                          )}
                          .
                        </p>
                        <p className="text-xs text-muted">
                          {item.reason === "friend" ? "Friend upload" : item.reason === "follow" ? "Followed plugin" : "Top contributor"} · {formatStamp(item.timestamp)}
                        </p>
                      </div>
                    </div>
                  </PostLink>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </Shell>
  );
}
