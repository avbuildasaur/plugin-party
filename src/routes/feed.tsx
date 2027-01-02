import { useEffect, useState, type ReactNode } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Shell } from "@/components/shell";
import { SongDayForm, SongDayPost } from "@/components/song-day";
import { TipButton } from "@/components/tip-button";
import { Avatar, cn } from "@/components/ui";
import { formatStamp } from "@/lib/social";
import { useParty } from "@/lib/store";
import { formatBounty, useJobBoard, type BoardJob } from "@/lib/job-board";
import { JobAsk, JobSound, formatJobDue } from "@/components/job-board";
import type { SongDay } from "@/lib/song-day";
import { supabase } from "@/lib/supabase";
import { isMockAccount } from "@/lib/mock-accounts";
import { isRealProfile } from "@/lib/remote";
import { useSupabaseAuth } from "@/lib/supabase-auth";
import { CATEGORY_LABEL } from "@/lib/types";

export const Route = createFileRoute("/feed")({
  component: FeedPage,
});

type SoundRow = {
  id: string;
  user_id: string;
  title: string | null;
  created_at: string;
  sound_plugins: { plugin_id: string }[] | null;
};

type Activity =
  | {
      kind: "rank";
      id: string;
      timestamp: number;
      userId: string;
      pluginId: string;
      category: string;
      rank: number;
    }
  | {
      kind: "sound";
      id: string;
      soundId: string;
      timestamp: number;
      userId: string;
      title: string;
      pluginIds: string[];
      reason: "friend" | "follow" | "contributor";
    }
  | {
      kind: "note";
      id: string;
      timestamp: number;
      userId: string;
      pluginId: string;
      body: string;
    }
  | {
      kind: "guide";
      id: string;
      timestamp: number;
      userId: string;
      pluginId: string;
      title: string;
      body: string;
    }
  | {
      kind: "clip";
      id: string;
      timestamp: number;
      userId: string;
      pluginId: string;
      title: string;
    }
  | {
      kind: "job";
      id: string;
      timestamp: number;
      userId: string;
      job: BoardJob;
    }
  | {
      kind: "song";
      id: string;
      timestamp: number;
      userId: string;
      song: SongDay;
    };

function PostLink({ item, className, children }: { item: Activity; className?: string; children: ReactNode }) {
  const box = cn("block w-full min-w-0 border-2 border-line bg-surface px-4 py-3 hover:border-tan", className);
  if (item.kind === "rank") {
    return (
      <Link to="/profile/$userId" params={{ userId: item.userId }} hash={`post-rank-${item.pluginId}`} className={box}>
        {children}
      </Link>
    );
  }
  if (item.kind === "sound") {
    const pluginId = item.pluginIds[0];
    if (!pluginId) return <div className={box}>{children}</div>;
    return (
      <Link to="/plugin/$pluginId" params={{ pluginId }} hash={`post-sound-${item.soundId}`} className={box}>
        {children}
      </Link>
    );
  }
  if (item.kind === "job") {
    return (
      <Link to="/jobs" className={box}>
        {children}
      </Link>
    );
  }
  if (item.kind === "song") {
    return <div className={box}>{children}</div>;
  }
  return (
    <Link to="/plugin/$pluginId" params={{ pluginId: item.pluginId }} hash={`post-${item.kind}-${item.id}`} className={box}>
      {children}
    </Link>
  );
}

function partyId(id: string): string {
  return id.startsWith("dev-") ? id.slice(4) : id;
}

