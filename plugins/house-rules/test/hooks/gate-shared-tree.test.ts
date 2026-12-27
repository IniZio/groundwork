import { describe, it, expect, afterEach } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

const GATE = path.join(import.meta.dir, "../../src/hooks/gate.ts");
const AUTOFIX_LINE = "house-rules comment-density: auto-removed";

const OVER_BUDGET = Array.from({ length: 20 }, (_, i) =>
  i % 5 === 0 ? `// reason ${i}` : `export const x${i} = ${i};`,
).join("\n") + "\n";

interface Entry {
  type: "assistant" | "user";
  cwd: string;
  timestamp: string;
  message: { content: object[] };
}

const roots: string[] = [];
afterEach(() => {
  for (const r of roots.splice(0)) rmSync(r, { recursive: true, force: true });
});

function git(repo: string, ...args: string[]) {
  return spawnSync("git", args, { cwd: repo, encoding: "utf8" });
}

function setup() {
  const root = realpathSync(mkdtempSync(path.join(os.tmpdir(), "hr-shared-tree-")));
  roots.push(root);
  const repo = path.join(root, "repo");
  mkdirSync(path.join(repo, "src"), { recursive: true });
  git(repo, "init", "-q");
  git(repo, "config", "user.email", "t@t");
  git(repo, "config", "user.name", "t");
  writeFileSync(path.join(repo, "src/mine.ts"), "export const m = 1;\n");
  writeFileSync(path.join(repo, "src/theirs.ts"), "export const t = 1;\n");
  git(repo, "add", "-A");
  git(repo, "commit", "-qm", "init");
  return { root, repo, subDir: path.join(root, "s1", "subagents"), mainTp: path.join(root, "s1.jsonl") };
}

type Fixture = ReturnType<typeof setup>;

let ids = 0;

/** Records a Bash call in `entries` whose window spans whatever `during` does; `command` runs inside it. */
function bash(entries: Entry[], cwd: string, command: string, during?: () => void): void {
  const id = `tu${ids++}`;
  entries.push({ type: "assistant", cwd, timestamp: new Date().toISOString(),
    message: { content: [{ type: "tool_use", id, name: "Bash", input: { command } }] } });
  const r = spawnSync("bash", ["-c", command], { cwd, encoding: "utf8" });
  expect(r.status, r.stderr).toBe(0);
  during?.();
  entries.push({ type: "user", cwd, timestamp: new Date().toISOString(),
    message: { content: [{ type: "tool_result", tool_use_id: id, content: "" }] } });
}

function editEntry(entries: Entry[], cwd: string, file: string): void {
  writeFileSync(file, OVER_BUDGET);
  entries.push({ type: "assistant", cwd, timestamp: new Date().toISOString(),
    message: { content: [{ type: "tool_use", id: `tu${ids++}`, name: "Edit",
      input: { file_path: file, old_string: "x", new_string: "y" } }] } });
}

function pythonWrite(rel: string, mode: "append" | "create"): string {
  const body = mode === "append" ? "s = open(p).read()\ns += C\n" : "s = C\n";
  return [
    `python3 - <<'E'`,
    `p = ${JSON.stringify(rel)}`,
    `C = ${JSON.stringify(OVER_BUDGET)}`,
    body.trimEnd(),
    `open(p, 'w').write(s)`,
    `E`,
  ].join("\n");
}

function writeTranscript(file: string, entries: Entry[]): void {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, entries.map((e) => JSON.stringify(e)).join("\n") + "\n");
}

function runGate(fx: Fixture, payload: Record<string, string>) {
  const tmp = path.join(fx.root, "tmp");
  const env: NodeJS.ProcessEnv = { ...process.env, TMPDIR: tmp };
  delete env.CLAUDE_PROJECT_DIR;
  delete env.CLAUDE_CODE_ENTRYPOINT;
  mkdirSync(tmp, { recursive: true });
  const blockFile = path.join(tmp, "house-rules", "s1", "stop-block.txt");
  rmSync(blockFile, { force: true });
  const r = spawnSync("bun", [GATE], { cwd: fx.repo, env, encoding: "utf8", input: JSON.stringify(payload) });
  const out: { decision?: string; reason?: string; hookSpecificOutput?: { additionalContext?: string } } =
    r.stdout.trim() ? JSON.parse(r.stdout) : {};
  let report = "";
  try { report = readFileSync(blockFile, "utf8"); } catch { /* no block */ }
  return { r, out, context: out.hookSpecificOutput?.additionalContext ?? "", report };
}

