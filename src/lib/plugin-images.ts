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
  "abdd17ff-e472-48c5-bdcf-2a2da4a47a4a/plugin-images";

export const PLUGIN_IMAGE_BASE = `${SUPABASE_URL}/storage/v1/object/public/sounds/${PLUGIN_IMAGE_PREFIX}`;

/** Plugin ids that have a JPEG in Storage. Catalog entries without art keep the letter fallback. */
export const PLUGIN_IMAGE_IDS = new Set([
  "ableton-echo",
  "ableton-glue",
  "ableton-saturator",
  "adaptive-limiter",
  "adieu-ghost",
  "alchemy",
  "alterboy",
  "auto-filter",
  "autotune",
  "blackhole",
  "blood-overdrive",
  "chow-tape",
  "chromaglow",
  "chromaverb",
  "cla-76",
  "correlometer",
  "dc1a",
  "decapitator",
  "drum-buss",
  "echoboy",
  "edison",
  "eq-eight",
  "fast-dist",
  "flex",
  "fpc",
  "fresh-air",
  "fruity-delay",
  "fruity-eq2",
  "fruity-limiter",
  "fruity-reverb",
  "ghost-limiter",
  "gross-beat",
  "h-delay",
  "halftime",
  "hybrid-reverb",
  "inflator",
  "ivgi",
  "khs-delay",
  "kickstart",
  "kirchhoff",
  "kontakt",
  "kotelnikov",
  "limiter6",
  "logic-comp",
  "logic-eq",
  "logic-subbass",
  "logic-tape-delay",
  "loudmax",
  "massive",
  "maximus",
  "oldskoolverb",
  "omnisphere",
  "operator",
  "ott",
  "oxford-limiter",
  "ozone",
  "ozone-imager",
  "phat-fx",
  "pitcher",
  "plate140",
  "pro-c2",
  "pro-l2",
  "pro-mb",
  "pro-q3",
  "pro-r2",
  "rbass",
  "rc20",
  "reaper-eq",
  "redux",
  "retro-synth",
  "sat-knob",
  "saturn2",
  "sausage",
  "serato-sample",
  "serum",
  "shaperbox",
  "slicex",
  "slick-eq",
  "soothe2",
  "soundgoodizer",
  "space-designer",
  "span",
  "sublab",
  "supermassive",
  "sytrus",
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
  "vintage-clav",
  "vintageverb",
  "vinyl-distortion",
  "vital",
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
