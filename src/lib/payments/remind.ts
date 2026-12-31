/** How often the same person is told that a tip is waiting. */
export const TIP_REMIND_MS = 6 * 60 * 60 * 1000;

export function shouldRemindTip(lastSentAtMs: number | null, now: number): boolean {
  if (lastSentAtMs === null || !Number.isFinite(lastSentAtMs)) return true;
  return now - lastSentAtMs >= TIP_REMIND_MS;
}
