import { expect, test } from "bun:test";
import { readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createExclusive, listNames, readJson, writeAtomic } from "../src/storage.ts";
import { freshDir } from "./helpers.ts";

test("writeAtomic replaces a file and leaves no temp file", () => {
  const dir = freshDir();
  const path = join(dir, "a", "one.json");
  writeAtomic(path, { n: 1 });
  writeAtomic(path, { n: 2 });
  expect(readJson<{ n: number }>(path)).toEqual({ n: 2 });
  expect(readdirSync(join(dir, "a"))).toEqual(["one.json"]);
});

test("createExclusive creates once and keeps the first content", () => {
  const dir = freshDir();
  const path = join(dir, "b", "one.json");
  expect(createExclusive(path, { n: 1 })).toBe(true);
  expect(createExclusive(path, { n: 2 })).toBe(false);
  expect(readJson<{ n: number }>(path)).toEqual({ n: 1 });
  expect(readdirSync(join(dir, "b"))).toEqual(["one.json"]);
});

test("readJson gives undefined for a missing file", () => {
  expect(readJson(join(freshDir(), "nope.json"))).toBeUndefined();
});

test("listNames ignores temp files and missing directories", () => {
  const dir = freshDir();
  writeAtomic(join(dir, "b.json"), {});
  writeAtomic(join(dir, "a.json"), {});
  writeFileSync(join(dir, "a.json.123.abcd.tmp"), "{");
  expect(listNames(dir)).toEqual(["a.json", "b.json"]);
  expect(listNames(join(dir, "missing"))).toEqual([]);
});
