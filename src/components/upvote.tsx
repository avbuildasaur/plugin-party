import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { gasPointsForKind } from "@/lib/social";
import { useParty } from "@/lib/store";
import { useSupabaseAuth } from "@/lib/supabase-auth";
import type { PostKind } from "@/lib/types";
import { cn } from "./ui";

function partyUserId(id: string): string {
  return id.startsWith("dev-") ? id.slice(4) : id;
}

function FlameCount({ lit, count, pop }: { lit: boolean; count: number; pop: number }) {
  const bump = pop > 0;
  return (
    <>
      <span
        key={`flame-${pop}`}
        aria-hidden
        className={cn("inline-block text-lg leading-none", lit ? "" : "opacity-40 grayscale", bump && "flame-pop")}
      >
        🔥
      </span>
      <span key={`count-${pop}`} className={cn("tabular-nums", bump && "count-bump")}>
        {count}
      </span>
    </>
  );
}

export function UpvoteButton({
  postId,
  kind,
  authorId,
}: {
  postId: string;
  kind: PostKind;
  authorId: string;
}) {
  const { user: account } = useSupabaseAuth();
  const votes = useParty((state) => state.votes ?? []);
  const me = useParty((state) => state.currentUserId);
  const toggleVote = useParty((state) => state.toggleVote);
  const author = partyUserId(authorId);
  const stored = votes.filter((vote) => vote.postId === postId);
  const hasSelf = stored.some((vote) => vote.voterId === author);
  const weight = gasPointsForKind(kind);
  const count =
    stored.reduce((sum, vote) => sum + gasPointsForKind(vote.kind), 0) + (hasSelf ? 0 : weight);
  const mine = stored.some((vote) => vote.voterId === me);
  const own = Boolean(account) && me === author;
  const [pop, setPop] = useState(0);

  const gas = () => {
    toggleVote(postId, kind, author);
    setPop((value) => value + 1);
  };

  if (!account) {
    return (
      <Link
        to="/sign-in"
        aria-label="Sign in to gas this up"
        className="press inline-flex h-9 shrink-0 items-center gap-1.5 border-2 border-line bg-bg px-2.5 text-sm font-bold text-fg"
      >
        <FlameCount lit={false} count={count} pop={0} />
      </Link>
    );
  }

  return (
    <div className="flex shrink-0 flex-col items-end gap-1">
      <button
        type="button"
        disabled={own}
        onClick={gas}
        className={cn(
          "press inline-flex h-9 items-center gap-1.5 border-2 px-2.5 text-sm font-bold transition-[background-color,border-color] duration-150",
          mine ? "border-lime bg-lime/20 text-fg" : "border-line bg-bg text-fg",
          own && "cursor-not-allowed opacity-70",
        )}
        aria-pressed={mine}
        aria-label={own ? "You can't gas up your own contribution" : mine ? "Remove gas up" : "Gas up"}
      >
        <FlameCount lit={mine} count={count} pop={pop} />
      </button>
      {own ? (
        <p className="max-w-44 text-right text-[11px] leading-snug text-muted">
          You can't gas up your own contribution.
        </p>
      ) : null}
    </div>
  );
}