export function ActivityFeed({ mode, userId }: { mode: "town" | "mine"; userId: string }) {
  const users = useParty((state) => state.users);
  const plugins = useParty((state) => state.plugins);
  const feed = useParty((state) => state.feed);
  const notes = useParty((state) => state.pluginNotes ?? []);
  const guides = useParty((state) => state.pluginGuides ?? []);
  const clips = useParty((state) => state.pluginClips ?? []);
  const songDays = useParty((state) => state.songDays ?? []);
  const jobs = useJobBoard((state) => state.jobs);
  const [sounds, setSounds] = useState<SoundRow[]>([]);
  const selfId = partyId(userId);

  useEffect(() => {
    void Promise.resolve(useJobBoard.persist.rehydrate()).then(() => useJobBoard.getState().syncBoard());
  }, []);

  useEffect(() => {
    let cancelled = false;
    let query = supabase
      .from("sounds")
      .select("id, user_id, title, created_at, sound_plugins(plugin_id)")
      .order("created_at", { ascending: false })
      .limit(mode === "mine" ? 80 : 40);
    if (mode === "mine" && selfId) query = query.eq("user_id", selfId);
    void query.then(({ data }) => {
      if (!cancelled) setSounds(((data as SoundRow[]) ?? []).filter((row) => !isMockAccount(row.user_id)));
    });
    return () => {
      cancelled = true;
    };
  }, [mode, selfId]);

  const activities: Activity[] = [
    ...feed.map(
      (item): Activity => ({
        kind: "rank",
        id: item.id,
        timestamp: item.timestamp,
        userId: item.userId,
        pluginId: item.pluginId,
        category: item.category,
        rank: item.rank,
      }),
    ),
    ...notes.map(
      (item): Activity => ({
        kind: "note",
        id: item.id,
        timestamp: item.createdAt,
        userId: item.userId,
        pluginId: item.pluginId,
        body: item.body,
      }),
    ),
    ...guides.map(
      (item): Activity => ({
        kind: "guide",
        id: item.id,
        timestamp: item.createdAt,
        userId: item.userId,
        pluginId: item.pluginId,
        title: item.title,
        body: item.body,
      }),
    ),
    ...clips.map(
      (item): Activity => ({
        kind: "clip",
        id: item.id,
        timestamp: item.createdAt,
        userId: item.userId,
        pluginId: item.pluginId,
        title: item.title,
      }),
    ),
    ...sounds.map((sound): Activity => {
      const actorId = partyId(sound.user_id);
      const pluginIds = (sound.sound_plugins ?? []).map((row) => row.plugin_id);
      return {
        kind: "sound",
        id: `sound-${sound.id}`,
        soundId: sound.id,
        timestamp: new Date(sound.created_at).getTime(),
        userId: actorId,
        title: sound.title || "Untitled",
        pluginIds,
        reason: "contributor",
      };
    }),
    ...jobs
      .filter((job) => !job.deleted)
      .map(
        (job): Activity => ({
          kind: "job",
          id: `job-${job.id}`,
          timestamp: job.createdAt,
          userId: job.posterId,
          job,
        }),
      ),
    ...songDays.map(
      (song): Activity => ({
        kind: "song",
        id: `song-${song.id}`,
        timestamp: song.createdAt,
        userId: song.userId,
        song,
      }),
    ),
  ]
    .filter((item) => {
      if (!selfId) return mode === "town";
      const mine = partyId(item.userId) === selfId;
      return mode === "mine" ? mine : !mine;
    })
    .sort((a, b) => b.timestamp - a.timestamp);
  const shown = activities.slice(0, mode === "mine" ? 80 : 40);

  if (shown.length === 0) {
    return <p className="mt-8 text-sm text-muted">{mode === "mine" ? "Nothing of yours yet." : "Nothing posted yet."}</p>;
  }

  return (
    <ol className="mt-6 flex flex-col gap-2">
            {shown.map((item) => {
              const actor = users.find((person) => person.id === item.userId);
              const base = actor?.name?.trim() || "Someone";
              const shared = users.filter((person) => (person.name?.trim() || "").toLowerCase() === base.toLowerCase()).length > 1;
              const name = shared ? `${base} · ${item.userId.slice(0, 4)}` : base;
              if (item.kind === "rank") {
                const plugin = plugins.find((entry) => entry.id === item.pluginId);
                const pluginName = plugin?.name ?? "a plugin";
                const category = CATEGORY_LABEL[item.category as keyof typeof CATEGORY_LABEL] ?? item.category;
                return (
                  <li key={item.id} className="relative">
                    <div className="absolute bottom-3 right-3 z-20">
                      <TipButton userId={item.userId} />
                    </div>
                    <div className="relative block w-full min-w-0 border-2 border-line bg-surface px-4 py-3 pb-14 hover:border-tan">
                      <Link
                        to="/profile/$userId"
                        params={{ userId: item.userId }}
                        hash={`post-rank-${item.pluginId}`}
                        aria-label={`${name} ranked ${pluginName}`}
                        className="absolute inset-0 z-0"
                      />
                      <div className="pointer-events-none relative z-10 flex items-start gap-3">
                        <Avatar name={name} src={actor?.avatarUrl} seed={actor?.id ?? item.userId} />
                        <div className="min-w-0">
                          <p className="text-sm leading-6">
                            <span className="font-semibold">{name}</span> ranked{" "}
                            <Link
                              to="/plugin/$pluginId"
                              params={{ pluginId: item.pluginId }}
                              className="pointer-events-auto font-semibold text-lime"
                            >
                              {pluginName}
                            </Link>{" "}
                            <span className="font-semibold tabular-nums">#{item.rank}</span> in {category}.
                          </p>
                          <p className="text-xs text-muted">{formatStamp(item.timestamp)}</p>
                        </div>
                      </div>
                    </div>
                  </li>
                );
              }

              if (item.kind === "song") {
                return (
                  <li key={item.id}>
                    <SongDayPost song={item.song} name={name} avatar={actor?.avatarUrl} seed={actor?.id ?? item.userId} />
                  </li>
                );
              }

              if (item.kind === "job") {
                const who = item.job.posterName || "Someone";
                const posterId = isRealProfile(item.job.posterId) ? item.job.posterId : "";
                return (
                  <li key={item.id} className="relative border-2 border-line bg-surface px-4 py-3 pb-14 hover:border-tan">
                    <div className="absolute bottom-3 right-3 z-10">
                      <TipButton userId={item.userId} />
                    </div>
                    <div className="flex items-start gap-3">
                      {posterId ? (
                        <Link to="/profile/$userId" params={{ userId: posterId }} className="shrink-0">
                          <Avatar name={who} src={actor?.avatarUrl} seed={actor?.id ?? item.userId} />
                        </Link>
                      ) : (
                        <Avatar name={who} src={actor?.avatarUrl} seed={actor?.id ?? item.userId} />
                      )}
                      <div className="min-w-0">
                        <p className="text-sm leading-6">
                          {posterId ? (
                            <Link to="/profile/$userId" params={{ userId: posterId }} className="font-semibold hover:text-lime">
                              {who}
                            </Link>
                          ) : (
                            <span className="font-semibold">{who}</span>
                          )}{" "}
                          posted a job.{" "}
                          <Link to="/jobs" className="font-semibold tabular-nums text-lime">
                            {formatBounty(item.job.bountySats)}
                          </Link>
                        </p>
                        <Link to="/jobs" className="mt-3 block">
                          <JobAsk job={item.job} showAskLabel={false} />
                          {item.job.turnaround ? <p className="mt-2 text-sm text-muted">Due {formatJobDue(item.job.turnaround)}</p> : null}
                          <p className="mt-2 text-xs text-muted">
                            {formatStamp(item.timestamp)}
                            {item.job.status === "filled" && item.job.assigneeName ? ` · filled by ${item.job.assigneeName}` : ""}
                          </p>
                        </Link>
                        <JobSound job={item.job} />
                      </div>
                    </div>
                  </li>
                );
              }

              if (item.kind === "note" || item.kind === "guide" || item.kind === "clip") {
                const plugin = plugins.find((entry) => entry.id === item.pluginId);
                const pluginName = plugin?.name ?? "a plugin";
                const verb = item.kind === "note" ? "wrote a note on" : item.kind === "guide" ? "published a guide for" : "posted a clip of";
                return (
                  <li key={item.id} className="relative">
                    <div className="absolute bottom-3 right-3 z-10">
                      <TipButton userId={item.userId} />
                    </div>
                    <PostLink item={item} className="pb-14">
                      <div className="flex items-start gap-3">
                        <Avatar name={name} src={actor?.avatarUrl} seed={actor?.id ?? item.userId} />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm leading-6">
                            <span className="font-semibold">{name}</span> {verb}{" "}
                            <span className="font-semibold text-lime">{pluginName}</span>.
                          </p>
                          {item.kind === "guide" ? (
                            <p className="mt-1 font-display text-xl font-bold tracking-tight">{item.title}</p>
                          ) : null}
                          {item.kind === "clip" ? <p className="mt-1 text-sm text-tan">{item.title}</p> : null}
                          {item.kind !== "clip" ? (
                            <p className="mt-2 line-clamp-6 whitespace-pre-wrap text-sm leading-relaxed text-fg">{item.body}</p>
                          ) : null}
                          <p className="mt-2 text-xs text-muted">{formatStamp(item.timestamp)}</p>
                        </div>
                      </div>
                    </PostLink>
                  </li>
                );
              }

              const tagged = item.pluginIds
                .map((id) => plugins.find((entry) => entry.id === id))
                .filter((plugin): plugin is NonNullable<typeof plugin> => Boolean(plugin));
              const headline =
                item.reason === "follow"
                  ? "A plugin you follow was tagged in a new sound"
                  : `${name} uploaded a sound`;
              return (
                <li key={item.id} className="relative">
                  <div className="absolute bottom-3 right-3 z-10">
                    <TipButton userId={item.userId} />
                  </div>
                  <PostLink item={item} className="border-tan/60 pb-14">
                    <div className="flex items-start gap-3">
                      <Avatar name={name} src={actor?.avatarUrl} seed={actor?.id ?? item.userId} />
                      <div className="min-w-0">
                        <p className="text-sm leading-6">
                          <span className="font-semibold">{headline}</span>
                          {item.reason === "follow" ? ` by ${name}` : ""}. <span className="text-tan">{item.title}</span>
                          {tagged.length > 0 && (
                            <>
                              {" "}
                              using {tagged.map((plugin) => plugin.name).join(", ")}
                            </>
                          )}
                          .
                        </p>
                        <p className="text-xs text-muted">{formatStamp(item.timestamp)}</p>
                      </div>
                    </div>
                  </PostLink>
                </li>
              );
            })}
    </ol>
  );
}

function FeedPage() {
  const { user, loading } = useSupabaseAuth();
  if (loading) return null;
  return (
    <Shell>
      <div>
        <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted">A town hall</p>
        <h1 className="break-words font-display text-3xl font-bold tracking-tight sm:text-4xl">Feed</h1>
        <p className="mt-2 text-sm text-muted">Find bounties, plugins, songs, and more</p>
        <SongDayForm />
        <ActivityFeed mode="town" userId={user ? partyId(user.id) : ""} />
      </div>
    </Shell>
  );
}
