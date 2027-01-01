import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const SCRIPT = path.resolve(import.meta.dir, "../../skills/reflect-project/scripts/worker_shape.py");
const CWD = "/work/proj.one";
const SLUG = "-work-proj-one";
const MIN = 60_000;
const T0 = Date.now() - 3 * 60 * MIN;

const homes: string[] = [];
afterAll(() => homes.forEach((h) => rmSync(h, { recursive: true, force: true })));

// One event is [minute, kind]. Kinds: "call" (Read), "Edit", "Write", "MultiEdit", "REPL:edit", "REPL:read", or result text.
type Ev = [number, string];
type Json = string | number | boolean | null | Json[] | { [key: string]: Json };
type Rec = { [key: string]: Json };
type ToolInput = { file_path?: string; code?: string };
type W = { id: string; type?: string; desc?: string; model?: string; start?: number; dur: number; events?: Ev[] };

const stamp = (ms: number) => new Date(ms).toISOString();

function records(w: W): string[] {
  const t = (min: number) => stamp(T0 + (w.start ?? 0) * MIN + min * MIN);
  const model = w.model ?? "claude-sonnet-5-5";
  const out: Rec[] = [{ type: "user", timestamp: t(0), message: { role: "user", content: "go" } }];
  let n = 0;
  for (const [min, kind] of w.events ?? []) {
    const id = w.id + "-" + n++;
    const tool = (name: string, input: ToolInput) => ({
      type: "assistant",
      timestamp: t(min),
      message: { model, role: "assistant", content: [{ type: "tool_use", id, name, input }] },
    });
    if (kind === "call") out.push(tool("Read", { file_path: "/x" }));
    else if (kind === "Edit" || kind === "Write" || kind === "MultiEdit") out.push(tool(kind, { file_path: "/x" }));
    else if (kind === "REPL:edit") out.push(tool("REPL", { code: "await edit('/x', 'a', 'b')" }));
    else if (kind === "REPL:read") out.push(tool("REPL", { code: "await file('/x').text()" }));
    else out.push({ type: "user", timestamp: t(min), message: { role: "user", content: [{ type: "tool_result", tool_use_id: id, content: kind }] } });
  }
  out.push({ type: "assistant", timestamp: t(w.dur), message: { model, role: "assistant", content: [{ type: "text", text: "done" }] } });
  return out.map((r) => JSON.stringify(r));
}

function build(workers: W[]): string {
  const home = mkdtempSync(path.join(tmpdir(), "worker-shape-"));
  homes.push(home);
  const dir = path.join(home, ".claude", "projects", SLUG, "sess-1", "subagents");
  mkdirSync(dir, { recursive: true });
  for (const w of workers) {
    const lines = records(w);
    lines.splice(1, 0, "not json {{{", "");
    writeFileSync(path.join(dir, "agent-" + w.id + ".jsonl"), lines.join("\n") + "\n");
    writeFileSync(
      path.join(dir, "agent-" + w.id + ".meta.json"),
      JSON.stringify({ agentType: w.type ?? "groundwork:worker", description: w.desc ?? "task " + w.id }),
    );
  }
  return home;
}

function run(home: string, extra: string[] = []) {
  const r = Bun.spawnSync(["python3", "-I", SCRIPT, "--home", home, ...extra, CWD]);
  return { out: r.stdout.toString(), err: r.stderr.toString(), code: r.exitCode };
}

type Row = { description: string; [field: string]: number | string | null };
type Report = { summary: Summary; workers: Row[] };
type Summary = {
  workers: number; worker_hours: number; median_duration_min: number; over_25_min: number; over_45_min: number;
  median_min_to_first_edit: number | null; median_calls_before_first_edit: number | null; before_edit_share: number;
  never_edited: number; median_failed: number; heavy_failed_workers: number; heavy_failed_share: number;
  median_duration_fewer_failed_min: number; median_duration_more_failed_min: number;
  models: { [model: string]: number }; skipped_non_workers: number; skipped_short: number;
};
const json = (home: string, extra: string[] = []): Report => JSON.parse(run(home, ["--json", ...extra]).out);

