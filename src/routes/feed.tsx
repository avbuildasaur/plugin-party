import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Shell } from "@/components/shell";
import { Avatar } from "@/components/ui";
import { formatStamp, friendFeed } from "@/lib/social";
import { currentUser, useParty } from "@/lib/store";
import { supabase } from "@/lib/supabase";
import { CATEGORY_LABEL } from "@/lib/types";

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
      timestamp: number;
      userId: string;
      title: string;
      pluginIds: string[];
      reason: "friend" | "follow";
    };

function partyId(id: string): string {
  return id.startsWith("dev-") ? id.slice(4) : id;
}

function FeedPage() {
  const user = useParty(currentUser);
  const users = useParty((state) => state.users);
  const plugins = useParty((state) => state.plugins);
  const feed = useParty((state) => state.feed);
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
        if (!cancelled) setSounds((data as SoundRow[]) ?? []);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const friendIds = new Set(user.friends);
  const followed = new Set(user.followedPlugins ?? []);

  const activities: Activity[] = [
    ...rankingItems.map(
      (item): Activity => ({
        kind: "rank",
        id: item.id,
        timestamp: item.timestamp,
        userId: item.userId,
        pluginId: item.pluginId,
        category: item.category,
        rank: item.rank,
      }),
    ),
    ...sounds.flatMap((sound): Activity[] => {
      const actorId = partyId(sound.user_id);
      const pluginIds = (sound.sound_plugins ?? []).map((row) => row.plugin_id);
      const isFriend = friendIds.has(actorId);
      const followedHit = pluginIds.some((id) => followed.has(id));
      if (!isFriend && !followedHit) return [];
      return [
        {
          kind: "sound",
          id: `sound-${sound.id}-${isFriend ? "friend" : "follow"}`,
          timestamp: new Date(sound.created_at).getTime(),
          userId: actorId,
          title: sound.title || "Untitled",
          pluginIds,
          reason: isFriend ? "friend" : "follow",
        },
      ];
    }),
  ].sort((a, b) => b.timestamp - a.timestamp);

  return (
    <Shell>
      <div className="mx-auto w-full max-w-5xl">
        <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted">Friends</p>
        <h1 className="font-display text-4xl font-bold tracking-tight">Feed</h1>
        <p className="mt-2 text-sm text-muted">
          Rankings, new sounds from friends, and sounds that tag plugins you follow.
        </p>

        {activities.length === 0 ? (
          <p className="mt-8 text-sm text-muted">
            Nothing yet. Rank a plugin, follow one, or have a friend upload a sound.
          </p>
        ) : (
          <ol className="mt-6 flex flex-col gap-2">
            {activities.map((item) => {
              const actor = users.find((person) => person.id === item.userId);
              const name = actor?.name ?? item.userId;
              if (item.kind === "rank") {
                const plugin = plugins.find((entry) => entry.id === item.pluginId);
                const pluginName = plugin?.name ?? "a plugin";
                const category = CATEGORY_LABEL[item.category as keyof typeof CATEGORY_LABEL] ?? item.category;
                return (
                  <li key={item.id} className="border-2 border-line bg-surface px-4 py-3">
                    <div className="flex items-start gap-3">
                      <Avatar name={name} />
                      <div className="min-w-0">
                        <p className="text-sm leading-6">
                          <span className="font-semibold">{name}</span> ranked{" "}
                          {plugin ? (
                            <Link to="/plugin/$pluginId" params={{ pluginId: plugin.id }} className="font-semibold text-lime">
                              {pluginName}
                            </Link>
                          ) : (
                            pluginName
                          )}{" "}
                          <span className="font-semibold tabular-nums">#{item.rank}</span> in {category}.
                        </p>
                        <p className="text-xs text-muted">{formatStamp(item.timestamp)}</p>
                      </div>
                    </div>
                  </li>
                );
              }

              const tagged = item.pluginIds
                .map((id) => plugins.find((entry) => entry.id === id))
                .filter(Boolean);
              const headline =
                item.reason === "friend"
                  ? `${name} uploaded a sound`
                  : `A plugin you follow was tagged in a new sound`;
              return (
                <li key={item.id} className="border-2 border-tan/60 bg-surface px-4 py-3">
                  <div className="flex items-start gap-3">
                    <Avatar name={name} />
                    <div className="min-w-0">
                      <p className="text-sm leading-6">
                        <span className="font-semibold">{headline}</span>
                        {item.reason === "follow" ? ` by ${name}` : ""}.{" "}
                        <span className="text-tan">{item.title}</span>
                        {tagged.length > 0 && (
                          <>
                            {" "}
                            using{" "}
                            {tagged.map((plugin, index) => (
                              <span key={plugin!.id}>
                                {index > 0 ? ", " : ""}
                                <Link
                                  to="/plugin/$pluginId"
                                  params={{ pluginId: plugin!.id }}
                                  className="font-semibold text-lime"
                                >
                                  {plugin!.name}
                                </Link>
                              </span>
                            ))}
                          </>
                        )}
                        .
                      </p>
                      <p className="text-xs text-muted">
                        {item.reason === "friend" ? "Friend upload" : "Followed plugin"} · {formatStamp(item.timestamp)}
                      </p>
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </Shell>
  );
}
