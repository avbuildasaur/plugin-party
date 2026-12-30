import { useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute, Link, useRouterState } from "@tanstack/react-router";
import { Shell, AccountLinks } from "@/components/shell";
import { SolanaTip } from "@/components/solana-tip";
import { ReceiveTips } from "@/components/receive-tips";
import { Avatar, cn, FieldLabel, PrimaryButton, TextInput } from "@/components/ui";
import { isRealProfile, uploadAvatar } from "@/lib/remote";
import { contributorPoints, totalRanked } from "@/lib/social";
import { useParty } from "@/lib/store";
import { formatBounty, useJobBoard } from "@/lib/job-board";
import { supabase } from "@/lib/supabase";
import { isMockAccount } from "@/lib/mock-accounts";
import { CATEGORIES, CATEGORY_LABEL, type PluginChain, type RankEntry, type User } from "@/lib/types";

export const Route = createFileRoute("/profile/$userId")({
  component: ProfilePage,
});

type Ranked = RankEntry & { category: (typeof CATEGORIES)[number]; position: number };

function rankedEntries(person: User): Ranked[] {
  return CATEGORIES.flatMap((category) =>
    (person.rankings[category] ?? []).map((entry, index) => ({
      ...entry,
      category,
      position: index + 1,
    })),
  ).sort((a, b) => b.elo - a.elo || a.position - b.position);
}

function blankChains(userId: string): PluginChain[] {
  return [1, 2, 3].map((slot) => ({ userId, slot, title: "", pluginIds: [] }));
}

