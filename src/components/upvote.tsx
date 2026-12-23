import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { gasPointsForKind, localDay, superFireId } from "@/lib/social";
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

function TealFlame({ lit, pop }: { lit: boolean; pop: number }) {
  return (
    <span
      key={pop}
      aria-hidden
      className={cn("inline-block text-lg leading-none", lit ? "" : "opacity-40", pop > 0 && "flame-pop")}
      style={{ filter: lit ? "hue-rotate(130deg) saturate(1.5)" : "grayscale(1)" }}
    >
      🔥
    </span>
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
  const superFire = useParty((state) => state.superFire);
  const author = partyUserId(authorId);
  const stored = votes.filter((vote) => vote.postId === postId);
  const hasSelf = stored.some((vote) => vote.voterId === author);
  const weight = gasPointsForKind(kind);
  const count = stored.reduce((sum, vote) => sum + gasPointsForKind(vote.kind), 0) + (hasSelf ? 0 : weight);
  const mine = stored.some((vote) => vote.voterId === me);
  const own = Boolean(account) && me === author;
  const supers = votes.filter((vote) => vote.postId === superFireId(postId));
  const superCount = supers.length;
  const superHere = supers.some((vote) => vote.voterId === me);
  const today = localDay(Date.now());
  const usedToday = votes.some(
    (vote) => vote.voterId === me && vote.postId.startsWith("super:") && localDay(vote.createdAt) === today,
  );
  const [pop, setPop] = useState(0);
  const [superPop, setSuperPop] = useState(0);

  const gas = () => {
    toggleVote(postId, kind, author);
    setPop((value) => value + 1);
  };

  const launch = () => {
    if (own || usedToday) return;
    superFire(postId, author);
    setSuperPop((value) => value + 1);
  };

  if (!account) {
    return (
      <div className="flex shrink-0 items-center gap-1.5">
        <Link
          to="/sign-in"
          aria-label="Sign in to gas this up"
          className="press inline-flex h-9 items-center gap-1.5 border-2 border-line bg-bg px-2.5 text-sm font-bold text-fg"
        >
          <FlameCount lit={false} count={count} pop={0} />
        </Link>
        <Link
          to="/sign-in"
          aria-label="Sign in to super fire"
          title="Super fire is once a day. They get 10 gas. You get 2."
          className="press inline-flex h-12 w-12 flex-col items-center justify-center border-2 border-[#5ed0e6]/50 bg-bg text-[#5ed0e6]"
        >
          <TealFlame lit={false} pop={0} />
        </Link>
      </div>
    );
  }

  const superLabel = own
    ? "You can't super fire your own contribution"
    : superHere
      ? "You super fired this"
      : usedToday
        ? "You already used today's super fire"
        : "Super fire. Once a day. They get 10 gas. You get 2.";

  return (
    <div className="flex shrink-0 flex-col items-end gap-1">
      <div className="flex items-center gap-1.5">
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
        <button
          type="button"
          disabled={own || (usedToday && !superHere)}
          onClick={launch}
          title={superLabel}
          aria-pressed={superHere}
          aria-label={superLabel}
          className={cn(
            "press inline-flex h-12 w-12 flex-col items-center justify-center gap-0.5 border-2 bg-bg text-[10px] font-bold leading-none",
            superHere ? "border-[#5ed0e6] bg-[#5ed0e6]/15" : "border-[#5ed0e6]/45",
            (own || (usedToday && !superHere)) && "cursor-not-allowed opacity-50",
          )}
        >
          <TealFlame lit={superHere || !usedToday} pop={superPop} />
          <span className={cn("tabular-nums", superHere ? "text-[#5ed0e6]" : "text-muted")}>{superCount}</span>
        </button>
      </div>
      {own ? (
        <p className="max-w-44 text-right text-[11px] leading-snug text-muted">
          You can't gas up your own contribution.
        </p>
      ) : null}
    </div>
  );
}