// Three workers and one non-worker. Every figure below is derived from these minutes, not from script output.
const A: W = { id: "aaa", desc: "alpha task", model: "claude-sonnet-5-5", dur: 40, events: [[1, "call"], [2, "call"], [3, "call"], [4, "call"], [10, "Edit"], [12, "Write"], [15, "REPL:edit"], [20, "1 passed"]] };
const B: W = { id: "bbb", desc: "beta task", model: "claude-opus-5-5", dur: 20, events: [[1, "call"], [2, "call"], [4, "MultiEdit"], [6, "3 failed"], [8, "[exit 2]"], [9, "Exit code 1"], [12, "5 passed"]] };
const C: W = { id: "ccc", desc: "gamma task", model: "claude-sonnet-5-5", dur: 60, events: [[1, "call"], [2, "call"], [3, "call"], [4, "call"], [5, "REPL:read"], [30, "[exit 2]"]] };
const N: W = { id: "nnn", type: "Explore", desc: "search task", dur: 90, events: [[1, "call"], [5, "Edit"]] };

describe("worker_shape.py", () => {
  test("summarises three workers and skips the non-worker", () => {
    const home = build([A, B, C, N]);
    const r = run(home);
    expect(r.code).toBe(0);
    const total = 40 + 20 + 60;
    expect(r.out).toContain("workers: 3 (1 other subagent skipped");
    expect(r.out).toContain("worker hours: " + (total / 60).toFixed(1));
    expect(r.out).toMatch(/duration: median 40\.0 min; over 25 min: 2; over 45 min: 1/);
    const medianTfe = (10 + 4) / 2;
    const beforeShare = Math.round((100 * (10 + 4 + 60)) / total);
    expect(r.out).toMatch(new RegExp("before first edit: median " + medianTfe.toFixed(1) + " min and 3 calls; " + beforeShare + "% of worker time; never edited: 1"));
    const heavyShare = Math.round((100 * 20) / total);
    expect(r.out).toMatch(new RegExp("failed results: median 1; 3 or more failed: 1 workers, " + heavyShare + "% of worker time"));
    expect(r.out).toMatch(/median duration with fewer than 3 failed: 50\.0 min \(n=2\); with 3 or more: 20\.0 min \(n=1\)/);
    expect(r.out).toMatch(/models: claude-sonnet-5-5 2, claude-opus-5-5 1/);
    const longest = r.out.slice(r.out.indexOf("longest workers"));
    expect(longest.indexOf("gamma task")).toBeLessThan(longest.indexOf("alpha task"));
    expect(longest.indexOf("alpha task")).toBeLessThan(longest.indexOf("beta task"));
    expect(longest).not.toContain("search task");
  });

  test("json carries the same figures and the per-worker rows", () => {
    const j = json(build([A, B, C, N]));
    const s = j.summary;
    expect(s.workers).toBe(3);
    expect(s.worker_hours).toBeCloseTo(2.0, 5);
    expect(s.median_duration_min).toBe(40);
    expect([s.over_25_min, s.over_45_min]).toEqual([2, 1]);
    expect(s.median_min_to_first_edit).toBe(7);
    expect(s.median_calls_before_first_edit).toBe(3);
    expect(s.before_edit_share).toBeCloseTo(74 / 120, 5);
    expect(s.never_edited).toBe(1);
    expect(s.median_failed).toBe(1);
    expect(s.heavy_failed_workers).toBe(1);
    expect(s.heavy_failed_share).toBeCloseTo(20 / 120, 5);
    expect(s.median_duration_fewer_failed_min).toBe(50);
    expect(s.median_duration_more_failed_min).toBe(20);
    expect(s.models).toEqual({ "claude-sonnet-5-5": 2, "claude-opus-5-5": 1 });
    expect(s.skipped_non_workers).toBe(1);
    const byDesc = Object.fromEntries(j.workers.map((w) => [w.description, w]));
    expect(byDesc["alpha task"]).toMatchObject({ duration_min: 40, min_to_first_edit: 10, calls_before_first_edit: 4, edits: 3, failed: 0, passed: 1, model: "claude-sonnet-5-5" });
    expect(byDesc["beta task"]).toMatchObject({ duration_min: 20, min_to_first_edit: 4, calls_before_first_edit: 2, edits: 1, failed: 3, passed: 1, model: "claude-opus-5-5" });
    expect(j.workers).toHaveLength(3);
  });

  test("a REPL call that runs edit( counts as the first edit", () => {
    const w: W = { id: "rep", dur: 30, events: [[1, "call"], [2, "REPL:read"], [5, "REPL:edit"]] };
    const [row] = json(build([w])).workers;
    expect(row).toMatchObject({ min_to_first_edit: 5, calls_before_first_edit: 2, edits: 1 });
  });

  test("a worker that never edits reports no edit and its whole duration is time before the first edit", () => {
    const w: W = { id: "lazy", dur: 30, events: [[1, "call"], [2, "REPL:read"]] };
    const j = json(build([w]));
    expect(j.workers[0]).toMatchObject({ min_to_first_edit: null, edits: 0, calls_before_first_edit: 2 });
    expect(j.summary.never_edited).toBe(1);
    expect(j.summary.before_edit_share).toBe(1);
    expect(j.summary.median_min_to_first_edit).toBeNull();
    expect(run(build([w])).out).toMatch(/never edited: 1/);
  });

  test("since and until exclude a worker outside the window", () => {
    const early: W = { id: "old", desc: "early one", start: 0, dur: 10 };
    const late: W = { id: "new", desc: "late one", start: 120, dur: 10 };
    const home = build([early, late]);
    const cut = stamp(T0 + 60 * MIN);
    expect(json(home, ["--since", cut]).workers.map((w) => w.description)).toEqual(["late one"]);
    expect(json(home, ["--until", cut]).workers.map((w) => w.description)).toEqual(["early one"]);
    expect(json(home).workers).toHaveLength(2);
  });

  test("days bounds the window back from now", () => {
    const old: W = { id: "old", desc: "four days ago", start: -4 * 24 * 60, dur: 10 };
    const recent: W = { id: "new", desc: "recent", dur: 10 };
    const home = build([old, recent]);
    expect(json(home).workers.map((w) => w.description)).toEqual(["recent"]);
    expect(json(home, ["--days", "6"]).workers).toHaveLength(2);
  });

  test("min-minutes excludes a short subagent", () => {
    const short: W = { id: "shr", desc: "short one", dur: 3 };
    const long: W = { id: "lng", desc: "long one", dur: 20 };
    const home = build([short, long]);
    expect(json(home).workers).toHaveLength(2);
    const j = json(home, ["--min-minutes", "5"]);
    expect(j.workers.map((w) => w.description)).toEqual(["long one"]);
    expect(j.summary.skipped_short).toBe(1);
  });

  test("0 failed and exit code 0 are not failed; 3 failed and [exit 2] are", () => {
    const ok: W = { id: "ok", desc: "clean", dur: 10, events: [[1, "0 failed, 5 passed"], [2, "Exit code 0"], [3, "[exit 0]"], [4, "ok"]] };
    const bad: W = { id: "bad", desc: "red", dur: 10, events: [[1, "3 failed"], [2, "[exit 2]"], [3, "2 passed"], [4, "1 fail"]] };
    const byDesc = Object.fromEntries(json(build([ok, bad])).workers.map((w) => [w.description, w]));
    expect(byDesc.clean).toMatchObject({ failed: 0, passed: 1 });
    expect(byDesc.red).toMatchObject({ failed: 3, passed: 1 });
  });

  test("a tool result given as a list of text blocks is read", () => {
    const home = build([{ id: "lst", dur: 10 }]);
    const file = path.join(home, ".claude", "projects", SLUG, "sess-1", "subagents", "agent-lst.jsonl");
    const rec = { type: "user", timestamp: stamp(T0 + 2 * MIN), message: { role: "user", content: [{ type: "tool_result", tool_use_id: "z", content: [{ type: "text", text: "4 failed" }] }] } };
    writeFileSync(file, readFileSync(file, "utf8") + JSON.stringify(rec) + "\n");
    expect(json(home).workers[0]).toMatchObject({ failed: 1 });
  });

  test("an empty project prints the no-workers line and exits 0", () => {
    const home = mkdtempSync(path.join(tmpdir(), "worker-shape-"));
    homes.push(home);
    const r = run(home);
    expect(r.code).toBe(0);
    expect(r.out.trim()).toBe("no workers in the window");
    expect(run(build([N])).out.trim()).toBe("no workers in the window");
  });
});

