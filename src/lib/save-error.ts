export const SAVE_FAILED = "Couldn't save that. Try again.";

/** A dropped connection. The job board ignores these so a background sync stays quiet. */
export function isTransportError(message: string | undefined): boolean {
  return /Failed to fetch|TypeError|NetworkError|Load failed/i.test(message ?? "");
}

/** Keep a sentence the producer already understands. Hide a database error. */
export function producerSaveError(message: string | undefined): string {
  if (!message) return SAVE_FAILED;
  if (/sign in again/i.test(message)) return message;
  if (/not a mainnet/i.test(message)) return message;
  if (/not on the server yet/i.test(message)) return message;
  if (/isn't available yet/i.test(message)) return message;
  if (/pick a username/i.test(message)) return message;
  if (/already posted a song/i.test(message)) return message;
  if (/write a note/i.test(message) || /guides need more room/i.test(message)) return message;
  if (isTransportError(message) || /row-level security|permission denied|check constraint|23514|22001|value too long|new row violates/i.test(message)) {
    return SAVE_FAILED;
  }
  return message;
}
