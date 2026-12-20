import { describe, it, expect } from "bun:test";
import { Glob } from "bun";
import { statSync } from "node:fs";
import { join } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname;
const DEFAULT_BYTES = 10_000;
const BYTES = new Map([["skills/newman-mode/SKILL.md", 16_000]]);

// Every session that loads a skill pays for its bytes, so growth must be a decision, not drift.
describe("skill size budgets", () => {
  const files = [...new Glob("skills/**/*.md").scanSync(ROOT)].sort();

  it("finds the skills", () => {
    expect(files).toContain("skills/newman-mode/SKILL.md");
  });

  for (const file of files) {
    const cap = BYTES.get(file) ?? DEFAULT_BYTES;
    it(`${file} is at most ${cap} bytes`, () => {
      const size = statSync(join(ROOT, file)).size;
      if (size > cap) {
        throw new Error(`${file} is ${size} bytes, ${size - cap} over. Cut text with /groundwork:reflect-newman-mode prune.`);
      }
    });
  }
});
