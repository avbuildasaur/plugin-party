import { createFileRoute, Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { Shell } from "@/components/shell";
import { Avatar, GhostButton, MakerLink, PluginArt, PluginBlurb, PluginMeta, PrimaryButton, ScoreMeter } from "@/components/ui";
import { explainRanking } from "@/lib/ranking";
import { communityElo, findStanding, formatElo, formatMatch, matchScore, rankers } from "@/lib/social";
import { currentUser, useParty } from "@/lib/store";
import { useSupabaseAuth } from "@/lib/supabase-auth";
import { rememberReturn } from "@/lib/return-to";
import { CATEGORY_LABEL } from "@/lib/types";
import { PluginSounds } from "@/components/plugin-sounds";

export const Route = createFileRoute("/plugin/$pluginId")({
  component: PluginPage,
});

function PluginPage() {
  const { pluginId } = Route.useParams();
  const highlight = useRouterState({ select: (state) => state.location.hash }).replace(/^#/, "");
  const navigate = useNavigate();
  const plugins = useParty((state) => state.plugins);
  const users = useParty((state) => state.users);
  const user = useParty(currentUser);
  const { user: account } = useSupabaseAuth();
  const setActiveCategory = useParty((state) => state.setActiveCategory);
  const toggleFollowPlugin = useParty((state) => state.toggleFollowPlugin);
  const following = (user.followedPlugins ?? []).includes(pluginId);
  const plugin = plugins.find((item) => item.id === pluginId);

  if (!plugin) {
    return (
      <Shell>
        <p className="text-sm text-muted">That plugin isn't in the catalog.</p>
        <Link to="/plugins" className="mt-3 inline-block text-sm font-semibold text-lime">
          Back to the board
        </Link>
      </Shell>
    );
  }

  const standing = findStanding(user, plugins, plugin.id);
  const average = communityElo(users, plugin.id, plugin.category);
  const count = rankers(users, plugin.id, plugin.category);
  const names = new Map(plugins.map((item) => [item.id, item.name]));
  const friends = user.friends
    .map((id) => users.find((person) => person.id === id))
    .filter((person): person is NonNullable<typeof person> => Boolean(person));

  return (
    <Shell>
      <div className="mx-auto max-w-3xl">
        <Link to={account ? "/" : "/browse"} className="text-sm font-medium text-muted hover:text-fg">
          {account ? "Back to board" : "Back to browse"}
        </Link>
        <p className="mt-4 text-xs font-medium uppercase tracking-[0.16em] text-violet">
          {CATEGORY_LABEL[plugin.category]}
        </p>
        <div className="mt-3 flex flex-col gap-4 sm:flex-row sm:items-start">
          <PluginArt plugin={plugin} rank={account ? (standing?.rank ?? null) : null} className="aspect-video w-full sm:w-72" />
          <div className="min-w-0 flex-1">
            <h1 className="break-words font-display text-3xl font-bold tracking-tight sm:text-4xl">{plugin.name}</h1>
            <p className="mt-1 text-lg text-muted">{plugin.maker}</p>
            <MakerLink plugin={plugin} className="mt-2" />
            <div className="mt-3">
              <PluginMeta category={plugin.category} priceType={plugin.priceType} daw={plugin.daw} />
            </div>
          </div>
        </div>
        <PluginBlurb plugin={plugin} className="mt-4 text-base leading-relaxed" />

        {account ? (
        <section className="mt-6 border-2 border-line bg-surface p-5">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted">Your rank</p>
              <p className="font-display text-5xl font-bold tabular-nums text-lime">
                {standing ? `#${standing.rank}` : "—"}
              </p>
            </div>
            <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
              <GhostButton type="button" className="w-full sm:w-auto" onClick={() => toggleFollowPlugin(plugin.id)}>
                {following ? "Following" : "Follow plugin"}
              </GhostButton>
              <PrimaryButton
                type="button"
                className="w-full sm:w-auto"
                onClick={() => {
                  setActiveCategory(plugin.category);
                  void navigate({ to: "/rank/$pluginId", params: { pluginId: plugin.id } });
                }}
              >
                {standing ? "Re-rank" : "Add to profile"}
              </PrimaryButton>
            </div>
          </div>
          {standing && (user.rankings[plugin.category]?.length ?? 0) >= 4 && standing.rank <= 3 ? (
            <>
              <div className="mt-4">
                <ScoreMeter elo={standing.elo} />
              </div>
              <p className="mt-3 text-sm text-muted">
                {explainRanking(standing.ranking, (id) => names.get(id) ?? "a plugin")}
              </p>
            </>
          ) : standing ? (
            <p className="mt-3 text-sm text-muted">
              {explainRanking(standing.ranking, (id) => names.get(id) ?? "a plugin")}
            </p>
          ) : (
            <p className="mt-3 text-sm text-muted">You haven't placed this one yet.</p>
          )}
        </section>
        ) : (
          <p className="mt-6 text-sm text-muted">
            Sign in to rank this and keep a board.{" "}
            <Link to="/sign-in" onClick={() => rememberReturn()} className="font-semibold text-lime underline decoration-2 underline-offset-4">
              Sign in
            </Link>
          </p>
        )}

        {count >= 5 ? (
        <section className="mt-3 border-2 border-line bg-surface p-5">
          <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted">Community average</p>
          <p className="mt-1 font-display text-4xl font-bold tabular-nums text-tan">
            {average == null ? "—" : formatElo(average)}
          </p>
          <p className="text-sm text-muted">
            {`Across ${count} producers.`}
          </p>
          {average != null && (
            <div className="mt-3">
              <ScoreMeter elo={average} />
            </div>
          )}
        </section>
        ) : null}

        <PluginSounds pluginId={plugin.id} pluginName={plugin.name} category={plugin.category} highlight={highlight} />

        {account ? (
        <section className="mt-6">
          <h2 className="font-display text-2xl font-bold">Friends</h2>
          <ul className="mt-3 flex flex-col gap-2">
            {friends.map((friend) => {
              const theirs = findStanding(friend, plugins, plugin.id);
              const score = matchScore(user, friend);
              return (
                <li key={friend.id} className="border-2 border-line bg-surface px-4 py-3">
                  <div className="flex items-center gap-3">
                    <Avatar name={friend.name} src={friend.avatarUrl} seed={friend.id} />
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">{friend.name}</p>
                      <p className="text-sm text-muted">{formatMatch(score)} between {user.name} and {friend.name}</p>
                    </div>
                    <div className="text-right">
                      {theirs ? (
                        <>
                          <p className="font-display text-xl font-bold tabular-nums text-lime">#{theirs.rank}</p>
                          <p className="text-xs tabular-nums text-muted">{formatElo(theirs.elo)}</p>
                        </>
                      ) : (
                        <p className="text-sm text-muted">Unranked</p>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
        ) : null}
      </div>
    </Shell>
  );
}
