import { useEffect, useState } from "react";
import { createFileRoute, Navigate } from "@tanstack/react-router";
import { Shell } from "@/components/shell";
import { Avatar, GhostButton, PrimaryButton, TextInput } from "@/components/ui";
import { formatMatch, matchScore, totalRanked } from "@/lib/social";
import { currentUser, useParty } from "@/lib/store";
import { supabase } from "@/lib/supabase";
import { useSupabaseAuth } from "@/lib/supabase-auth";

export const Route = createFileRoute("/friends")({
  component: FriendsPage,
});

function FriendsPage() {
  const user = useParty(currentUser);
  const users = useParty((state) => state.users);
  const addFriend = useParty((state) => state.addFriend);
  const removeFriend = useParty((state) => state.removeFriend);
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState("");
  const [results, setResults] = useState<Array<{ id: string; name: string }>>([]);
  const { user: account, loading } = useSupabaseAuth();

  useEffect(() => {
    const needle = query.trim();
    if (needle.length < 2) {
      setResults([]);
      return;
    }
    let cancel = false;
    const timer = window.setTimeout(() => {
      void supabase.rpc("search_profiles", { query: needle }).then(({ data }) => {
        if (cancel) return;
        const rows = (data ?? []) as Array<{ id: string; name: string }>;
        setResults(rows);
      });
    }, 180);
    return () => {
      cancel = true;
      window.clearTimeout(timer);
    };
  }, [query]);

  if (loading) return null;
  if (!account) return <Navigate to="/browse" replace />;
  const friends = user.friends
    .map((id) => users.find((person) => person.id === id))
    .filter((person): person is NonNullable<typeof person> => Boolean(person));

  function add(id: string) {
    const result = addFriend(id);
    if (!result.ok) {
      setMessage(result.error);
      return;
    }
    setQuery("");
    setMessage("Added. Their rankings are on your feed now.");
  }

  return (
    <Shell>
      <div className="mx-auto max-w-3xl">
        <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted">{user.name}</p>
        <h1 className="font-display text-4xl font-bold tracking-tight">Friends</h1>
        <p className="mt-2 max-w-xl text-sm text-muted">
          Search the username or email of anyone with a Plugin Party account. Their rankings show up in your feed.
        </p>

        <form
          className="mt-6"
          onSubmit={(event) => {
            event.preventDefault();
            const only = results.length === 1 ? results[0] : null;
            if (only) add(only.id);
            else setMessage(results.length === 0 ? "No Plugin Party account matches that." : "Pick one from the list.");
          }}
        >
          <TextInput
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setMessage("");
            }}
            placeholder="Username or email"
            aria-label="Find a friend"
          />
        </form>
        {results.length > 0 ? (
          <ul className="mt-3 flex flex-col gap-2">
            {results.map((person) => {
              const already = user.friends.includes(person.id);
              return (
                <li key={person.id} className="flex items-center gap-3 border-2 border-line bg-bg px-3 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">
                      {person.name}
                      {results.filter((item) => item.name.trim().toLowerCase() === person.name.trim().toLowerCase()).length > 1
                        ? ` · ${person.id.slice(0, 4)}`
                        : ""}
                    </p>
                  </div>
                  <PrimaryButton type="button" className="h-10 shrink-0 px-3" disabled={already} onClick={() => add(person.id)}>
                    {already ? "Friends" : "Add"}
                  </PrimaryButton>
                </li>
              );
            })}
          </ul>
        ) : null}
        <p className="mt-2 text-sm text-muted">{message || "Type at least two letters."}</p>

        <ul className="mt-6 flex flex-col gap-2">
          {friends.length === 0 && <li className="text-sm text-muted">No friends yet.</li>}
          {friends.map((friend) => {
            const score = matchScore(user, friend);
            return (
              <li
                key={friend.id}
                className="flex items-center gap-3 border-2 border-line bg-surface px-4 py-3"
              >
                <Avatar name={friend.name} src={friend.avatarUrl} seed={friend.id} />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{friend.name}</p>
                  <p className="truncate text-sm text-muted">
                    {totalRanked(friend)} ranked · {formatMatch(score)}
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
