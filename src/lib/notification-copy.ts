type PostKind = "note" | "guide" | "clip" | "sound" | "ranking";

export const NOTIFICATION_KINDS = [
  "job_auto_accepted",
  "job_message",
  "job_completed",
  "auto_accept_added",
  "gas",
  "super_fire",
  "plugin_post",
  "pay_waiting",
  "tip_expired",
  "bounty_expired",
  "bounty_paid",
] as const;

export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

export type NoticeDraft = {
  userId: string;
  actorId: string;
  kind: NotificationKind;
  targetId?: string | null;
};

const ACCOUNT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const POST_KINDS = new Set<PostKind>(["note", "guide", "clip", "sound", "ranking"]);

function isAccountId(id: string | null | undefined): boolean {
  return Boolean(id && ACCOUNT_ID.test(id));
}

export function nameKey(value: string): string {
  return value.trim().replace(/^@+/, "").toLowerCase();
}

/** Names on the list now that were not on it before. */
export function newlyAddedNames(previous: string[], next: string[]): string[] {
  const seen = new Set(previous.map(nameKey));
  const added: string[] = [];
  const addedKeys = new Set<string>();
  for (const name of next) {
    const key = nameKey(name);
    if (!key || seen.has(key) || addedKeys.has(key)) continue;
    addedKeys.add(key);
    added.push(name.trim().replace(/^@+/, "").slice(0, 24));
  }
  return added;
}

export function encodePostTarget(kind: PostKind, pluginId: string, postId: string): string {
  return `${kind}:${pluginId}:${postId}`;
}

export function decodePostTarget(target: string | null | undefined): { kind: PostKind; pluginId: string; postId: string } | null {
  if (!target) return null;
  const split = target.indexOf(":");
  const last = target.lastIndexOf(":");
  if (split <= 0 || last <= split) return null;
  const kind = target.slice(0, split);
  const pluginId = target.slice(split + 1, last);
  const postId = target.slice(last + 1);
  if (!POST_KINDS.has(kind as PostKind) || !pluginId || !postId) return null;
  return { kind: kind as PostKind, pluginId, postId };
}

export function noticeRecipients(rows: NoticeDraft[]): NoticeDraft[] {
  return rows.filter((row) => isAccountId(row.userId) && isAccountId(row.actorId) && row.userId !== row.actorId);
}

export function describeNotice(input: {
  kind: NotificationKind;
  actorName: string;
  targetId: string | null;
  jobTitle?: string | null;
  jobMissing?: boolean;
  pluginName?: string | null;
  pluginMissing?: boolean;
}): { text: string; href: string | null } {
  const name = input.actorName.trim() || "Someone";
  const job = input.jobTitle?.trim() || "a job";
  const plugin = input.pluginName?.trim() || "a plugin";
  const post = decodePostTarget(input.targetId);
  const postWord = post?.kind ?? "post";
  const jobHref = input.targetId && !input.jobMissing ? `/jobs#${input.targetId}` : null;
  const postHref = post && !input.pluginMissing ? `/plugin/${post.pluginId}#post-${post.kind}-${post.postId}` : null;

  switch (input.kind) {
    case "job_auto_accepted":
      return { text: `${name} was auto-accepted on ${job}.`, href: jobHref };
    case "job_message":
      return { text: `${name} replied on ${job}.`, href: jobHref };
    case "job_completed":
      return { text: `${name} marked ${job} complete.`, href: jobHref };
    case "auto_accept_added":
      return { text: `${name} added you to their auto-accept list.`, href: jobHref };
    case "gas":
      return { text: `${name} gassed your ${postWord}.`, href: postHref };
    case "super_fire":
      return { text: `${name} super fired your ${postWord}.`, href: postHref };
    case "plugin_post":
      return { text: `${name} posted on ${plugin}.`, href: postHref };
    case "pay_waiting":
      return { text: `${name} wants to tip you. Open your wallet to receive it.`, href: "/wallet" };
    case "tip_expired":
      return { text: "Your $1 tip jar expired. Open your wallet to turn it back on.", href: "/wallet" };
    case "bounty_expired":
      return { text: "A job payout expired. Open your wallet so it can be paid.", href: input.targetId ? `/jobs#${input.targetId}` : "/jobs" };
    case "bounty_paid":
      return { text: `${name} paid the bounty for ${job}. It is waiting for a block, then it shows in your wallet.`, href: jobHref };
  }
}
