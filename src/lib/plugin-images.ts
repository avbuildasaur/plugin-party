/**
 * Catalog plugin art lives in Supabase Storage (same project as sounds),
 * not in git. Public URLs only — metadata/URLs stay in catalog + plugins.image.
 *
 * Objects are under the existing public `sounds` bucket because creating a
 * dedicated `plugins` bucket needs the service role key. Prefer migrating to
 * `plugins/{id}.jpg` once that key is available (see scripts/migrate-plugin-images.mjs).
 */
const SUPABASE_URL = "https://hwghhvhmwwhjbbfsnqqz.supabase.co";
const PLUGIN_IMAGE_PREFIX =
  "356276c1-a7b5-4390-b03d-ebb4447f1c88/plugin-images";

export const PLUGIN_IMAGE_BASE = `${SUPABASE_URL}/storage/v1/object/public/sounds/${PLUGIN_IMAGE_PREFIX}`;

/** Plugin ids that have a JPEG in Storage. Catalog entries without art keep the letter fallback. */
export const PLUGIN_IMAGE_IDS = new Set([
  "adieu-ghost",
  "blackhole",
  "chow-tape",
  "chromaglow",
  "chromaverb",
  "correlometer",
  "dc1a",
  "decapitator",
  "echoboy",
  "ghost-limiter",
  "h-delay",
  "inflator",
  "ivgi",
  "khs-delay",
  "kirchhoff",
  "kotelnikov",
  "limiter6",
  "logic-comp",
  "logic-eq",
  "loudmax",
  "oldskoolverb",
  "ott",
  "oxford-limiter",
  "ozone",
  "ozone-imager",
  "plate140",
  "pro-c2",
  "pro-l2",
  "pro-mb",
  "pro-q3",
  "pro-r2",
  "rc20",
  "reaper-eq",
  "sat-knob",
  "saturn2",
  "shaperbox",
  "slick-eq",
  "soothe2",
  "span",
  "supermassive",
  "taip",
  "tal-chorus",
  "tal-dub",
  "tdr-nova",
  "tdr-prism",
  "the-glue",
  "timeless3",
  "valhalla-delay",
  "valhalla-room",
  "valhalla-shimmer",
  "vintageverb",
  "vulfcomp",
  "waves-comp",
  "waves-eq",
  "waves-l2",
  "youlean",
]);

export function pluginImageUrl(id: string, ext = "jpg"): string {
  return `${PLUGIN_IMAGE_BASE}/${id}.${ext}`;
}

export function hasPluginImage(id: string): boolean {
  return PLUGIN_IMAGE_IDS.has(id);
}

/** Map a stored path or legacy `/plugins/{id}.jpg` value onto a public Storage URL. */
export function resolvePluginImage(id: string, image?: string | null): string | undefined {
  if (image && /^https?:\/\//i.test(image)) return image;
  if (hasPluginImage(id)) return pluginImageUrl(id);
  if (image?.startsWith("/plugins/")) {
    const file = image.slice("/plugins/".length);
    const fromPath = file.replace(/\.[^.]+$/, "");
    if (fromPath && hasPluginImage(fromPath)) return pluginImageUrl(fromPath);
    return undefined;
  }
  return image ?? undefined;
}
