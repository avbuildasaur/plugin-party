import { createFileRoute, Link } from "@tanstack/react-router";
import { Shell } from "@/components/shell";
import { Avatar } from "@/components/ui";
import { formatStamp, friendFeed } from "@/lib/social";
import { currentUser, useParty } from "@/lib/store";
import { CATEGORY_LABEL } from "@/lib/types";

export const Route = createFileRoute("/feed")({
  component: FeedPage,
});

function FeedPage() {
  const user = useParty(currentUser);
  const users = useParty((state) => state.users);
  const plugins = useParty((state) => state.plugins);
  const feed = useParty((state) => state.feed);
  const items = friendFeed(feed, user);

  return (
    <Shell>
      <div className="mx-auto max-w-3xl">
        <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted">Friends</p>
        <h1 className="font-display text-4xl font-bold tracking-tight">Feed</h1>
        <p className="mt-2 text-sm text-muted">The last 50 rankings from people {user.name} is friends with.</p>

        {items.length === 0 ? (
          <p className="mt-8 text-sm text-muted">
            Nothing yet. Rank a plugin as someone else, then switch back — their placement shows up here.
          </p>
        ) : (
          <ol className="mt-6 flex flex-col gap-2">
            {items.map((item) => {
              const actor = users.find((person) => person.id === item.userId);
              const plugin = plugins.find((entry) => entry.id === item.pluginId);
              const name = actor?.name ?? "Someone";
              const pluginName = plugin?.name ?? "a plugin";
              const category = CATEGORY_LABEL[item.category];
              return (
                <li key={item.id} className="border-2 border-line bg-surface px-4 py-3">
                  <div className="flex items-start gap-3">
                    <Avatar name={name} />
                    <div className="min-w-0">
                      <p className="text-sm leading-6">
                        <span className="font-semibold">{name}</span> ranked{" "}
                        {plugin ? (
                          <Link
                            to="/plugin/$pluginId"
                            params={{ pluginId: plugin.id }}
                            className="font-semibold text-lime"
                          >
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
            })}
          </ol>
        )}
      </div>
    </Shell>
  );
}