function place(home: string, session: string, w: W): void {
  const dir = path.join(home, ".claude", "projects", SLUG, session, "subagents");
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, "agent-" + w.id + ".jsonl"), records(w).join("\n") + "\n");
  writeFileSync(path.join(dir, "agent-" + w.id + ".meta.json"), JSON.stringify({ agentType: w.type ?? "groundwork:worker", description: w.desc ?? "task " + w.id }));
}

const G: W = { id: "ggg", type: "general-purpose", desc: "general task", dur: 30, events: [[1, "call"], [3, "Edit"]] };
const X: W = { id: "xxx", desc: "other session task", dur: 25, events: [[1, "call"], [2, "Edit"]] };

describe("worker_shape.py agent type and session filters", () => {
  test("the default run skips the non-worker and a general-purpose agent", () => {
    const r = run(build([A, B, C, N, G]));
    expect(r.out).toContain("workers: 3 (2 other subagents skipped");
    expect(r.out).not.toContain("general task");
  });

  test("agent-type general counts only the general-purpose agent", () => {
    const j = json(build([A, B, C, N, G]), ["--agent-type", "general"]);
    expect(j.workers.map((w) => w.description)).toEqual(["general task"]);
    expect(j.summary.workers).toBe(1);
    expect(j.summary.skipped_non_workers).toBe(4);
    expect(j.summary.median_duration_min).toBe(30);
  });

  test("an empty agent-type counts every subagent with hand-computed medians", () => {
    const j = json(build([A, B, C, N]), ["--agent-type", ""]);
    const s = j.summary;
    expect(s.workers).toBe(4);
    expect(s.skipped_non_workers).toBe(0);
    expect(s.worker_hours).toBeCloseTo(210 / 60, 5);
    expect(s.median_duration_min).toBe(50);
    expect([s.over_25_min, s.over_45_min]).toEqual([3, 2]);
    expect(s.median_min_to_first_edit).toBe(5);
    expect(s.median_calls_before_first_edit).toBe(2);
    expect(s.never_edited).toBe(1);
    expect(s.before_edit_share).toBeCloseTo(79 / 210, 5);
    expect(s.median_failed).toBe(0.5);
    expect(s.heavy_failed_workers).toBe(1);
    expect(s.heavy_failed_share).toBeCloseTo(20 / 210, 5);
    expect(run(build([A, B, C, N]), ["--agent-type", ""]).out).toContain("workers: 4 (0 other subagents skipped");
  });

  test("two agent-type values count the union", () => {
    const j = json(build([A, B, C, N, G]), ["--agent-type", "Explore", "--agent-type", "general"]);
    expect(j.workers.map((w) => w.description).sort()).toEqual(["general task", "search task"]);
    expect(j.summary.skipped_non_workers).toBe(3);
  });

  test("session keeps only subagents under a session directory with the prefix", () => {
    const home = build([A, B]);
    place(home, "sess-2", X);
    expect(json(home).workers).toHaveLength(3);
    expect(json(home, ["--session", "sess-1"]).workers.map((w) => w.description).sort()).toEqual(["alpha task", "beta task"]);
    expect(json(home, ["--session", "sess-2"]).workers.map((w) => w.description)).toEqual(["other session task"]);
    expect(json(home, ["--session", "sess-1", "--session", "sess-2"]).workers).toHaveLength(3);
    expect(run(home, ["--session", "ess-2"]).out.trim()).toBe("no workers in the window");
  });

  test("the agent type is a table column and a json field", () => {
    const home = build([A, G]);
    const r = run(home, ["--agent-type", ""]);
    const lines = r.out.split("\n");
    expect(lines.find((l) => l.includes("alpha task"))).toContain("groundwork:worker");
    expect(lines.find((l) => l.includes("general task"))).toContain("general-purpose");
    const byDesc = Object.fromEntries(json(home, ["--agent-type", ""]).workers.map((w) => [w.description, w]));
    expect(byDesc["alpha task"].type).toBe("groundwork:worker");
    expect(byDesc["general task"].type).toBe("general-purpose");
  });
});
