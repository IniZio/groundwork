import { describe, test, expect } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { makeRepo, runPluginHook } from "./commit-sandbox.js";

const LONG = Array.from({ length: 30 }, (_, i) => `word${i}`).join(" ") + ".";

interface WriteInput { file_path: string; content?: string; old_string?: string; new_string?: string }

function advise(repo: string, tool_name: string, tool_input: WriteInput) {
  const r = runPluginHook("PostToolUse", "doc-prose-advisory.ts", repo, { tool_name, tool_input });
  const out = r.stdout.trim() === "" ? null : JSON.parse(r.stdout).hookSpecificOutput;
  return { out, exit: r.exit };
}

describe("doc prose advisory", () => {
  test("a Write of docs/x.md with a 30-word sentence names it in additionalContext", () => {
    const repo = makeRepo({ rules: { "pr-body": "error" } });
    const r = advise(repo, "Write", { file_path: `${repo}/docs/x.md`, content: `# Title\n\n${LONG}\n` });
    expect(r.exit).toBe(0);
    expect(r.out.hookEventName).toBe("PostToolUse");
    expect(r.out.additionalContext).toContain("sentence has 30 words");
    expect(r.out.additionalContext).toContain("word0 word1");
    expect(r.out).not.toHaveProperty("permissionDecision");
  });

  test("a doc page does not need the PR headings", () => {
    const repo = makeRepo({ rules: { "pr-body": "error" } });
    expect(advise(repo, "Write", { file_path: `${repo}/doc/y.md`, content: "# Title\n\nShort.\n" }).out).toBeNull();
  });

  test("an Edit is checked on its new_string, and README.md counts", () => {
    const repo = makeRepo({ rules: { "pr-body": "error" } });
    const r = advise(repo, "Edit", { file_path: `${repo}/README.md`, old_string: "a", new_string: "One; two." });
    expect(r.out.additionalContext).toContain("semicolon");
  });

  test("an Edit inside a fenced block or a table is read with the file's context", () => {
    const repo = makeRepo({ rules: { "pr-body": "error" } });
    const yaml = "result: pull_request\ngates:\n  plan:\n    approval: none";
    const row = `| a | ${LONG} |`;
    mkdirSync(`${repo}/docs`, { recursive: true });
    writeFileSync(`${repo}/docs/z.md`, `# Title\n\n\`\`\`yaml\n${yaml}\n\`\`\`\n\n| k | v |\n| - | - |\n${row}\n`);
    expect(advise(repo, "Edit", { file_path: `${repo}/docs/z.md`, old_string: "x", new_string: yaml }).out).toBeNull();
    expect(advise(repo, "Edit", { file_path: `${repo}/docs/z.md`, old_string: "x", new_string: row }).out).toBeNull();
  });

  test("an Edit whose prose breaks a rule in the written file is still reported", () => {
    const repo = makeRepo({ rules: { "pr-body": "error" } });
    mkdirSync(`${repo}/docs`, { recursive: true });
    writeFileSync(`${repo}/docs/w.md`, "# Title\n\nOne; two.\n");
    const r = advise(repo, "Edit", { file_path: `${repo}/docs/w.md`, old_string: "x", new_string: "One; two." });
    expect(r.out.additionalContext).toContain("semicolon");
  });

  test("a file outside doc paths, or a repo without the rule, gets no advisory", () => {
    const repo = makeRepo({ rules: { "pr-body": "error" } });
    expect(advise(repo, "Write", { file_path: `${repo}/notes/x.md`, content: LONG }).out).toBeNull();
    const off = makeRepo({ rules: { "pr-body": "off" } });
    expect(advise(off, "Write", { file_path: `${off}/docs/x.md`, content: LONG }).out).toBeNull();
  });
});
