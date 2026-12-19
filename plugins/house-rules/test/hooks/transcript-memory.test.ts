import { describe, it, expect, beforeAll, afterAll } from "bun:test";
import { closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync, writeSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { parseTranscript, readTranscript } from "../../src/hooks/lib/transcript.js";

const PLUGIN = path.resolve(import.meta.dir, "../..");
const GUARD = path.join(PLUGIN, "src/hooks/guard.ts");
const SRC = path.join(PLUGIN, "src/hooks/lib");
const CHUNK = 1 << 20;
const BASE = "export function add(a: number, b: number): number {\n  return a + b;\n}\n";
const OVER_BUDGET = Array.from({ length: 20 }, (_, i) =>
  i % 5 === 0 ? "// reason " + i : "export const x" + i + " = " + i + ";",
).join("\n") + "\n";
const FILLER_LINES = 140;

let root = "";
let repo = "";
let target = "";
let bigTranscript = "";
let tinyTranscript = "";
let firstTimestamp = "";
let expectedEntries = 0;
let commit = "";

function git(cwd: string, ...args: string[]): string {
  const r = spawnSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...args], { cwd, encoding: "utf8" });
  expect(r.status, "git " + args.join(" ") + ": " + r.stderr).toBe(0);
  return r.stdout.trim();
}

beforeAll(() => {
  root = realpathSync(mkdtempSync(path.join(os.tmpdir(), "hr-transcript-memory-")));
  repo = path.join(root, "repo");
  mkdirSync(path.join(repo, "src"), { recursive: true });
  git(repo, "init", "-q", "-b", "main");
  target = path.join(repo, "src/a.ts");
  writeFileSync(target, BASE);
  git(repo, "add", "-A");
  git(repo, "commit", "-qm", "init");
  commit = git(repo, "rev-parse", "HEAD");

  const t0 = Date.now() + 2000;
  firstTimestamp = new Date(t0).toISOString();
  const first = JSON.stringify({ type: "user", timestamp: firstTimestamp, cwd: repo, message: { content: "hello" } });
  tinyTranscript = path.join(root, "tiny.jsonl");
  writeFileSync(tinyTranscript, first + "\n");

  const unit = "tool output — naïve café 漢字 line of text 0123456789\n";
  const filler = unit.repeat(Math.ceil((1 << 20) / unit.length)).slice(0, 1 << 20);
  const stamp = (i: number) => new Date(t0 + i * 1000).toISOString();
  const result = (id: string, i: number) => JSON.stringify({ type: "user", timestamp: stamp(i), cwd: repo,
    message: { content: [{ type: "tool_result", tool_use_id: id, content: filler }] } }) + "\n";
  const use = (id: string, name: string, input: { file_path?: string; old_string?: string; new_string?: string; command?: string }, i: number) => JSON.stringify({ type: "assistant", timestamp: stamp(i), cwd: repo,
    message: { content: [{ type: "tool_use", id, name, input }] } }) + "\n";
  bigTranscript = path.join(root, "big.jsonl");
  const fd = openSync(bigTranscript, "w");
  writeSync(fd, first + "\n");
  expectedEntries = 1;
  for (let i = 1; i <= FILLER_LINES; i++) {
    if (i % 20 === 0) {
      writeSync(fd, use("e" + i, "Edit", { file_path: target, old_string: BASE, new_string: BASE + OVER_BUDGET }, i));
      writeSync(fd, use("b" + i, "Bash", { command: "echo " + i }, i));
      expectedEntries += 2;
    }
    writeSync(fd, result(i % 20 === 0 ? "b" + i : "f" + i, i));
    expectedEntries += 1;
  }
  closeSync(fd);
}, 60_000);

afterAll(() => { rmSync(root, { recursive: true, force: true }); });

/**
 * Runs args in a child of a fresh small launcher, because fork hands a child its parent's peak RSS and
 * this test process can hold hundreds of MB. maxRSS comes back in KiB on Linux (calibration test).
 */
