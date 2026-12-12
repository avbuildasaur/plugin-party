import { useState } from "react";
import { createFileRoute, Navigate } from "@tanstack/react-router";
import { Shell } from "@/components/shell";
import { Avatar, GhostButton, PrimaryButton, TextInput } from "@/components/ui";
import { formatMatch, matchScore, totalRanked } from "@/lib/social";
import { currentUser, useParty } from "@/lib/store";
import { useSupabaseAuth } from "@/lib/supabase-auth";

export const Route = createFileRoute("/friends")({
  component: FriendsPage,
});

function FriendsPage() {
  const user = useParty(currentUser);
  const users = useParty((state) => state.users);
  const addFriend = useParty((state) => state.addFriend);
  const removeFriend = useParty((state) => state.removeFriend);
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const { user: account, loading } = useSupabaseAuth();
  if (loading) return null;
  if (!account) return <Navigate to="/browse" replace />;
  const friends = user.friends
    .map((id) => users.find((person) => person.id === id))
    .filter((person): person is NonNullable<typeof person> => Boolean(person));

  function submit() {
    const result = addFriend(email);
    if (!result.ok) {
      setMessage(result.error);
      return;
    }
    setEmail("");
    setMessage("Added. Their rankings are on your feed now.");
  }

  return (
    <Shell>
      <div className="mx-auto max-w-3xl">
        <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted">{user.name}</p>
        <h1 className="font-display text-4xl font-bold tracking-tight">Friends</h1>
        <p className="mt-2 max-w-xl text-sm text-muted">
          Four producers share this browser. Switch who you are in the corner, or add one back by email.
        </p>

        <form
          className="mt-6 flex flex-col gap-2 sm:flex-row"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <TextInput
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="alexis@plugin.party"
            aria-label="Friend email"
          />
          <PrimaryButton type="submit" className="shrink-0">
            Add friend
          </PrimaryButton>
        </form>
        <p className="mt-2 text-sm text-muted">
          {message || "Try ankit@plugin.party or alexis@plugin.party."}
        </p>

        <ul className="mt-6 flex flex-col gap-2">
          {friends.length === 0 && <li className="text-sm text-muted">No friends yet. Add one by email.</li>}
          {friends.map((friend) => {
            const score = matchScore(user, friend);
            return (
              <li
                key={friend.id}
                className="flex items-center gap-3 border-2 border-line bg-surface px-4 py-3"
              >
                <Avatar name={friend.name} hot={friend.id === "alexis"} />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{friend.name}</p>
                  <p className="truncate text-sm text-muted">
                    {friend.email} · {totalRanked(friend)} ranked · {formatMatch(score)}
                  </p>
                </div>
                <GhostButton type="button" className="h-10 px-3" onClick={() => removeFriend(friend.id)}>
                  Remove
                </GhostButton>
              </li>
            );
          })}
        </ul>
      </div>
    </Shell>
  );
}
