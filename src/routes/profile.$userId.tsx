import { createFileRoute, Link } from "@tanstack/react-router";
import { Shell } from "@/components/shell";
import { Avatar } from "@/components/ui";
import { useParty } from "@/lib/store";
import { totalRanked } from "@/lib/social";

export const Route = createFileRoute("/profile/$userId")({
  component: ProfilePage,
});

function ProfilePage() {
  const { userId } = Route.useParams();
  const users = useParty((state) => state.users);
  const plugins = useParty((state) => state.plugins);
  const votes = useParty((state) => state.votes ?? []);
  const person = users.find((user) => user.id === userId);
  const points = person ? votes.filter((vote) => vote.authorId === person.id).length : 0;

  const name =
    person?.name ??
    (userId === "dev-ankit" ? "Ankit" : userId === "dev-alexis" ? "Alexis" : userId);

  return (
    <Shell>
      <div className="mx-auto max-w-3xl">
        <Link to="/" className="text-sm font-medium text-muted hover:text-fg">
          Back to board
        </Link>
        <div className="mt-6 flex items-center gap-4">
          <Avatar name={name} />
          <div>
            <h1 className="font-display text-4xl font-bold">{name}</h1>
            <p className="text-sm text-muted">{person?.email ?? "Producer"}</p>
          </div>
        </div>
        {person ? (
          <p className="mt-4 text-sm text-muted">
            {points} {points === 1 ? "point" : "points"} from upvotes · {totalRanked(person)} plugins ranked
          </p>
        ) : (
          <p className="mt-4 text-sm text-muted">This producer hasn't ranked in the local catalog yet.</p>
        )}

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
