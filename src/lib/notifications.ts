import { usableName } from "./account-name";
import { NOTIFICATION_KINDS, nameKey, newlyAddedNames, noticeRecipients, type NoticeDraft, type NotificationKind } from "./notification-copy";
import { isAccountId } from "./remote";
import { supabase } from "./supabase";

export {
  NOTIFICATION_KINDS,
  decodePostTarget,
  describeNotice,
  encodePostTarget,
  nameKey,
  newlyAddedNames,
  noticeRecipients,
  type NoticeDraft,
  type NotificationKind,
} from "./notification-copy";

export type Notice = {
  id: string;
  kind: NotificationKind;
  actorId: string | null;
  actorName: string;
  targetId: string | null;
  read: boolean;
  createdAt: string;
};

function missingTable(message: string | undefined): boolean {
  return /schema cache|does not exist|Could not find the table|Could not find the function/i.test(message ?? "");
}

export async function pushNotices(rows: NoticeDraft[]): Promise<void> {
  const ready = noticeRecipients(rows);
  if (ready.length === 0) return;
  const { error } = await supabase.from("notifications").insert(
    ready.map((row) => ({
      user_id: row.userId,
      kind: row.kind,
      actor_id: row.actorId,
      target_id: row.targetId ?? null,
    })),
  );
  if (error && !missingTable(error.message)) console.error(error.message);
}

export async function notifyOwn(kind: "tip_expired" | "bounty_expired", targetId: string): Promise<void> {
  const { error } = await supabase.rpc("notify_own", { p_kind: kind, p_target: targetId });
  if (error && !missingTable(error.message)) console.error(error.message);
}

export async function notifyFollowers(pluginId: string, targetId: string): Promise<void> {
  if (!pluginId || !targetId) return;
  const { error } = await supabase.rpc("notify_followers", { p_plugin: pluginId, p_target: targetId });
  if (error && !missingTable(error.message)) console.error(error.message);
}

export async function notifyAutoAccept(actorId: string, jobId: string, previous: string[], next: string[]): Promise<void> {
  const names = newlyAddedNames(previous, next);
  if (!names.length || !isAccountId(actorId) || !jobId) return;
  const ids = await profileIdsForNames(names);
  await pushNotices(ids.map((userId) => ({ userId, actorId, kind: "auto_accept_added" as const, targetId: jobId })));
}

function quoteFilter(value: string): string {
  const clean = value.replace(/[%_,()]/g, "").trim();
  if (!clean) return "";
  return /[^A-Za-z0-9_-]/.test(clean) ? `"${clean.replace(/"/g, "")}"` : clean;
}

async function profileIdsForNames(names: string[]): Promise<string[]> {
  const keys = new Set(names.map(nameKey));
  const filters = names.map(quoteFilter).filter(Boolean);
  if (!filters.length) return [];
  const or = filters.map((name) => `name.ilike.${name},username.ilike.${name}`).join(",");
  const first = await supabase.from("profiles").select("id, name, username").or(or);
  let rows = (first.data ?? []) as { id: string; name: string | null; username?: string | null }[];
  if (first.error && /username/i.test(first.error.message)) {
    const second = await supabase.from("profiles").select("id, name").or(filters.map((name) => `name.ilike.${name}`).join(","));
    rows = (second.data ?? []) as { id: string; name: string | null }[];
  } else if (first.error) {
    if (!missingTable(first.error.message)) console.error(first.error.message);
    return [];
  }
  return rows
    .filter((row) => keys.has(nameKey(row.username ?? "")) || keys.has(nameKey(row.name ?? "")))
    .map((row) => row.id);
}

type NoticeRow = {
  id: string;
  kind: string;
  actor_id: string | null;
  target_id: string | null;
  read: boolean;
  created_at: string;
};

export async function loadNotices(userId: string): Promise<Notice[]> {
  if (!isAccountId(userId)) return [];
  const { data, error } = await supabase
    .from("notifications")
    .select("id, kind, actor_id, target_id, read, created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(30);
  if (error) {
    if (!missingTable(error.message)) console.error(error.message);
    return [];
  }
  const rows = (data ?? []) as NoticeRow[];
  const actorIds = [...new Set(rows.map((row) => row.actor_id).filter((id): id is string => Boolean(id)))];
  const names = new Map<string, string>();
  if (actorIds.length > 0) {
    const people = await supabase.from("profiles").select("id, name, username").in("id", actorIds);
    for (const person of (people.data ?? []) as { id: string; name: string | null; username?: string | null }[]) {
      names.set(person.id, usableName(person.username) || usableName(person.name) || "Someone");
    }
  }
  return rows
    .filter((row): row is NoticeRow & { kind: NotificationKind } => NOTIFICATION_KINDS.includes(row.kind as NotificationKind))
    .map((row) => ({
      id: row.id,
      kind: row.kind,
      actorId: row.actor_id,
      actorName: (row.actor_id && names.get(row.actor_id)) || "Someone",
      targetId: row.target_id,
      read: row.read,
      createdAt: row.created_at,
    }));
}

export async function markNoticesRead(userId: string): Promise<void> {
  if (!isAccountId(userId)) return;
  const { error } = await supabase.from("notifications").update({ read: true }).eq("user_id", userId).eq("read", false);
  if (error && !missingTable(error.message)) console.error(error.message);
}
