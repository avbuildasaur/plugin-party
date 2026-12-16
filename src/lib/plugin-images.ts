/**
 * Catalog plugin art lives in Supabase Storage (same project as sounds),
 * not in git. Public URLs only — metadata stays in seed / future DB rows.
 *
 * Objects are under the existing public `sounds` bucket because creating a
 * dedicated `plugins` bucket needs the service role key. Prefer migrating to
 * `plugins/{id}.jpg` once that key is available (see scripts/migrate-plugin-images.mjs).
 */
const SUPABASE_URL = "https://hwghhvhmwwhjbbfsnqqz.supabase.co";
const PLUGIN_IMAGE_PREFIX =
  "356276c1-a7b5-4390-b03d-ebb4447f1c88/plugin-images";

export const PLUGIN_IMAGE_BASE = `${SUPABASE_URL}/storage/v1/object/public/sounds/${PLUGIN_IMAGE_PREFIX}`;

export function pluginImageUrl(id: string, ext = "jpg"): string {
  return `${PLUGIN_IMAGE_BASE}/${id}.${ext}`;
}
