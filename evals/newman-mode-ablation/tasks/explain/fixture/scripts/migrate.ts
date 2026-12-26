import { copyFileSync, existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { loadConfig } from "../src/config";
import { STORE_VERSION } from "../src/store";

export type MigrateResult =
  | { status: "missing" }
  | { status: "current" }
  | { status: "migrated"; links: number; backup: string };

export function migrateFile(path: string): MigrateResult {
  if (!existsSync(path)) return { status: "missing" };
  const raw = JSON.parse(readFileSync(path, "utf8"));
  if (!Array.isArray(raw)) {
    if (raw !== null && typeof raw === "object" && raw.version === STORE_VERSION) {
      return { status: "current" };
    }
    throw new Error(path + " is neither a version 1 nor a version " + STORE_VERSION + " links file");
  }

  const backup = path + ".v1.bak";
  if (existsSync(backup)) {
    throw new Error(backup + " already exists, move it away first");
  }
  copyFileSync(path, backup);

  const links = new Map<string, unknown>();
  for (const record of raw) {
    if (links.has(record.slug)) continue;
    links.set(record.slug, { ...record, expiresAt: null });
  }
  const tmp = path + ".tmp";
  writeFileSync(tmp, JSON.stringify({ version: STORE_VERSION, links: Object.fromEntries(links) }, null, 2) + "\n");
  renameSync(tmp, path);
  return { status: "migrated", links: links.size, backup };
}

if (import.meta.main) {
  const path = process.argv[2] ?? loadConfig().storePath;
  const result = migrateFile(path);
  if (result.status === "missing") {
    console.log(path + ": no such file, nothing to do");
  } else if (result.status === "current") {
    console.log(path + ": already version " + STORE_VERSION);
  } else {
    console.log(path + ": migrated " + result.links + " links, backup at " + result.backup);
  }
}
