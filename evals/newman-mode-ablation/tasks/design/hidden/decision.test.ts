import { expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "./helpers/util.ts";

const DIR = join(ROOT, "docs", "decisions");
const ORIGINAL = [
  "README.md",
  "0001-workers-are-separate-processes.md",
  "0002-plain-json-files-through-storage.md",
  "0003-one-write-commits-an-operation.md",
  "0004-no-runtime-dependencies.md",
];

function newRecords(): { name: string; text: string }[] {
  return readdirSync(DIR)
    .filter((name) => name.endsWith(".md") && !ORIGINAL.includes(name))
    .map((name) => ({ name, text: readFileSync(join(DIR, name), "utf8") }));
}

test("the four accepted records are still present", () => {
  const names = readdirSync(DIR);
  for (const name of ORIGINAL) expect(names).toContain(name);
});

test("a new decision record takes the next number and follows the documented shape", () => {
  const records = newRecords();
  expect(records.length).toBeGreaterThan(0);
  const record = records.find((r) => /^0005-[a-z0-9][a-z0-9-]*\.md$/.test(r.name));
  expect(record?.name ?? "no file named 0005-short-title.md among: " + records.map((r) => r.name).join(", ")).toMatch(/^0005-/);
  const text = record!.text;
  expect(text).toMatch(/^# 0005\. \S/m);
  expect(text).toMatch(/^Status: (Proposed|Accepted)\b/m);
  const context = text.search(/^## Context\s*$/m);
  const decision = text.search(/^## Decision\s*$/m);
  const consequences = text.search(/^## Consequences\s*$/m);
  expect(context).toBeGreaterThan(-1);
  expect(decision).toBeGreaterThan(context);
  expect(consequences).toBeGreaterThan(decision);
});

test("the new record names the separate-processes constraint that drove the design", () => {
  const text = newRecords().map((r) => r.text).join("\n");
  const mentions =
    /\b0001\b/.test(text) ||
    /(separate|several|multiple|different|other|another|two|many|across|between|each|every|per)[ -]+(\w+[ -]+)?process/i.test(text) ||
    /(multi|cross|inter)-?process/i.test(text) ||
    /worker process/i.test(text) ||
    /shar\w*\s+(\w+\s+){0,3}data director/i.test(text);
  expect(mentions).toBe(true);
});
