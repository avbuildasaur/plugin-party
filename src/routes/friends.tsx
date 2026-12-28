import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link, Navigate } from "@tanstack/react-router";
import { Shell, AccountLinks } from "@/components/shell";
import { Avatar, GhostButton, TextInput } from "@/components/ui";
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
  const localMatches = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return [];
    return users
      .filter((person) => person.id !== user.id && person.name.toLowerCase().includes(needle))
      .slice(0, 8)
      .map((person) => ({ id: person.id, name: person.name }));
  }, [query, users, user.id]);
  const matches = useMemo(() => {
    const seen = new Set<string>();
    const rows: Array<{ id: string; name: string }> = [];
    for (const person of [...localMatches, ...results]) {
      if (seen.has(person.id) || person.id === user.id) continue;
      seen.add(person.id);
      rows.push(person);
    }
    return rows.slice(0, 8);
  }, [localMatches, results, user.id]);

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
        <AccountLinks />
        <p className="mt-2 max-w-xl text-sm text-muted">
          Search the username or email of anyone with a Plugin Party account. Their rankings show up in your feed.
        </p>

        <form
          className="relative mt-6"
          onSubmit={(event) => {
            event.preventDefault();
            const only = matches.length === 1 ? matches[0] : null;
            if (only) add(only.id);
            else setMessage(matches.length === 0 ? "No Plugin Party account matches that." : "Pick one from the list.");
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
            aria-expanded={query.trim().length > 0}
            aria-controls="friend-matches"
          />
          {query.trim() ? (
            <ul id="friend-matches" className="absolute z-20 mt-1 max-h-64 w-full overflow-y-auto border-2 border-line bg-surface">
              {matches.length === 0 ? (
                <li className="px-3 py-2 text-sm text-muted">No usernames match.</li>
              ) : (
                matches.map((person) => {
                  const already = user.friends.includes(person.id);
                  return (
                    <li key={person.id} className="flex items-center justify-between gap-3 px-3 py-2">
                      <Link
                        to="/profile/$userId"
                        params={{ userId: person.id }}
                        className="min-w-0 truncate font-semibold hover:text-lime"
                      >
                        {person.name}
                      </Link>
                      <button
                        type="button"
                        disabled={already}
                        onClick={() => add(person.id)}
                        className="shrink-0 text-xs font-semibold text-muted hover:text-fg disabled:hover:text-muted"
                      >
                        {already ? "Friends" : "Add"}
                      </button>
                    </li>
                  );
                })
              )}
            </ul>
          ) : null}
        </form>
        <p className="mt-2 text-sm text-muted">{message || "Type a username. Matches show up as you go."}</p>

        <ul className="mt-6 flex flex-col gap-2">
          {friends.length === 0 && <li className="text-sm text-muted">No friends yet.</li>}
          {friends.map((friend) => {
            const score = matchScore(user, friend);
            return (
              <li key={friend.id} className="flex items-center gap-3 border-2 border-line bg-surface px-4 py-3">
                <Link
                  to="/profile/$userId"
                  params={{ userId: friend.id }}
                  className="flex min-w-0 flex-1 items-center gap-3 hover:text-lime"
                >
                  <Avatar name={friend.name} src={friend.avatarUrl} seed={friend.id} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{friend.name}</p>
                    <p className="truncate text-sm text-muted">
                      {totalRanked(friend)} ranked · {formatMatch(score)}
                    </p>
                  </div>
                </Link>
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
