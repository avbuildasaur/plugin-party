#!/usr/bin/env node
/**
 * Download the Wavelength runtime that matches @lightninglabs/wavelength-web.
 * These files are vendor binaries. They are not committed.
 *
 * Source: https://github.com/lightninglabs/wavelength/releases/download/v0.2.1/Wavewalletdk.wasm.tar.gz
 */
import { createWriteStream } from "node:fs";
import { access, copyFile, mkdir } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import path from "node:path";
import { pipeline } from "node:stream/promises";

const exec = promisify(execFile);
const VERSION = "v0.2.1";
const ROOT = process.cwd();
const DEST = path.join(ROOT, "public", "wavewalletdk", VERSION);
const TAR_URL = `https://github.com/lightninglabs/wavelength/releases/download/${VERSION}/Wavewalletdk.wasm.tar.gz`;
const WORKER = path.join(ROOT, "node_modules", "@lightninglabs", "wavelength-web", "dist", "wavewalletdk-worker.js");
const MARKER = path.join(DEST, "sqlite3.js");

async function exists(file) {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}

async function download(url, file) {
  const response = await fetch(url);
  if (!response.ok || !response.body) {
    throw new Error(`Could not download ${url} (${response.status})`);
  }
  await pipeline(response.body, createWriteStream(file));
}

async function main() {
  await mkdir(DEST, { recursive: true });
  const force = process.env.WAVE_FORCE === "1";
  if (!force && (await exists(MARKER)) && (await exists(path.join(DEST, "wavewalletdk.wasm.gz")))) {
    console.log(`[wave] runtime already at public/wavewalletdk/${VERSION}`);
  } else {
    const tar = path.join(DEST, "Wavewalletdk.wasm.tar.gz");
    console.log(`[wave] downloading ${TAR_URL}`);
    await download(TAR_URL, tar);
    await exec("tar", ["-xzf", tar, "-C", DEST]);
    console.log(`[wave] extracted into public/wavewalletdk/${VERSION}`);
  }

  if (!(await exists(WORKER))) {
    throw new Error("Install dependencies first. Missing @lightninglabs/wavelength-web.");
  }
  await copyFile(WORKER, path.join(DEST, "wavewalletdk-worker.js"));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
