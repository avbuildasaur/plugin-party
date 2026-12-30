/** Phones and tablets. The wallet's background worker does not run there. */
export function phoneCannotRunWallet(userAgent: string | null | undefined, maxTouchPoints = 0): boolean {
  const ua = userAgent ?? "";
  if (/iPhone|iPad|iPod|Android|webOS|BlackBerry|IEMobile|Opera Mini/i.test(ua)) return true;
  if (/Macintosh/.test(ua) && maxTouchPoints > 1) return true;
  return false;
}

export function thisDeviceCannotRunWallet(): boolean {
  if (typeof navigator === "undefined") return false;
  return phoneCannotRunWallet(navigator.userAgent, navigator.maxTouchPoints);
}