function ProfilePage() {
  const { userId } = Route.useParams();
  const highlight = useRouterState({ select: (state) => state.location.hash }).replace(/^#/, "");
  const users = useParty((state) => state.users);
  const plugins = useParty((state) => state.plugins);
  const votes = useParty((state) => state.votes ?? []);
  const notes = useParty((state) => state.pluginNotes ?? []);
  const guides = useParty((state) => state.pluginGuides ?? []);
  const clips = useParty((state) => state.pluginClips ?? []);
  const jobs = useJobBoard((state) => state.jobs);
  const chains = useParty((state) => state.chains ?? []);
  const currentUserId = useParty((state) => state.currentUserId);
  const profilesLoaded = useParty((state) => state.profilesLoaded);
  const setBehindTheScenes = useParty((state) => state.setBehindTheScenes);
  const updateProfile = useParty((state) => state.updateProfile);
  const saveChains = useParty((state) => state.saveChains);
  const person = users.find((user) => user.id === userId);
  const posts = [
    ...notes.map((post) => ({ ...post, kind: "note" as const })),
    ...guides.map((post) => ({ ...post, kind: "guide" as const })),
    ...clips.map((post) => ({ ...post, kind: "clip" as const })),
  ];
  const points = person ? contributorPoints(person, votes, posts, "all", Date.now()) : 0;
  const mine = person?.id === currentUserId;
  const ranked = person ? rankedEntries(person) : [];
  const top = ranked.slice(0, 3);
  const byId = useMemo(() => new Map(plugins.map((plugin) => [plugin.id, plugin])), [plugins]);
  const writing = useMemo(
    () =>
      [
        ...notes
          .filter((post) => post.userId === userId)
          .map((post) => ({ kind: "note" as const, id: post.id, pluginId: post.pluginId, title: "", body: post.body, createdAt: post.createdAt })),
        ...guides
          .filter((post) => post.userId === userId)
          .map((post) => ({ kind: "guide" as const, id: post.id, pluginId: post.pluginId, title: post.title, body: post.body, createdAt: post.createdAt })),
      ].sort((a, b) => b.createdAt - a.createdAt),
    [notes, guides, userId],
  );

  useEffect(() => {
    void Promise.resolve(useJobBoard.persist.rehydrate()).then(() => useJobBoard.getState().syncBoard());
  }, []);

  useEffect(() => {
    if (!highlight.startsWith("post-rank-")) return;
    document.getElementById(highlight)?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [highlight, ranked.length]);
  const noteCount = notes.filter((post) => post.userId === userId).length;
  const guideCount = guides.filter((post) => post.userId === userId).length;
  const localClipCount = clips.filter((post) => post.userId === userId).length;
  const [soundCount, setSoundCount] = useState(0);
  const [remoteClipCount, setRemoteClipCount] = useState<number | null>(null);
  const clipCount = remoteClipCount ?? localClipCount;

  useEffect(() => {
    if (isMockAccount(userId)) {
      setSoundCount(0);
      setRemoteClipCount(null);
      return;
    }
    let cancel = false;
    setRemoteClipCount(null);
    void supabase.rpc("profile_sound_count", { user_id: userId }).then(({ data }) => {
      const count = typeof data === "number" ? data : Number(data);
      if (!cancel) setSoundCount(Number.isFinite(count) ? count : 0);
    });
    void supabase.rpc("profile_clip_count", { user_id: userId }).then(({ data, error }) => {
      const count = typeof data === "number" ? data : Number(data);
      if (!cancel && !error && Number.isFinite(count)) setRemoteClipCount(count);
    });
    return () => {
      cancel = true;
    };
  }, [userId]);

  const postedJobs = jobs.filter((job) => job.posterId === userId);
  const completedJobs = jobs.filter((job) => job.status === "filled" && job.assigneeId === userId);
  const missing = !isRealProfile(userId) || (profilesLoaded && !person);

  if (missing) {
    return (
      <Shell>
        <div className="mx-auto max-w-3xl">
          <h1 className="font-display text-4xl font-bold tracking-tight">No profile here</h1>
          <p className="mt-2 text-sm text-muted">That link isn't a signed-in producer.</p>
          <Link to="/feed" className="mt-4 inline-block text-sm font-semibold text-lime">
            Back to the feed
          </Link>
        </div>
      </Shell>
    );
  }

  if (!person) {
    return (
      <Shell>
        <p className="text-sm text-muted">Loading…</p>
      </Shell>
    );
  }

  const name = person.name && person.name !== "You" ? person.name : "Producer";

  return (
    <Shell>
      <div className="mx-auto max-w-3xl">
        <ProfileHeader
          name={name}
          person={person}
          mine={Boolean(mine)}
          avatarUrl={person?.avatarUrl}
          onSave={updateProfile}
        />
        {mine ? (
          <div className="mt-8">
            <AccountLinks />
          </div>
        ) : null}
        {person ? (
          <>
            <SolanaTip self={Boolean(mine)} recipientName={name} recipientAddress={person.solanaAddress ?? ""} />
            <ReceiveTips userId={person.id} mine={Boolean(mine)} />
          </>
        ) : null}
        {person ? (
          <StatsBoard
            points={points}
            ranked={totalRanked(person)}
            hidden={Boolean(person.behindTheScenes)}
            mine={Boolean(mine)}
            posts={[
              { label: "Notes", count: noteCount },
              { label: "Guides", count: guideCount },
              { label: "Clips", count: clipCount },
              { label: "Sounds", count: soundCount },
            ]}
          />
        ) : (
          <p className="mt-4 text-sm text-muted">This producer hasn't ranked yet.</p>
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

        <section className="mt-8">
          <h2 className="font-display text-2xl font-bold">Notes and guides</h2>
          {writing.length === 0 ? (
            <p className="mt-3 text-sm text-muted">No notes or guides yet.</p>
          ) : (
            <ul className="mt-3 flex flex-col gap-2">
              {writing.map((post) => {
                const plugin = byId.get(post.pluginId);
                return (
                  <li key={`${post.kind}-${post.id}`}>
                    <Link
                      to="/plugin/$pluginId"
                      params={{ pluginId: post.pluginId }}
                      hash={`post-${post.kind}-${post.id}`}
                      className="block min-w-0 border-2 border-line bg-surface px-4 py-3 hover:border-tan"
                    >
                      <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted">
                        {post.kind === "guide" ? "Guide" : "Note"}
                        {plugin ? ` · ${plugin.name}` : ""}
                      </p>
                      {post.title ? <p className="mt-1 break-words font-semibold">{post.title}</p> : null}
                      <p className="mt-1 line-clamp-3 break-words text-sm leading-relaxed text-fg">{post.body}</p>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="mt-8">
          <h2 className="font-display text-2xl font-bold">Jobs</h2>
          <div className="mt-4 grid gap-6 sm:grid-cols-2">
            <div>
              <h3 className="text-xs font-medium uppercase tracking-[0.16em] text-muted">Posted</h3>
              {postedJobs.length === 0 ? (
                <p className="mt-3 text-sm text-muted">No jobs posted yet.</p>
              ) : (
                <ul className="mt-3 flex flex-col gap-2">
                  {postedJobs.map((job) => (
                    <li key={job.id}>
                      <Link to="/jobs" className="block min-w-0 border-2 border-line bg-surface px-4 py-3 hover:border-tan">
                        <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted">
                          {job.status === "filled" ? "Filled" : "Open"}
                        </p>
                        <p className="mt-1 line-clamp-3 text-sm leading-relaxed">{job.problem || job.brief}</p>
                        <p className="mt-2 text-sm font-semibold tabular-nums text-lime">{formatBounty(job.bountySats)}</p>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div>
              <h3 className="text-xs font-medium uppercase tracking-[0.16em] text-muted">Completed</h3>
              {completedJobs.length === 0 ? (
                <p className="mt-3 text-sm text-muted">No jobs completed yet.</p>
              ) : (
                <ul className="mt-3 flex flex-col gap-2">
                  {completedJobs.map((job) => (
                    <li key={job.id}>
                      <Link to="/jobs" className="block min-w-0 border-2 border-line bg-surface px-4 py-3 hover:border-tan">
                        <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted">For {job.posterName}</p>
                        <p className="mt-1 line-clamp-3 text-sm leading-relaxed">{job.problem || job.brief}</p>
                        <p className="mt-2 text-sm font-semibold tabular-nums text-lime">{formatBounty(job.bountySats)}</p>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </section>

        {person ? (
          <section className="mt-8">
            <div className="flex items-end justify-between gap-3">
              <h2 className="font-display text-2xl font-bold">{mine ? "My plugins" : "Plugins"}</h2>
              {mine ? (
                <Link to="/plugins" className="text-sm font-semibold text-lime">
                  All ranked plugins
                </Link>
              ) : (
                <a href="#all-plugins" className="text-sm font-semibold text-lime">
                  All ranked plugins
                </a>
              )}
            </div>
            {top.length === 0 ? (
              <p className="mt-3 text-sm text-muted">No plugins ranked yet.</p>
            ) : (
              <ol className="mt-3 flex flex-col gap-2">
                {top.map((entry, index) => {
                  const plugin = byId.get(entry.pluginId);
                  const topMark = highlight === `post-rank-${entry.pluginId}`;
                  return (
                    <li
                      key={entry.pluginId}
                      id={topMark ? `post-rank-${entry.pluginId}` : undefined}
                      className={cn(
                        "flex items-baseline justify-between gap-3 border-2 px-4 py-3",
                        topMark ? "scroll-mt-24 border-tan bg-tan/20" : "border-line bg-surface",
                      )}
                    >
                      <span className="text-sm text-muted">{index + 1}</span>
                      {plugin ? (
                        <Link to="/plugin/$pluginId" params={{ pluginId: plugin.id }} className="min-w-0 flex-1 truncate font-semibold text-lime">
                          {plugin.name}
                        </Link>
                      ) : (
                        <span className="min-w-0 flex-1 truncate font-semibold">{entry.pluginId}</span>
                      )}
                      <span className="text-sm text-muted">{CATEGORY_LABEL[entry.category]}</span>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
        ) : null}

        {person && (!mine || highlight.startsWith("post-rank-")) ? (
          <section id="all-plugins" className="mt-8">
            <h2 className="font-display text-2xl font-bold">All ranked plugins</h2>
            {ranked.length === 0 ? (
              <p className="mt-3 text-sm text-muted">Nothing ranked yet.</p>
            ) : (
              <ul className="mt-3 flex flex-col gap-2">
                {CATEGORIES.map((category) => {
                  const list = person.rankings[category] ?? [];
                  if (!list.length) return null;
                  return (
                    <li key={category} className="border-2 border-line bg-surface px-4 py-3">
                      <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted">{CATEGORY_LABEL[category]}</p>
                      <ol className="mt-2 flex flex-col gap-1">
                        {list.map((entry, index) => {
                          const plugin = byId.get(entry.pluginId);
                          const marked = highlight === `post-rank-${entry.pluginId}`;
                          return (
                            <li
                              key={entry.pluginId}
                              id={marked && !top.some((item) => item.pluginId === entry.pluginId) ? `post-rank-${entry.pluginId}` : undefined}
                              className={cn(
                                "flex items-baseline gap-3 text-sm",
                                marked && "scroll-mt-24 border-2 border-tan bg-tan/20 px-3 py-2",
                              )}
                            >
                              <span className="w-5 text-muted">{index + 1}</span>
                              {plugin ? (
                                <Link to="/plugin/$pluginId" params={{ pluginId: plugin.id }} className="font-semibold text-lime">
                                  {plugin.name}
                                </Link>
                              ) : (
                                <span>{entry.pluginId}</span>
                              )}
                            </li>
                          );
                        })}
                      </ol>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        ) : null}

        {person ? (
          <ChainSection
            userId={person.id}
            mine={Boolean(mine)}
            saved={chains.filter((chain) => chain.userId === person.id)}
            plugins={plugins}
            onSave={saveChains}
          />
        ) : null}

        {person && (person.followedPlugins ?? []).length > 0 && (
          <section className="mt-8">
            <h2 className="font-display text-2xl font-bold">Following</h2>
            <ul className="mt-3 flex flex-col gap-2">
              {(person.followedPlugins ?? []).map((id) => {
                const plugin = byId.get(id);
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

function StatsBoard({
  points,
  ranked,
  hidden,
  mine,
  posts,
}: {
  points: number;
  ranked: number;
  hidden: boolean;
  mine: boolean;
  posts: { label: string; count: number }[];
}) {
  return (
    <section className="mt-6 border-2 border-line bg-surface">
      <div className="grid sm:grid-cols-2">
        <div className="border-b-2 border-line px-5 py-6 sm:border-b-0 sm:border-r-2">
          <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted">Gas points</p>
          <p className="mt-1 font-display text-6xl font-bold tabular-nums text-lime md:text-7xl">{hidden ? "—" : points}</p>
          {hidden ? (
            <p className="mt-2 max-w-xs text-sm text-muted">
              {mine
                ? "You're contributing behind the scenes. Gas points stay off this profile."
                : "Contributing behind the scenes."}
            </p>
          ) : (
            <p className="mt-2 text-sm text-muted">Guides count as 3. Notes, clips, sounds, and rankings count as 1. Posting or accepting a job is 5. A song or album of the day is 5. A super fire is 10 for them and 2 for you.</p>
          )}
        </div>
        <div className="border-b-2 border-line px-5 py-6 sm:border-b-0">
          <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted">Plugins ranked</p>
          <p className="mt-1 font-display text-6xl font-bold tabular-nums text-tan md:text-7xl">{ranked}</p>
          <p className="mt-2 text-sm text-muted">Across every category on the board.</p>
        </div>
      </div>
      <ul className="grid grid-cols-2 border-t-2 border-line md:grid-cols-4">
        {posts.map((post, index) => (
          <li
            key={post.label}
            className={`min-w-0 border-line px-4 py-4 sm:px-5 ${index % 2 === 0 ? "border-r-2 md:border-r-0" : ""} ${index < 2 ? "border-b-2 md:border-b-0" : ""} ${index > 0 ? "md:border-l-2" : ""}`}
          >
            <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted">{post.label}</p>
            <p className="mt-1 font-display text-4xl font-bold tabular-nums">{post.count}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

function ProfileHeader({
  name,
  person,
  mine,
  avatarUrl,
  onSave,
}: {
  name: string;
  person: User | undefined;
  mine: boolean;
  avatarUrl?: string;
  onSave: (patch: { bio: string; link: string; avatarUrl?: string }) => Promise<string | null>;
}) {
  const file = useRef<HTMLInputElement>(null);
  const [bio, setBio] = useState(person?.bio ?? "");
  const [link, setLink] = useState(person?.link ?? "");
  const [picture, setPicture] = useState(avatarUrl ?? "");
  const [status, setStatus] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setBio(person?.bio ?? "");
    setLink(person?.link ?? "");
    setPicture(avatarUrl ?? "");
  }, [person?.bio, person?.link, avatarUrl]);

  async function changePicture(picked: File) {
    if (!person) return;
    if (!picked.type.startsWith("image/")) {
      setStatus("Use an image file.");
      return;
    }
    setSaving(true);
    setStatus("");
    try {
      const url = await uploadAvatar(person.id, picked);
      setPicture(url);
      const error = await onSave({ bio, link, avatarUrl: url });
      setStatus(error ? "Picture saved here. The database still needs the profile columns." : "Picture updated.");
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Couldn't upload that picture.");
    } finally {
      setSaving(false);
    }
  }

  async function save() {
    const href = link.trim();
    const safe = !href || /^https?:\/\//i.test(href) ? href : `https://${href}`;
    setSaving(true);
    setStatus("");
    const error = await onSave({ bio: bio.trim(), link: safe, avatarUrl: picture || undefined });
    setLink(safe);
    setSaving(false);
    setStatus(error ? "Saved on this device. The database still needs the profile columns." : "Profile saved.");
  }

  const shown = picture || avatarUrl;

  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
      <div className="shrink-0">
        <Avatar name={name} src={shown} seed={person?.id ?? name} className="h-24 w-24" />
        {mine ? (
          <>
            <button type="button" className="mt-2 text-sm font-semibold text-lime" onClick={() => file.current?.click()}>
              {saving ? "Uploading…" : "Change profile picture"}
            </button>
            <input
              ref={file}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(event) => {
                const picked = event.target.files?.[0];
                event.target.value = "";
                if (picked) void changePicture(picked);
              }}
            />
          </>
        ) : null}
      </div>
      <div className="min-w-0 flex-1">
        <h1 className="break-words font-display text-3xl font-bold sm:text-4xl">{name}</h1>
        {mine ? (
          <div className="mt-4 max-w-md">
            <FieldLabel htmlFor="profile-bio">Description</FieldLabel>
            <textarea
              id="profile-bio"
              value={bio}
              onChange={(event) => setBio(event.target.value)}
              rows={3}
              maxLength={280}
              placeholder="What you make, and what you're into"
              className="w-full border-2 border-line bg-bg px-3 py-2 text-sm text-fg"
            />
            <div className="mt-3">
              <FieldLabel htmlFor="profile-link">Music link</FieldLabel>
              <TextInput
                id="profile-link"
                value={link}
                onChange={(event) => setLink(event.target.value)}
                placeholder="https://yoursite.com"
              />
              <p className="mt-1 text-xs text-muted">Friends and visitors can click this to find more of your music.</p>
            </div>
            <PrimaryButton type="button" className="mt-3" disabled={saving} onClick={() => void save()}>
              Save profile
            </PrimaryButton>
            {status ? <p className="mt-2 text-sm text-muted">{status}</p> : null}
          </div>
        ) : (
          <>
            {person?.bio ? <p className="mt-2 max-w-xl text-sm text-muted">{person.bio}</p> : null}
            {person?.link ? (
              <a href={person.link} target="_blank" rel="noreferrer" className="mt-2 inline-block text-sm font-semibold text-lime">
                {person.link.replace(/^https?:\/\//, "")}
              </a>
            ) : null}
          </>
        )}
        {mine && link.trim() ? (
          <a href={link.trim().startsWith("http") ? link.trim() : `https://${link.trim()}`} target="_blank" rel="noreferrer" className="mt-3 inline-block text-sm font-semibold text-lime">
            {link.trim().replace(/^https?:\/\//, "")}
          </a>
        ) : null}
      </div>
    </div>
  );
}

function ChainSection({
  userId,
  mine,
  saved,
  plugins,
  onSave,
}: {
  userId: string;
  mine: boolean;
  saved: PluginChain[];
  plugins: { id: string; name: string; maker: string }[];
  onSave: (chains: PluginChain[]) => Promise<string | null>;
}) {
  const [draft, setDraft] = useState<PluginChain[]>(() => blankChains(userId));
  const [status, setStatus] = useState("");
  const [saving, setSaving] = useState(false);

  const savedKey = saved.map((chain) => `${chain.slot}:${chain.title}:${chain.pluginIds.join(",")}`).join("|");

  useEffect(() => {
    const next = blankChains(userId);
    for (const chain of saved) {
      const index = chain.slot - 1;
      if (index >= 0 && index < 3) next[index] = { ...chain, pluginIds: [...chain.pluginIds] };
    }
    setDraft(next);
  }, [userId, savedKey]);

  const visible = draft.filter((chain) => chain.title.trim() || chain.pluginIds.length);
  if (!mine && visible.length === 0) return null;

  async function save() {
    setSaving(true);
    setStatus("");
    const error = await onSave(draft);
    setSaving(false);
    setStatus(error ? "Couldn't save those chains." : "Chains saved.");
  }

  return (
    <section className="mt-8">
      <h2 className="font-display text-2xl font-bold">Plugin chains</h2>
      <p className="mt-1 text-sm text-muted">Three favorite chains. Each one is the plugins, in order.</p>
      <div className="mt-3 flex flex-col gap-3">
        {(mine ? draft : visible).map((chain) => (
          <article key={chain.slot} className="border-2 border-line bg-surface px-4 py-3">
            {mine ? (
              <ChainEditor
                chain={chain}
                plugins={plugins}
                onChange={(next) => setDraft((current) => current.map((item) => (item.slot === chain.slot ? next : item)))}
              />
            ) : (
              <ChainRead chain={chain} plugins={plugins} />
            )}
          </article>
        ))}
      </div>
      {mine ? (
        <>
          <PrimaryButton type="button" className="mt-3" disabled={saving} onClick={() => void save()}>
            Save chains
          </PrimaryButton>
          {status ? <p className="mt-2 text-sm text-muted">{status}</p> : null}
        </>
      ) : null}
    </section>
  );
}

function ChainRead({ chain, plugins }: { chain: PluginChain; plugins: { id: string; name: string; maker: string }[] }) {
  const byId = new Map(plugins.map((plugin) => [plugin.id, plugin]));
  return (
    <>
      <h3 className="font-semibold">{chain.title.trim() || `Chain ${chain.slot}`}</h3>
      <ol className="mt-2 flex flex-col gap-1">
        {chain.pluginIds.map((id, index) => {
          const plugin = byId.get(id);
          return (
            <li key={`${id}-${index}`} className="flex items-baseline gap-3 text-sm">
              <span className="w-5 text-muted">{index + 1}</span>
              {plugin ? (
                <Link to="/plugin/$pluginId" params={{ pluginId: plugin.id }} className="font-semibold text-lime">
                  {plugin.name}
                </Link>
              ) : (
                <span>{id}</span>
              )}
            </li>
          );
        })}
      </ol>
    </>
  );
}

function ChainEditor({
  chain,
  plugins,
  onChange,
}: {
  chain: PluginChain;
  plugins: { id: string; name: string; maker: string }[];
  onChange: (chain: PluginChain) => void;
}) {
  const [query, setQuery] = useState("");
  const byId = new Map(plugins.map((plugin) => [plugin.id, plugin]));
  const text = query.trim().toLowerCase();
  const matches = text
    ? plugins
        .filter((plugin) => !chain.pluginIds.includes(plugin.id))
        .filter((plugin) => plugin.name.toLowerCase().includes(text) || plugin.maker.toLowerCase().includes(text))
        .slice(0, 6)
    : [];

  return (
    <>
      <FieldLabel htmlFor={`chain-title-${chain.slot}`}>Chain {chain.slot}</FieldLabel>
      <TextInput
        id={`chain-title-${chain.slot}`}
        value={chain.title}
        placeholder="Vocal chain, drum bus, master..."
        onChange={(event) => onChange({ ...chain, title: event.target.value })}
      />
      <ol className="mt-3 flex flex-col gap-1">
        {chain.pluginIds.map((id, index) => {
          const plugin = byId.get(id);
          return (
            <li key={`${id}-${index}`} className="flex items-center justify-between gap-3 text-sm">
              <span>
                <span className="mr-2 text-muted">{index + 1}</span>
                <span className="font-semibold">{plugin?.name ?? id}</span>
              </span>
              <button
                type="button"
                className="text-xs font-semibold text-muted hover:text-fg"
                onClick={() => onChange({ ...chain, pluginIds: chain.pluginIds.filter((_, item) => item !== index) })}
              >
                Remove
              </button>
            </li>
          );
        })}
      </ol>
      {chain.pluginIds.length < 8 ? (
        <div className="mt-3">
          <TextInput
            value={query}
            placeholder="Add a plugin"
            aria-label={`Add a plugin to chain ${chain.slot}`}
            onChange={(event) => setQuery(event.target.value)}
          />
          {matches.length > 0 ? (
            <ul className="mt-2 flex flex-col gap-1">
              {matches.map((plugin) => (
                <li key={plugin.id}>
                  <button
                    type="button"
                    className="w-full border-2 border-line bg-bg px-3 py-2 text-left text-sm hover:border-indigo"
                    onClick={() => {
                      onChange({ ...chain, pluginIds: [...chain.pluginIds, plugin.id] });
                      setQuery("");
                    }}
                  >
                    <span className="font-semibold">{plugin.name}</span>
                    <span className="ml-2 text-muted">{plugin.maker}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
