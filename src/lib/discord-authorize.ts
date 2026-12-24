import { createServerFn } from "@tanstack/react-start";

const AUTHORIZE = "https://hwghhvhmwwhjbbfsnqqz.supabase.co/auth/v1/authorize";

function allowedAuthorizeUrl(input: string): string | null {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    return null;
  }
  if (`${url.origin}${url.pathname}` !== AUTHORIZE) return null;
  if (url.searchParams.get("provider") !== "discord") return null;
  return url.toString();
}

/** Turn Supabase's Discord start URL into the discord.com authorize link. */
export const resolveDiscordAuthorize = createServerFn({ method: "POST" })
  .validator((input: { url: string }) => input)
  .handler(async ({ data }): Promise<{ url: string | null }> => {
    const start = allowedAuthorizeUrl(data.url);
    if (!start) return { url: null };
    const response = await fetch(start, { redirect: "manual" });
    const location = response.headers.get("location");
    if (!location) return { url: null };
    const next = new URL(location, start);
    if (next.hostname !== "discord.com" && next.hostname !== "discordapp.com") return { url: null };
    if (!next.pathname.endsWith("/oauth2/authorize")) return { url: null };
    return { url: next.toString() };
  });