const LAUNCHER = [
  "const job = JSON.parse(process.env.LAUNCH_JOB!);",
  "const p = Bun.spawnSync(job.args, { cwd: job.cwd, stdin: job.input === null ? undefined : Buffer.from(job.input) });",
  "console.log(JSON.stringify({ stdout: p.stdout.toString(), stderr: p.stderr.toString(), exit: p.exitCode, maxRssKiB: p.resourceUsage.maxRSS }));",
].join("\n");

function runChild(args: string[], opts: { input?: string; env?: Record<string, string>; cwd?: string } = {}) {
  const job = { args, cwd: opts.cwd, input: opts.input ?? null };
  const p = Bun.spawnSync(["bun", "-e", LAUNCHER], { env: { ...process.env, ...opts.env, LAUNCH_JOB: JSON.stringify(job) } satisfies Record<string, string | undefined> });
  const out = JSON.parse(p.stdout.toString()) as { stdout: string; stderr: string; exit: number; maxRssKiB: number };
  return { stdout: out.stdout, stderr: out.stderr, exit: out.exit, rssMiB: out.maxRssKiB / 1024 };
}

function runScript(code: string, env: Record<string, string>) {
  return runChild(["bun", "-e", code], { env });
}

function guardPayload(transcriptPath: string): string {
  return JSON.stringify({
    hook_event_name: "PreToolUse", tool_name: "Edit", session_id: "s1", cwd: repo, transcript_path: transcriptPath,
    tool_input: { file_path: target, old_string: BASE, new_string: BASE + OVER_BUDGET },
  });
}

function runGuard(transcriptPath: string) {
  return runChild(["bun", GUARD], {
    input: guardPayload(transcriptPath),
    env: { CLAUDE_PROJECT_DIR: "/decoy/project/dir", CLAUDE_PLUGIN_ROOT: PLUGIN },
    cwd: root,
  });
}

describe("transcript fixtures and RSS measurement", () => {
  it("builds a transcript of about 150 MB", () => {
    const size = statSync(bigTranscript).size;
    expect(size).toBeGreaterThan(140 * 1024 * 1024);
  });

  it("reads maxRSS of a child that holds 300 MiB as KiB", () => {
    const r = runScript("const b = Buffer.alloc(300 * 1024 * 1024, 1); console.log(b[5]);", {});
    expect(r.exit).toBe(0);
    expect(r.rssMiB).toBeGreaterThan(300);
    expect(r.rssMiB).toBeLessThan(450);
  });
});

describe("hook memory does not scale with transcript size", () => {
  it("AC1: guard.ts on a 150 MB transcript stays under 200 MB RSS and answers like a 1-line transcript", () => {
    const tiny = runGuard(tinyTranscript);
    expect(tiny.exit).toBe(0);
    expect(tiny.stdout).toContain("updatedInput");

    const big = runGuard(bigTranscript);
    expect(big.exit).toBe(0);
    expect(big.stdout).toBe(tiny.stdout);
    expect(big.rssMiB).toBeLessThan(200);
  }, 120_000);

  it("AC2: readTranscript over 150 MB stays under 400 MB RSS and returns every entry", () => {
    const r = runScript(
      'import { readTranscript } from "' + SRC + '/transcript.ts"; console.log(JSON.stringify({ n: readTranscript(process.env.TP!)!.length }));',
      { TP: bigTranscript },
    );
    expect(r.exit).toBe(0);
    expect(JSON.parse(r.stdout).n).toBe(expectedEntries);
    expect(r.rssMiB).toBeLessThan(400);
  }, 120_000);

  it("AC3: the Stop gate scan over 150 MB stays under 400 MB RSS and finds the edited file", () => {
    const r = runScript(
      'import { workScope } from "' + SRC + '/work-scope.ts"; const s = workScope({ event: "Stop", transcriptPath: process.env.TP!, sessionId: "s1" }); console.log(JSON.stringify({ files: [...s.files] }));',
      { TP: bigTranscript },
    );
    expect(r.exit).toBe(0);
    expect(JSON.parse(r.stdout).files).toContain(target);
    expect(r.rssMiB).toBeLessThan(400);
  }, 120_000);

  it.skipIf(!existsSync("/proc/self/io"))("AC4: sessionBase reads under 8 MB of a 150 MB transcript to find its first timestamp", () => {
    const code = [
      'import { readFileSync } from "node:fs";',
      'import { sessionBase } from "' + SRC + '/work-scope.ts";',
      'const rchar = () => Number(/^rchar: (\\d+)$/m.exec(readFileSync("/proc/self/io", "utf8"))![1]);',
      "const before = rchar();",
      "const base = sessionBase(process.env.TP!, process.env.REPO!);",
      "console.log(JSON.stringify({ base, bytes: rchar() - before }));",
    ].join("\n");
    const r = runScript(code, { TP: bigTranscript, REPO: repo });
    expect(r.exit).toBe(0);
    const out = JSON.parse(r.stdout) as { base: string; bytes: number };
    expect(out.base).toBe(commit);
    expect(out.bytes).toBeLessThan(8 * 1024 * 1024);
  }, 120_000);
});

