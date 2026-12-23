const KEY = "plugin-party-started-v2";
const PENDING = "plugin-party-unranked-v2";

export function startKey(userId: string): string {
  return `${KEY}:${userId}`;
}

export function hasStarted(userId: string): boolean {
  if (typeof localStorage === "undefined") return false;
  return localStorage.getItem(startKey(userId)) === "1";
}

export function markStarted(userId: string): void {
  if (typeof localStorage === "undefined") return;
  localStorage.setItem(startKey(userId), "1");
}

export function pendingKey(userId: string): string {
  return `${PENDING}:${userId}`;
}

export function readPending(userId: string): string[] {
  if (typeof localStorage === "undefined") return [];
  try {
    const parsed = JSON.parse(localStorage.getItem(pendingKey(userId)) ?? "[]") as unknown;
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

export function savePending(userId: string, ids: string[]): void {
  if (typeof localStorage === "undefined") return;
  localStorage.setItem(pendingKey(userId), JSON.stringify(ids));
}

export function dropPending(userId: string, pluginId: string): void {
  savePending(
    userId,
    readPending(userId).filter((id) => id !== pluginId),
  );
}

