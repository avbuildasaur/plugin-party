import { createFileRoute, Link } from "@tanstack/react-router";
import { Shell } from "@/components/shell";
import { Avatar } from "@/components/ui";
import { contributorPoints, totalRanked } from "@/lib/social";
import { useParty } from "@/lib/store";

export const Route = createFileRoute("/profile/$userId")({
  component: ProfilePage,
});

function ProfilePage() {
  const { userId } = Route.useParams();
  const users = useParty((state) => state.users);
  const plugins = useParty((state) => state.plugins);
  const votes = useParty((state) => state.votes ?? []);
  const notes = useParty((state) => state.pluginNotes ?? []);
  const guides = useParty((state) => state.pluginGuides ?? []);
  const clips = useParty((state) => state.pluginClips ?? []);
  const currentUserId = useParty((state) => state.currentUserId);
  const setBehindTheScenes = useParty((state) => state.setBehindTheScenes);
  const person = users.find((user) => user.id === userId);
  const posts = [
    ...notes.map((item) => ({ ...item, kind: "note" as const })),
    ...guides.map((item) => ({ ...item, kind: "guide" as const })),
    ...clips.map((item) => ({ ...item, kind: "clip" as const })),
  ];
  const points = person ? contributorPoints(person, votes, posts, "all", Date.now()) : 0;
  const mine = person?.id === currentUserId;

  const name =
    person?.name ??
    (userId === "dev-ankit" ? "Ankit" : userId === "dev-alexis" ? "Alexis" : userId);

  return (
    <Shell>
      <div className="mx-auto max-w-3xl">
        <Link to="/" className="text-sm font-medium text-muted hover:text-fg">
          Back to contributions
        </Link>
        <div className="mt-6 flex items-center gap-4">
          <Avatar name={name} />
          <div>
            <h1 className="font-display text-4xl font-bold">{name}</h1>
            <p className="text-sm text-muted">{person?.email ?? "Producer"}</p>
          </div>
        </div>
        {person ? (
          person.behindTheScenes ? (
            <p className="mt-4 text-sm text-muted">
              {mine
                ? "You're contributing behind the scenes. Gas points stay off this profile and off the public boards."
                : "Contributing behind the scenes."}
            </p>
          ) : (
            <p className="mt-4 text-sm text-muted">
              {points} {points === 1 ? "gas point" : "gas points"} · {totalRanked(person)} plugins ranked
            </p>
          )
        ) : (
          <p className="mt-4 text-sm text-muted">This producer hasn't ranked in the local catalog yet.</p>
        )}
        {mine && person ? (
          <label className="mt-4 flex items-start gap-3 border-2 border-line bg-surface px-4 py-3 text-sm">
            <input
              type="checkbox"
              checked={Boolean(person.behindTheScenes)}
              onChange={(event) => setBehindTheScenes(event.target.checked)}
              className="mt-0.5 h-4 w-4 accent-lime"
            />
            <span>
              <span className="font-semibold">Stay behind the scenes</span>
              <span className="mt-1 block text-muted">
                Keep contributing without showing gas points here, and stay off the contributor and streak boards.
              </span>
            </span>
          </label>
        ) : null}

        {person && (person.followedPlugins ?? []).length > 0 && (
          <section className="mt-8">
            <h2 className="font-display text-2xl font-bold">Following</h2>
            <ul className="mt-3 flex flex-col gap-2">
              {(person.followedPlugins ?? []).map((id) => {
                const plugin = plugins.find((entry) => entry.id === id);
                if (!plugin) return null;
                return (
                  <li key={id} className="border-2 border-line bg-surface px-4 py-3">
                    <Link to="/plugin/$pluginId" params={{ pluginId: plugin.id }} className="font-semibold text-lime">
                      {plugin.name}
                    </Link>
                    <p className="text-xs text-muted">{plugin.maker}</p>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </div>
    </Shell>
  );
}