describe("AC5: streamed entries equal the whole-string parse", () => {
  const files: string[] = [];
  let seq = 0;
  function fixture(content: string | Buffer): string {
    const p = path.join(root, "parity-" + seq++ + ".jsonl");
    writeFileSync(p, content);
    files.push(p);
    return p;
  }
  const bash = (command: string) => JSON.stringify({ type: "assistant", timestamp: "2026-01-01T00:00:00Z", cwd: "/r",
    message: { content: [{ type: "tool_use", id: "b", name: "Bash", input: { command } }] } });

  function expectParity(p: string) {
    expect(readTranscript(p)).toEqual(parseTranscript(readFileSync(p, "utf8")));
  }

  for (const ch of ["é", "漢", "😀"]) {
    const width = Buffer.byteLength(ch);
    for (let k = 0; k < width; k++) {
      for (const lead of [0, 1]) {
        it("keeps " + ch + " intact when it starts " + k + " bytes before a chunk boundary" + (lead ? " on a later line" : ""), () => {
          const head = lead ? bash("lead") + "\n" : "";
          const at = Buffer.from(bash(ch)).indexOf(Buffer.from(ch));
          const pad = CHUNK - k - Buffer.byteLength(head) - at;
          const command = "a".repeat(pad) + ch + "tail";
          const p = fixture(head + bash(command) + "\n" + bash("after") + "\n");
          expect(Buffer.from(readFileSync(p)).indexOf(Buffer.from(ch))).toBe(CHUNK - k);
          const entries = readTranscript(p)!;
          expect(entries.at(lead ? 1 : 0)!.blocks).toEqual([{ kind: "tool_use", id: "b", name: "Bash", filePath: undefined, command }]);
          expectParity(p);
        });
      }
    }
  }

  it("reads a line longer than two chunks", () => {
    const command = "a".repeat(CHUNK * 2 + 4321) + "漢end";
    const p = fixture(bash("one") + "\n" + bash(command) + "\n" + bash("three") + "\n");
    expect(readTranscript(p)!.map((e) => (e.blocks[0] as { command: string }).command.length)).toEqual([3, command.length, 5]);
    expectParity(p);
  });

  it("reads CRLF line ends", () => {
    const p = fixture([bash("one"), bash("é two"), bash("three")].join("\r\n") + "\r\n");
    expect(readTranscript(p)).toHaveLength(3);
    expectParity(p);
  });

  it("skips blank lines", () => {
    const p = fixture("\n" + bash("one") + "\n\n   \n" + bash("two") + "\n\n");
    expect(readTranscript(p)).toHaveLength(2);
    expectParity(p);
  });

  it("reads a last line with no trailing newline", () => {
    const p = fixture(bash("one") + "\n" + bash("last"));
    expect(readTranscript(p)).toHaveLength(2);
    expectParity(p);
  });

  it("returns no entries for an empty file", () => {
    const p = fixture("");
    expect(readTranscript(p)).toEqual([]);
    expectParity(p);
  });

  it("returns null for a missing file", () => {
    expect(readTranscript(path.join(root, "missing.jsonl"))).toBeNull();
  });
});
