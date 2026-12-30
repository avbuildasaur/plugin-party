const PENDING_MS = 2 * 60 * 1000;

/** Keep a post that was just written locally if this fetch started before the save landed. */
export function mergePendingPosts<T extends { id: string; createdAt: number }>(
  local: readonly T[] | undefined,
  remote: readonly T[],
  now = Date.now(),
): T[] {
  const ids = new Set(remote.map((item) => item.id));
  const cutoff = now - PENDING_MS;
  const pending = (local ?? []).filter((item) => !ids.has(item.id) && item.createdAt >= cutoff);
  if (pending.length === 0) return [...remote];
  return [...pending, ...remote].sort((a, b) => b.createdAt - a.createdAt);
}

export function mergePendingVotes<T extends { postId: string; voterId: string }>(
  local: readonly T[] | undefined,
  remote: readonly T[],
  pendingIds: ReadonlySet<string>,
): T[] {
  if (pendingIds.size === 0) return [...remote];
  const extra = (local ?? []).filter(
    (vote) => pendingIds.has(vote.postId) && !remote.some((item) => item.postId === vote.postId && item.voterId === vote.voterId),
  );
  return extra.length ? [...extra, ...remote] : [...remote];
}
