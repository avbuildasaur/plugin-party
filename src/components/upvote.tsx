import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { encodePostTarget, pushNotices } from "@/lib/notifications";
import { gasPointsForKind, localDay, superFireId } from "@/lib/social";
import { useParty } from "@/lib/store";
import { useSupabaseAuth } from "@/lib/supabase-auth";
import { rememberReturn } from "@/lib/return-to";
import type { PostKind } from "@/lib/types";
import { cn } from "./ui";

const FIRE_INTRO = "plugin-party-fire-intro";

function partyUserId(id: string): string {
  return id.startsWith("dev-") ? id.slice(4) : id;
}

function seenFireIntro(): boolean {
  try {
    return localStorage.getItem(FIRE_INTRO) === "1";
  } catch {
    return true;
  }
}

function FlameCount({ lit, count, pop, teal }: { lit: boolean; count: number; pop: number; teal?: boolean }) {
  const bump = pop > 0;
  return (
    <>
      <span
        key={`flame-${pop}`}
        aria-hidden
        className={cn("inline-block text-lg leading-none", lit ? "" : "opacity-40", !teal && !lit && "grayscale", bump && "flame-pop")}
        style={teal ? { filter: lit ? "hue-rotate(130deg) saturate(1.5)" : "grayscale(1)" } : undefined}
      >
        🔥
      </span>
      <span key={`count-${pop}`} className={cn("tabular-nums", bump && "count-bump")}>
        {count}
      </span>
    </>
  );
}

const flameButton =
  "press inline-flex h-10 items-center justify-center gap-1.5 border-2 px-2.5 text-sm font-bold leading-none transition-[background-color,border-color] duration-150";

function FireIntro({ onClose }: { onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-bg/80 px-4" role="dialog" aria-labelledby="fire-intro-title">
      <div className="relative w-full max-w-md border-2 border-line bg-surface p-5">
        <button
          type="button"
          aria-label="Close"
          onClick={onClose}
          className="absolute right-3 top-3 grid h-8 w-8 place-items-center border-2 border-line text-lg font-bold leading-none text-fg hover:border-lime"
        >
          ×
        </button>
        <h2 id="fire-intro-title" className="pr-10 font-display text-3xl font-bold">
          Gas and super fire
        </h2>
        <p className="mt-3 text-sm leading-relaxed text-muted">
          The orange flame is gas up. It marks someone else's note, guide, clip, or sound as helpful. You can't gas up your own post.
        </p>
        <p className="mt-3 text-sm leading-relaxed text-muted">
          The teal flame is a super fire. You get one a day, for the best thing you saw. They get 10 gas. You get 2 for using it.
        </p>
      </div>
    </div>
  );
}

export function UpvoteButton({
  postId,
  kind,
  authorId,
  pluginId,
}: {
  postId: string;
  kind: PostKind;
  authorId: string;
  pluginId: string;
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
  const [intro, setIntro] = useState(false);

  const explain = () => {
    if (!seenFireIntro()) setIntro(true);
  };

  const dismissIntro = () => {
    try {
      localStorage.setItem(FIRE_INTRO, "1");
    } catch {
      // The popup can still close if storage is blocked.
    }
    setIntro(false);
  };

  const gas = () => {
    if (own) return;
    const adding = !mine;
    toggleVote(postId, kind, author);
    if (adding && account) {
      void pushNotices([
        { userId: author, actorId: account.id, kind: "gas", targetId: encodePostTarget(kind, pluginId, postId) },
      ]);
    }
    setPop((value) => value + 1);
    explain();
  };

  const launch = () => {
    if (own || usedToday) return;
    superFire(postId, author);
    if (account) {
      void pushNotices([
        { userId: author, actorId: account.id, kind: "super_fire", targetId: encodePostTarget(kind, pluginId, postId) },
      ]);
    }
    setSuperPop((value) => value + 1);
    explain();
  };

  const superCopy = "One a day, for the best thing you saw. They get 10 gas. You get 2.";

  if (!account) {
    return (
      <div className="flex shrink-0 items-center gap-1.5">
        <Link to="/sign-in" onClick={() => rememberReturn()} aria-label="Sign in to gas this up" className={cn(flameButton, "border-line bg-bg text-fg")}>
          <FlameCount lit={false} count={count} pop={0} />
        </Link>
        <Link to="/sign-in" onClick={() => rememberReturn()} aria-label="Sign in to super fire" className={cn(flameButton, "border-line bg-bg text-fg")}>
          <FlameCount lit={false} count={superCount} pop={0} teal />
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
        : superCopy;

  return (
    <div className="flex shrink-0 flex-col items-end gap-1">
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={own}
          onClick={gas}
          className={cn(
            flameButton,
            mine ? "border-lime bg-lime/20 text-fg" : "border-line bg-bg text-fg",
            own && "cursor-not-allowed opacity-70",
          )}
          aria-pressed={mine}
          aria-label={own ? "You can't gas up your own contribution" : mine ? "Remove gas up" : "Gas up"}
        >
          <FlameCount lit={mine} count={count} pop={pop} />
        </button>
        <span className="group relative">
          <button
            type="button"
            disabled={own || (usedToday && !superHere)}
            onClick={launch}
            aria-pressed={superHere}
            aria-label={superLabel}
            className={cn(
              flameButton,
              superHere ? "border-[#5ed0e6] bg-[#5ed0e6]/15 text-fg" : "border-line bg-bg text-fg",
              (own || (usedToday && !superHere)) && "cursor-not-allowed opacity-50",
            )}
          >
            <FlameCount lit={superHere || !usedToday} count={superCount} pop={superPop} teal />
          </button>
          <span
            role="tooltip"
            className="pointer-events-none absolute bottom-full right-0 z-20 mb-2 hidden w-52 border-2 border-line bg-surface px-3 py-2 text-left text-xs font-medium leading-snug text-fg group-hover:block group-focus-within:block"
          >
            {superCopy}
          </span>
        </span>
      </div>
      {own ? (
        <p className="max-w-44 text-right text-[11px] leading-snug text-muted">
          You can't gas up your own contribution.
        </p>
      ) : null}
      {intro ? <FireIntro onClose={dismissIntro} /> : null}
    </div>
  );
}
