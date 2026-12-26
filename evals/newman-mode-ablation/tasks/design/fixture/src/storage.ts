import { linkSync, mkdirSync, readFileSync, readdirSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { dirname } from "node:path";

export const CRASH_EXIT_CODE = 86;

let writeCount = 0;

function drillAt(point: "mid" | "after"): boolean {
  const match = /^(mid|after):(\d+)$/.exec(process.env.JOBQ_CRASH ?? "");
  if (!match) return false;
  return match[1] === point && Number(match[2]) === writeCount;
}

function crash(): never {
  process.exit(CRASH_EXIT_CODE);
}

function errorCode(error: unknown): string | undefined {
  return (error as { code?: string } | null)?.code;
}

function writeTemp(path: string, value: unknown): string {
  mkdirSync(dirname(path), { recursive: true });
  const text = JSON.stringify(value) + "\n";
  const temp = path + "." + process.pid + "." + randomBytes(4).toString("hex") + ".tmp";
  if (drillAt("mid")) {
    writeFileSync(temp, text.slice(0, Math.floor(text.length / 2)), { flag: "wx" });
    crash();
  }
  writeFileSync(temp, text, { flag: "wx" });
  return temp;
}

export function writeAtomic(path: string, value: unknown): void {
  writeCount += 1;
  const temp = writeTemp(path, value);
  renameSync(temp, path);
  if (drillAt("after")) crash();
}

export function createExclusive(path: string, value: unknown): boolean {
  writeCount += 1;
  const temp = writeTemp(path, value);
  let created = true;
  try {
    linkSync(temp, path);
  } catch (error) {
    if (errorCode(error) !== "EEXIST") {
      unlinkSync(temp);
      throw error;
    }
    created = false;
  }
  unlinkSync(temp);
  if (drillAt("after")) crash();
  return created;
}

export function readJson<T>(path: string): T | undefined {
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch (error) {
    if (errorCode(error) === "ENOENT") return undefined;
    throw error;
  }
  return JSON.parse(text) as T;
}

export function listNames(dir: string): string[] {
  let names: string[];
  try {
    names = readdirSync(dir);
  } catch (error) {
    if (errorCode(error) === "ENOENT") return [];
    throw error;
  }
  return names.filter((name) => name.endsWith(".json")).sort();
}
