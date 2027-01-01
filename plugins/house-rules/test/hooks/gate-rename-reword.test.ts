import { describe, it, expect, beforeEach, afterEach } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

// A codemod that renames a file and rewords its comments must not score those comments as new.
const GATE_PATH = path.join(import.meta.dir, "../../src/hooks/gate.ts");

function git(dir: string, ...args: string[]): string {
  const r = spawnSync("git", ["-C", dir, ...args], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(`git ${args.join(" ")}: ${r.stderr}`);
  return r.stdout;
}

function initRepo(dir: string): void {
  git(dir, "init", "-q", "-b", "main");
  git(dir, "config", "user.email", "test@test.com");
  git(dir, "config", "user.name", "Test");
  git(dir, "config", "commit.gpgsign", "false");
}

const tail = Array.from({ length: 60 }, (_, i) => `export const k${i} = ${i};`);

const BASE = [
  "import { store } from './store.js';",
  "",
  "// Reads the draft from the store before any edit.",
  "export function readDraft(id: string): string {",
  "  return store.get(id) ?? '';",
  "}",
  "",
  "export function editDraft(id: string, text: string): void {",
  "  /* Replaces the one place old text occurs in the live draft, creating the",
  "     draft from the latest version when none exists. */",
  "  store.set(id, text);",
  "}",
  "",
  "export function findDraft(id: string): string | undefined {",
  "  // With no draft anywhere, check against the latest version first, so a wrong",
  "  // id creates no draft.",
  "  return store.get(id);",
  "}",
  "",
  ...tail,
];

// One or two words changed per comment line, and both multi-line comments rewrapped.
const RENAMED = [
  "import { store } from './store.js';",
  "",
  "// Reads the live version from the store before any edit.",
  "export function readLiveVersion(id: string): string {",
  "  return store.get(id) ?? '';",
  "}",
  "",
  "export function editLiveVersion(id: string, text: string): void {",
  "  /* Replaces the one place old text occurs in the live version, creating",
  "     the live version from the latest version when none exists. */",
  "  store.set(id, text);",
  "}",
  "",
  "export function findLiveVersion(id: string): string | undefined {",
  "  // With no live version anywhere, check against the latest version first, so",
  "  // a wrong id creates no live version.",
  "  return store.get(id);",
  "}",
  "",
  ...tail,
];

const text = (lines: string[]) => lines.join("\n") + "\n";

/** A transcript whose only tool call is one Bash codemod run spanning the file writes: the gate attributes by timing. */
function bashTranscript(dir: string, fileName: string, startMs: number, endMs: number): string {
  const tp = path.join(dir, "transcript.jsonl");
  const use = {
    type: "assistant",
    timestamp: new Date(startMs).toISOString(),
    cwd: dir,
    message: { content: [{ type: "tool_use", id: "toolu_1", name: "Bash", input: { command: `bun codemod.ts ${fileName}` } }] },
  };
  const result = {
    type: "user",
    timestamp: new Date(endMs).toISOString(),
    cwd: dir,
    message: { content: [{ type: "tool_result", tool_use_id: "toolu_1", content: "ok" }] },
  };
  writeFileSync(tp, JSON.stringify(use) + "\n" + JSON.stringify(result) + "\n");
  return tp;
}

interface GateOutcome { decision: string | undefined; report: string; stdout: string }

function runGate(dir: string, tp: string): GateOutcome {
  const r = spawnSync("bun", [GATE_PATH], {
    input: JSON.stringify({ hook_event_name: "Stop", session_id: `rr-${Date.now()}-${Math.random().toString(36).slice(2)}`, transcript_path: tp, cwd: dir }),
    env: { ...process.env, TMPDIR: dir },
    encoding: "utf8",
  });
  const stdout = r.stdout ?? "";
  const out: { decision?: string; reason?: string } = stdout.trim() ? JSON.parse(stdout.trim()) : {};
  const reason = out.reason ?? "";
  const listPath = reason.match(/full list: (\S+)/)?.[1];
  const report = listPath ? readFileSync(listPath, "utf8") : reason;
  return { decision: out.decision, report, stdout };
}

/** Commits BASE as the given file, runs change() inside a Bash window, and returns the gate's outcome. */
function scenario(dir: string, baseName: string, postName: string, change: () => void): GateOutcome {
  writeFileSync(path.join(dir, baseName), text(BASE));
  git(dir, "add", "-A");
  git(dir, "commit", "-q", "-m", "base");
  const start = Date.now();
  change();
  return runGate(dir, bashTranscript(dir, postName, start, Date.now()));
}

describe("gate: comments a rename or reword carries over are not new", () => {
  let dir: string;
  beforeEach(() => { dir = mkdtempSync(path.join(os.tmpdir(), "hr-rename-reword-")); initRepo(dir); });
  afterEach(() => { rmSync(dir, { recursive: true, force: true }); });

  it("renamed file with every comment reworded, committed on a branch: not counted, no block", () => {
    const r = scenario(dir, "drafts.ts", "live_versions.ts", () => {
      git(dir, "switch", "-q", "-c", "live-rename");
      git(dir, "mv", "drafts.ts", "live_versions.ts");
      writeFileSync(path.join(dir, "live_versions.ts"), text(RENAMED));
      git(dir, "commit", "-q", "-am", "rename");
    });
    expect(r.decision).not.toBe("block");
    expect(r.stdout).not.toContain("comment-density");
  });

  it("renamed file plus three new comment lines in 20 added lines: counts exactly three", () => {
    const post = [
      ...RENAMED.slice(0, 19),
      "// Keys stay numbered so a diff shows which one moved.",
      ...Array.from({ length: 4 }, (_, i) => `export const n${i} = ${i};`),
      "// The store is flushed by its owner, never here.",
      ...Array.from({ length: 5 }, (_, i) => `export const m${i} = ${i};`),
      "// Thirty is the cap the importer accepts.",
      ...RENAMED.slice(19),
    ];
    const r = scenario(dir, "drafts.ts", "live_versions.ts", () => {
      git(dir, "mv", "drafts.ts", "live_versions.ts");
      writeFileSync(path.join(dir, "live_versions.ts"), text(post));
    });
    expect(r.decision).toBe("block");
    expect(r.report).toContain("live_versions.ts");
    expect(r.report).toContain("(3 comments in 20 added lines; rows 20, 25, 31)");
  });

  it("reworded comments in a file that was not renamed: not counted, no block", () => {
    const r = scenario(dir, "drafts.ts", "drafts.ts", () => {
      writeFileSync(path.join(dir, "drafts.ts"), text(RENAMED));
    });
    expect(r.decision).not.toBe("block");
    expect(r.stdout).not.toContain("comment-density");
  });

  it("a new comment far from the comment the change deleted: counted", () => {
    const post = [...BASE.filter(l => l !== "// Reads the draft from the store before any edit."), "// Thirty is the cap the importer accepts."];
    const r = scenario(dir, "drafts.ts", "drafts.ts", () => {
      writeFileSync(path.join(dir, "drafts.ts"), text(post));
    });
    expect(r.decision).toBe("block");
    expect(r.report).toContain("(1 comment in 1 added line; rows 79)");
  });

  it("positive control: new comments over the cap in an existing file still block", () => {
    const post = [
      ...BASE,
      "// First new note.",
      "// Second new note.",
      "// Third new note.",
      "export const z0 = 0;",
      "export const z1 = 1;",
    ];
    const r = scenario(dir, "drafts.ts", "drafts.ts", () => {
      writeFileSync(path.join(dir, "drafts.ts"), text(post));
    });
    expect(r.decision).toBe("block");
    expect(r.report).toContain("60.0/100 (3 comments in 5 added lines; rows 80-82)");
  });
});
