import { describe, expect, test } from "bun:test";
import { main } from "../src/cli";
import { createLink } from "../src/links";
import { LinkStore } from "../src/store";
import { tmpStorePath } from "./helpers";

function run(args: string[], env: Record<string, string>) {
  const lines: string[] = [];
  const code = main(args, env, (line) => lines.push(line));
  return { code, lines };
}

describe("cli", () => {
  test("add then list", () => {
    const env = { LINKS_FILE: tmpStorePath(), DEFAULT_TTL_DAYS: "0" };
    const added = run(["add", "https://example.com/x", "--slug", "docs"], env);
    expect(added.code).toBe(0);
    expect(added.lines).toEqual(["docs -> https://example.com/x"]);
    const listed = run(["list"], env);
    expect(listed.lines).toHaveLength(1);
    expect(listed.lines[0]).toContain("docs");
    expect(listed.lines[0]).toContain("https://example.com/x");
  });

  test("add generates a slug when none is given", () => {
    const env = { LINKS_FILE: tmpStorePath(), SLUG_LENGTH: "8" };
    const added = run(["add", "https://example.com/x"], env);
    expect(added.lines[0]).toMatch(/^[a-z0-9]{8} -> /);
  });

  test("add reports bad input and exits 1", () => {
    const env = { LINKS_FILE: tmpStorePath() };
    expect(run(["add"], env).code).toBe(1);
    expect(run(["add", "not a url"], env).code).toBe(1);
    expect(run(["add", "https://example.com/x", "--slug", "api"], env).code).toBe(1);
    run(["add", "https://example.com/x", "--slug", "docs"], env);
    expect(run(["add", "https://example.com/y", "--slug", "docs"], env).code).toBe(1);
  });

  test("add --ttl sets an expiry and list shows it", () => {
    const env = { LINKS_FILE: tmpStorePath(), DEFAULT_TTL_DAYS: "0" };
    const added = run(["add", "https://example.com/x", "--slug", "sale", "--ttl", "14"], env);
    expect(added.code).toBe(0);
    expect(added.lines[0]).toMatch(/^sale -> https:\/\/example\.com\/x \(expires \d{4}-/);
    run(["add", "https://example.com/y", "--slug", "docs"], env);
    const listed = run(["list"], env).lines;
    expect(listed.find((line) => line.startsWith("docs"))).toContain("never");
    expect(listed.find((line) => line.startsWith("sale"))).not.toContain("never");
    expect(run(["add", "https://example.com/z", "--ttl", "soon"], env).code).toBe(1);
  });

  test("purge deletes expired links", () => {
    const env = { LINKS_FILE: tmpStorePath() };
    const store = LinkStore.open(env.LINKS_FILE);
    const created = new Date("2026-01-01T00:00:00.000Z");
    createLink(store, { target: "https://example.com/a", slug: "old", ttlDays: 1 }, { slugLength: 6, defaultTtlDays: 0, now: created });
    createLink(store, { target: "https://example.com/b", slug: "keep" }, { slugLength: 6, defaultTtlDays: 0, now: created });
    expect(run(["purge"], env).lines).toEqual(["purged 1 expired link"]);
    expect(run(["purge"], env).lines).toEqual(["purged 0 expired links"]);
    expect(run(["list"], env).lines).toHaveLength(1);
  });

  test("rm", () => {
    const env = { LINKS_FILE: tmpStorePath() };
    run(["add", "https://example.com/x", "--slug", "docs"], env);
    expect(run(["rm", "docs"], env).code).toBe(0);
    expect(run(["rm", "docs"], env).code).toBe(1);
    expect(run(["list"], env).lines).toEqual([]);
  });

  test("unknown commands print usage and exit 1", () => {
    const result = run(["frobnicate"], { LINKS_FILE: tmpStorePath() });
    expect(result.code).toBe(1);
    expect(result.lines.join("\n")).toContain("usage: hoplink");
  });
});