function subagentStop(fx: Fixture, agent: string, entries: Entry[]) {
  writeTranscript(fx.mainTp, []);
  const agentTp = path.join(fx.subDir, `agent-${agent}.jsonl`);
  writeTranscript(agentTp, entries);
  return runGate(fx, {
    hook_event_name: "SubagentStop", session_id: "s1", agent_id: agent,
    transcript_path: fx.mainTp, agent_transcript_path: agentTp, cwd: fx.repo,
  });
}

function expectAllowedWithout(res: ReturnType<typeof runGate>, file: string): void {
  expect(res.r.status).toBe(0);
  expect(res.out.decision).toBeUndefined();
  expect(res.r.stdout).not.toContain(file);
  expect(res.report).toBe("");
}

function expectBlockedByWindow(res: ReturnType<typeof runGate>, file: string): void {
  expect(res.r.status).toBe(0);
  expect(res.out.decision).toBe("block");
  expect(res.out.reason).toContain(file);
  expect(res.report).toContain(`${file} (via window):`);
  expect(res.report).toContain("not auto-trimmed");
  expect(res.context).not.toContain(AUTOFIX_LINE);
}

describe("gate: agents sharing one working tree", () => {
  it("a sibling's Bash write inside my Bash window is the sibling's, and is blocked, not trimmed", () => {
    const fx = setup();
    const theirs = path.join(fx.repo, "src/theirs.ts");
    const a: Entry[] = [];
    const b: Entry[] = [];
    bash(a, fx.repo, "sleep 1", () => bash(b, fx.repo, pythonWrite("src/theirs.ts", "append")));
    const written = readFileSync(theirs, "utf8");

    expectAllowedWithout(subagentStop(fx, "aaa", a), theirs);
    expect(readFileSync(theirs, "utf8")).toBe(written);

    writeTranscript(path.join(fx.subDir, "agent-aaa.jsonl"), a);
    expectBlockedByWindow(subagentStop(fx, "bbb", b), theirs);
    expect(readFileSync(theirs, "utf8")).toBe(written);
  }, 20000);

  it("a sibling's Edit inside my Bash window is the sibling's, and its own gate fixes it", () => {
    const fx = setup();
    const theirs = path.join(fx.repo, "src/theirs.ts");
    const a: Entry[] = [];
    const b: Entry[] = [];
    bash(a, fx.repo, "sleep 1", () => editEntry(b, fx.repo, theirs));

    writeTranscript(path.join(fx.subDir, "agent-bbb.jsonl"), b);
    expectAllowedWithout(subagentStop(fx, "aaa", a), theirs);
    expect(readFileSync(theirs, "utf8")).toBe(OVER_BUDGET);

    const res = subagentStop(fx, "bbb", b);
    expect(res.r.status).toBe(0);
    expect(res.context).toContain(AUTOFIX_LINE);
    expect(res.context).toContain(`${theirs}: removed`);
    expect(readFileSync(theirs, "utf8")).not.toBe(OVER_BUDGET);
  }, 20000);

  it("a file my own Bash call writes and names is gated for me, blocked not trimmed", () => {
    const fx = setup();
    const fresh = path.join(fx.repo, "src/fresh.ts");
    const a: Entry[] = [];
    bash(a, fx.repo, pythonWrite("src/fresh.ts", "create"));

    expectBlockedByWindow(subagentStop(fx, "aaa", a), fresh);
    expect(readFileSync(fresh, "utf8")).toBe(OVER_BUDGET);
  }, 20000);

  it("Stop: a write by another process inside the lead's long Bash window is not the lead's", () => {
    const fx = setup();
    const theirs = path.join(fx.repo, "src/theirs.ts");
    const lead: Entry[] = [];
    bash(lead, fx.repo, "sleep 1", () => writeFileSync(theirs, OVER_BUDGET));
    writeTranscript(fx.mainTp, lead);

    const res = runGate(fx, { hook_event_name: "Stop", session_id: "s1", transcript_path: fx.mainTp, cwd: fx.repo });

    expectAllowedWithout(res, theirs);
    expect(readFileSync(theirs, "utf8")).toBe(OVER_BUDGET);
  }, 20000);
});
