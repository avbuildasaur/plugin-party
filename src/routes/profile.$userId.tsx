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
  const person = users.find((user) => user.id === userId);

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
          <p className="mt-4 text-sm text-muted">{totalRanked(person)} plugins ranked</p>
        ) : (
          <p className="mt-4 text-sm text-muted">This producer hasn't ranked in the local catalog yet.</p>
        )}
      </div>
    </Shell>
  );
}
