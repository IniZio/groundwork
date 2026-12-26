import { describe, expect, test } from "bun:test";
import { main } from "../src/cli";
import { tmpStorePath } from "./helpers";

function run(args: string[], env: Record<string, string>) {
  const lines: string[] = [];
  const code = main(args, env, (line) => lines.push(line));
  return { code, lines };
}

describe("cli", () => {
  test("add then list", () => {
    const env = { LINKS_FILE: tmpStorePath() };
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
