#!/usr/bin/env node
/**
 * One-shot (or re-run) uploader for catalog plugin images → Supabase Storage.
 *
 * Default target matches src/lib/plugin-images.ts: the public `sounds` bucket
 * under `<MIGRATE_USER_ID>/plugin-images/`, because the publishable key cannot
 * create a dedicated `plugins` bucket (needs service role).
 *
 * Usage:
 *   SUPABASE_URL=… SUPABASE_ANON_KEY=… \
 *   MIGRATE_EMAIL=… MIGRATE_PASSWORD=… \
 *   node scripts/migrate-plugin-images.mjs [sourceDir]
 *
 * Optional upgrade path (service role):
 *   SUPABASE_SERVICE_ROLE_KEY=… MIGRATE_BUCKET=plugins MIGRATE_PREFIX= \
 *   node scripts/migrate-plugin-images.mjs
 *
 * Never commit service-role keys or migrate passwords.
 */
import { createClient } from "@supabase/supabase-js";
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join, extname } from "node:path";

const url = process.env.SUPABASE_URL ?? "https://hwghhvhmwwhjbbfsnqqz.supabase.co";
const anon = process.env.SUPABASE_ANON_KEY ?? "sb_publishable_NZMty2-sltAJOqTUfZzxLQ_0OoABn-P";
const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
const email = process.env.MIGRATE_EMAIL;
const password = process.env.MIGRATE_PASSWORD;
const bucket = process.env.MIGRATE_BUCKET ?? "sounds";
const sourceDir = process.argv[2] ?? "public/plugins";

if (!existsSync(sourceDir)) {
  console.error(`Source dir missing: ${sourceDir}`);
  process.exit(1);
}

const sb = createClient(url, service || anon);

let objectPrefix = process.env.MIGRATE_PREFIX;
if (objectPrefix == null) {
  if (service && bucket === "plugins") {
    objectPrefix = "";
  } else {
    if (!email || !password) {
      console.error("Set MIGRATE_EMAIL + MIGRATE_PASSWORD (or SUPABASE_SERVICE_ROLE_KEY with MIGRATE_BUCKET=plugins).");
      process.exit(1);
    }
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error || !data.user) {
      console.error("Auth failed:", error?.message ?? "no user");
      process.exit(1);
    }
    objectPrefix = `${data.user.id}/plugin-images`;
  }
}

if (service && bucket === "plugins") {
  const { data: buckets } = await sb.storage.listBuckets();
  if (!buckets?.some((b) => b.id === "plugins")) {
    const { error } = await sb.storage.createBucket("plugins", { public: true });
    if (error) {
      console.error("createBucket(plugins) failed:", error.message);
      process.exit(1);
    }
    console.log("Created public bucket: plugins");
  }
}

const files = readdirSync(sourceDir).filter((f) => /\.(jpe?g|png|webp)$/i.test(f));
console.log(`Uploading ${files.length} files → ${bucket}/${objectPrefix || "(root)"}`);

let ok = 0;
let fail = 0;
for (const file of files) {
  const body = readFileSync(join(sourceDir, file));
  const path = objectPrefix ? `${objectPrefix.replace(/\/$/, "")}/${file}` : file;
  const ext = extname(file).toLowerCase();
  const contentType = ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : "image/jpeg";
  const { error } = await sb.storage.from(bucket).upload(path, body, { contentType, upsert: true });
  if (error) {
    console.error("FAIL", file, error.message);
    fail++;
  } else {
    const { data } = sb.storage.from(bucket).getPublicUrl(path);
    console.log("OK", file, data.publicUrl);
    ok++;
  }
}

const base = `${url}/storage/v1/object/public/${bucket}/${objectPrefix ? objectPrefix.replace(/\/$/, "") : ""}`.replace(
  /\/$/,
  "",
);
console.log(JSON.stringify({ ok, fail, bucket, prefix: objectPrefix, base }, null, 2));
if (fail) process.exit(1);
