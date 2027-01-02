const CONFIRMED = "plugin-party-seed-confirmed";
const SAVED_WORDS = "plugin-party-seed-saved";

let shownSeed: { userId: string; words: string[] } | null = null;

function confirmedKey(userId: string): string {
  return `${CONFIRMED}:${userId}`;
}

/** Keeps the seed on this page until the word check. It is not written to storage. */
export function holdShownSeed(userId: string, words: string[]): void {
  const clean = words.map((word) => word.trim().toLowerCase());
  if (!userId || clean.length < 12 || clean.some((word) => !/^[a-z]+$/.test(word))) return;
  shownSeed = { userId, words: clean };
}

export function peekShownSeed(userId: string): string[] | null {
  if (!shownSeed || shownSeed.userId !== userId) return null;
  return shownSeed.words;
}

export function clearShownSeed(): void {
  shownSeed = null;
}

/** Wavelength returns the seed once. This flag records the word check. It does not store the words. */
export function isSeedConfirmed(userId: string): boolean {
  if (typeof localStorage === "undefined" || !userId) return false;
  return localStorage.getItem(confirmedKey(userId)) === "1";
}

export function markSeedConfirmed(userId: string): void {
  if (typeof localStorage === "undefined" || !userId) return;
  localStorage.removeItem(`${SAVED_WORDS}:${userId}`);
  localStorage.setItem(confirmedKey(userId), "1");
  clearShownSeed();
}

/** Drop any seed words this app saved earlier. The SDK says not to persist them. */
export function discardStoredSeeds(): void {
  if (typeof localStorage === "undefined") return;
  const keys: string[] = [];
  for (let index = 0; index < localStorage.length; index += 1) {
    const key = localStorage.key(index);
    if (key?.startsWith(`${SAVED_WORDS}:`)) keys.push(key);
  }
  for (const key of keys) localStorage.removeItem(key);
}