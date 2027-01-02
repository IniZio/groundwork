import { afterAll, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const SCRIPT = path.resolve(import.meta.dir, "../../skills/watch-sessions/scripts/session_watch.py");
const NOW = Date.UTC(2026, 11, 31, 6, 0, 0) / 1000;
const CWD = "/work/proj.one";
const SLUG = "-work-proj-one";
const MIN = 60;

const homes: string[] = [];
afterAll(() => homes.forEach((h) => rmSync(h, { recursive: true, force: true })));

const iso = (agoSec: number) => new Date((NOW - agoSec) * 1000).toISOString();

function procStart(pid: number): string {
  const stat = readFileSync("/proc/" + pid + "/stat", "utf8");
  return stat.slice(stat.lastIndexOf(")") + 2).split(" ")[19];
}

function deadPid(): number {
  const p = Bun.spawnSync(["true"]);
  return p.pid ?? 0x7ffffff0;
}

type Json = string | number | boolean | null | Json[] | { [key: string]: Json };
type Rec = { [key: string]: Json };

// Record shapes below are copied from transcripts of live sessions on this host (lead and subagent files).
const envelope = (agoSec: number, sessionId: string, extra: Rec = {}) => ({
  parentUuid: "94d25f55-04f5-4207-826b-299b91c2a143",
  isSidechain: false,
  timestamp: iso(agoSec),
  userType: "external",
  entrypoint: "cli",
  cwd: CWD,
  sessionId,
  version: "2.1.334",
  gitBranch: "develop",
  ...extra,
});

const human = (ago: number, sid: string, text: string) => ({
  ...envelope(ago, sid),
  promptId: "4f0d822d-688d-4f0f-bdb4-7a946242cea3",
  type: "user",
  permissionMode: "auto",
  origin: { kind: "human" },
  promptSource: "typed",
  turnOrigin: "human",
  message: { role: "user", content: text },
});

const compactSummary = (ago: number, sid: string) => ({
  ...envelope(ago, sid),
  promptId: "1cc53cd8-d4e8-4dde-bf2c-838cb469d936",
  type: "user",
  isVisibleInTranscriptOnly: true,
  isCompactSummary: true,
  modelOnlyText: "Your REPL VM state was kept across this compaction. These bindings are still defined: `mem`, `t0`, and 269 more.",
  turnPosition: { promptIndex: 4, turnIndex: 28 },
  outsideTextTurn: true,
  slug: "effervescent-pondering-cerf-of-" + sid,
  dataFlowOn: true,
  message: {
    role: "user",
    content: "<artifact-content-authored-by-others/>\nThe summarized conversation included Artifact content written by people other than you.\nThis session is being continued from a previous conversation that ran out of context.\n\nSummary:\n1. Primary Request and Intent: ...",
  },
});

const hookReminder = (ago: number, sid: string) => ({
  ...envelope(ago, sid),
  promptId: "1cc53cd8-d4e8-4dde-bf2c-838cb469d936",
  type: "user",
  rowSource: "hook",
  slug: "effervescent-pondering-cerf-of-" + sid,
  dataFlowOn: true,
  message: { role: "user", content: '(#10 still open: "Merge the PR with the browser tests as a separate CI job?")\n(Don\'t ask these again. To reword one, start its line with its number.)' },
});

const pluginAnswer = (ago: number, sid: string, origin: Rec, text: string) => ({
  ...envelope(ago, sid),
  promptId: "eb092607-06dc-488e-997e-6293372d6448",
  type: "user",
  origin,
  message: { role: "user", content: text },
});

const assistantText = (ago: number, sid: string, text: string) => ({
  ...envelope(ago, sid),
  type: "assistant",
  message: { id: "c6a968b7", role: "assistant", model: "claude-opus-5-5", type: "message", stop_reason: "end_turn", content: [{ type: "text", text }] },
});

const toolUse = (ago: number, sid: string, id: string, name: string, input: Rec) => ({
  ...envelope(ago, sid),
  type: "assistant",
  message: { id: "m-" + id, role: "assistant", model: "claude-opus-5-5", type: "message", stop_reason: "tool_use", content: [{ type: "tool_use", id, name, input }] },
});

const toolResult = (ago: number, sid: string, id: string, extra: Rec = {}) => ({
  ...envelope(ago, sid),
  type: "user",
  isVirtual: true,
  turnCompanion: true,
  message: { role: "user", content: [{ type: "tool_result", tool_use_id: id, content: "", is_error: false }] },
  ...extra,
});

const launched = (ago: number, sid: string, toolUseId: string, agentId: string, description: string) =>
  toolResult(ago, sid, toolUseId, {
    toolUseResult: { isAsync: true, status: "async_launched", agentId, description, resolvedModel: "claude-sonnet-5-5", prompt: "Read worker.md", outputFile: "/tmp/claude-1003/tasks/" + agentId + ".output", canReadOutputFile: true, canContinueAgent: true },
  });

function notification(ago: number, sid: string, agentId: string, toolUseId: string, description: string): Rec[] {
  const content =
    "<task-notification>\n<task-id>" + agentId + "</task-id>\n<tool-use-id>" + toolUseId + "</tool-use-id>\n<output-file>/tmp/claude-1003/tasks/" + agentId + ".output</output-file>\n" +
    "<status>completed</status>\n<summary>Agent \"" + description + "\" finished</summary>\n<note>A task-notification fires each time this agent stops with no live background children of its own.</note>\n<result>done</result>\n</task-notification>";
  return [
    { type: "queue-operation", operation: "enqueue", timestamp: iso(ago), sessionId: sid, content },
    {
      ...envelope(ago, sid),
      promptId: "aec28cd9-a889-4c98-8f67-94ee11088657",
      type: "user",
      permissionMode: "auto",
      origin: { kind: "task-notification", producer: "session-task", runId: "0myay6nf2-02c3fa17" },
      promptSource: "system",
      turnOrigin: "task_notification",
      message: { role: "user", content },
    },
  ];
}

interface Sub {
  id: string;
  description: string;
  startedAgo: number;
  lastAgo: number;
  type?: string;
  pending?: { tool: string; input: Rec };
  metaFinished?: boolean;
  notifiedAgo?: number;
  endedAgo?: number;
  interrupted?: string;
}

interface Sess {
  name: string;
  status?: string;
  statusAgo?: number;
  waitingFor?: string;
  pid?: number;
  start?: string;
  lead?: (sid: string) => Rec[];
  subs?: Sub[];
}

function subRecords(s: Sub, sid: string): Rec[] {
  if (s.interrupted) {
    const base = subRecords({ ...s, interrupted: undefined, lastAgo: s.lastAgo + 4 }, sid);
    const stop = { ...envelope(s.lastAgo, sid, { isSidechain: true, agentId: s.id }), type: "user", message: { role: "user", content: [{ type: "text", text: s.interrupted }] }, rowSource: "harness" };
    return [...base, stop];
  }
  const side = (ago: number, extra: Rec) => ({ ...envelope(ago, sid, { isSidechain: true, agentId: s.id }), ...extra });
  const recs: Rec[] = [side(s.startedAgo, { type: "user", message: { role: "user", content: "Read worker.md before anything else." } })];
  const tid = "toolu_" + s.id;
  if (s.endedAgo !== undefined) {
    const hook = (ago: number, stdout: string, ms: number) =>
      side(ago, { type: "attachment", attachment: { type: "hook_success", hookName: "SubagentStop", toolUseID: "672f6d76-238c-4f42-bfa3-7b36e41c1295", hookEvent: "SubagentStop", content: "", stdout, stderr: "", exitCode: 0, command: "bun ${CLAUDE_PLUGIN_ROOT}/src/hooks/gate.ts", durationMs: ms } });
    recs.push(side(s.endedAgo + 6, { type: "assistant", message: { role: "assistant", stop_reason: "tool_use", content: [{ type: "tool_use", id: tid, name: "Read", input: { file_path: "/x" } }] } }));
    recs.push(side(s.endedAgo + 4, { type: "user", message: { role: "user", content: [{ type: "tool_result", tool_use_id: tid, content: "ok", is_error: false }] } }));
    recs.push(side(s.endedAgo, { type: "assistant", message: { role: "assistant", model: "claude-opus-5-5", type: "message", stop_reason: "end_turn", stop_sequence: null, content: [{ type: "text", text: "Nearly everything that asks a person today is either more access or a save." }] } }));
    recs.push(hook(s.endedAgo, "{}\n", 4), hook(s.endedAgo, "{\"continue\":true}\n", 390));
    if (s.pending) recs.push(side(s.lastAgo, { type: "assistant", message: { role: "assistant", stop_reason: "tool_use", content: [{ type: "tool_use", id: tid + "b", name: s.pending.tool, input: s.pending.input }] } }));
    return recs;
  }
  if (s.pending) {
    recs.push(side(s.lastAgo, { type: "assistant", message: { role: "assistant", stop_reason: "tool_use", content: [{ type: "tool_use", id: tid, name: s.pending.tool, input: s.pending.input }] } }));
  } else {
    recs.push(side(s.lastAgo + 2, { type: "assistant", message: { role: "assistant", stop_reason: "tool_use", content: [{ type: "tool_use", id: tid, name: "Read", input: { file_path: "/x" } }] } }));
    recs.push(side(s.lastAgo, { type: "user", message: { role: "user", content: [{ type: "tool_result", tool_use_id: tid, content: "ok", is_error: false }] } }));
  }
  return recs;
}

const jsonl = (recs: Rec[]) => recs.map((r) => JSON.stringify(r)).join("\n") + "\n";

function build(sessions: Sess[]): string {
  const home = mkdtempSync(path.join(tmpdir(), "session-watch-"));
  homes.push(home);
  for (const s of sessions) writeSession(home, s);
  return home;
}

function writeSession(home: string, s: Sess) {
  const pid = s.pid ?? process.pid;
  const sid = "sid-" + s.name;
  const statusAgo = s.statusAgo ?? 60;
  mkdirSync(path.join(home, ".claude", "sessions"), { recursive: true });
  const reg = {
    pid,
    sessionId: sid,
    cwd: CWD,
    startedAt: (NOW - 7200) * 1000,
    procStart: s.start ?? procStart(pid),
    version: "2.1.334",
    peerProtocol: 1,
    kind: "interactive",
    entrypoint: "cli",
    pidDomain: "linux:9ddebd63976749ab82edae220ddcdd5b:pid:[4026531836]",
    name: s.name,
    nameSource: "derived",
    nameSince: (NOW - 7200) * 1000,
    status: s.status ?? "busy",
    updatedAt: (NOW - statusAgo) * 1000,
    statusUpdatedAt: (NOW - statusAgo) * 1000,
  };
  if (s.waitingFor) Object.assign(reg, { waitingFor: s.waitingFor });
  writeFileSync(path.join(home, ".claude", "sessions", pid + "-" + s.name + ".json"), JSON.stringify(reg));
  const proj = path.join(home, ".claude", "projects", SLUG);
  mkdirSync(proj, { recursive: true });
  const lead = s.lead ? s.lead(sid) : [];
  for (const sub of s.subs ?? []) {
    lead.push(launched(sub.startedAgo, sid, "repl_" + sub.id, sub.id, sub.description));
    if (sub.notifiedAgo !== undefined) lead.push(...notification(sub.notifiedAgo, sid, sub.id, "repl_" + sub.id, sub.description));
  }
  lead.sort((a, b) => String(a.timestamp).localeCompare(String(b.timestamp)));
  writeFileSync(path.join(proj, sid + ".jsonl"), jsonl(lead));
  for (const sub of s.subs ?? []) {
    const dir = path.join(proj, sid, "subagents");
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, "agent-" + sub.id + ".jsonl"), jsonl(subRecords(sub, sid)));
    const meta = { agentType: sub.type ?? "groundwork:worker", isBuiltIn: false, description: sub.description, toolUseId: "repl_" + sub.id, enclosingToolUseId: "toolu_01KBBp4e894CjJQ8qHDw6u8o", spawnDepth: 1, requestShape: "background", requestNonInteractive: true, model: "sonnet", effort: "high"};
    if (sub.metaFinished) Object.assign(meta, { finished: true });
    writeFileSync(path.join(dir, "agent-" + sub.id + ".meta.json"), JSON.stringify(meta));
  }
}

// /proc/loadavg order is 1, 5, 15 minutes, then runnable/total and the last pid.
const loadLine = (five: number, fifteen: number) => `0.00 ${five.toFixed(2)} ${fifteen.toFixed(2)} 1/100 1\n`;

const HOST = ["--loadavg", "0.5", "--cpus", "4", "--disk-used", "10"];

function run(home: string, extra: string[] = []) {
  const r = Bun.spawnSync(["python3", "-I", SCRIPT, "--home", home, "--now", String(NOW), ...HOST, ...extra]);
  if (r.exitCode !== 0) throw new Error("session_watch exited " + r.exitCode + ": " + r.stderr.toString());
  return { exit: r.exitCode, out: r.stdout.toString(), err: r.stderr.toString() };
}

const flagLines = (out: string) => out.split("\n").filter((l) => l.startsWith("FLAG "));
const flagOf = (out: string, kind: string, name: string) => flagLines(out).find((l) => l.startsWith("FLAG " + kind + " " + name + " "));

const runningSub = (over: Partial<Sub> = {}): Sub => ({ id: "a1b2c3d4e5f6a7b8c", description: "fix the cache", startedAgo: 5 * MIN, lastAgo: 30, ...over });

describe("report", () => {
  test("a live session prints its status, waits, running subagent and open question", () => {
    const home = build([
      {
        name: "alpha",
        status: "busy",
        statusAgo: 7 * MIN + 20,
        lead: (sid) => [
          human(23 * MIN + 5, sid, "please fix the cache"),
          assistantText(9 * MIN, sid, "Two ways to go.\nRecommend: Build the lever first, yes?\nThe other is slower."),
          toolUse(8 * MIN, sid, "toolu_p1", "Poll", {}),
        ],
        subs: [runningSub({ startedAgo: 12 * MIN + 10, lastAgo: 3 * MIN + 5, pending: { tool: "Bash", input: { command: "go test ./...", description: "run the portal tests" } } })],
      },
    ]);
    const r = run(home);
    expect(r.exit).toBe(0);
    expect(r.out).toMatch(/^## alpha busy \| in status 7m \| last prompt 23m ago$/m);
    expect(r.out).toMatch(/^ {2}subagent groundwork:worker \| fix the cache \| elapsed 12m \| silent 3m \| pending Bash 3m: run the portal tests$/m);
    expect(r.out).toMatch(/^ {2}question: Recommend: Build the lever first, yes\?$/m);
    expect(r.out).not.toContain("The other is slower");
  });

  test("a waiting session shows what it waits for", () => {
    const home = build([{ name: "alpha", status: "waiting", waitingFor: "permission prompt", statusAgo: 30 }]);
    expect(run(home).out).toMatch(/^## alpha waiting \(permission prompt\) \| in status 0m \| last prompt \? ago$/m);
  });

  test("a task notification or a tool result is not a typed prompt", () => {
    const home = build([
      { name: "alpha", lead: (sid) => [human(40 * MIN, sid, "go"), ...notification(2 * MIN, sid, "a9", "repl_a9", "x"), toolResult(1 * MIN, sid, "toolu_zz")] },
    ]);
    expect(run(home).out).toMatch(/^## alpha busy \| in status 1m \| last prompt 40m ago$/m);
  });

  describe("a context compaction is not a typed prompt", () => {
    const askedThenCompacted = (sid: string) => [
      human(60 * MIN, sid, "go"),
      assistantText(20 * MIN, sid, "Options.\nRecommend: ship it, yes?"),
      compactSummary(3 * MIN, sid),
      hookReminder(3 * MIN - 1, sid),
    ];

    test("the summary and the hook reminder keep the old last-prompt time and the waiting-user flag", () => {
      const home = build([{ name: "alpha", status: "idle", statusAgo: 20 * MIN, lead: askedThenCompacted }]);
      const r = run(home);
      expect(r.out).toMatch(/^## alpha idle \| in status 20m \| last prompt 60m ago$/m);
      expect(flagOf(r.out, "waiting-user", "alpha")).toMatch(/^FLAG waiting-user alpha recommend \| .*ship it/);
    });

    test("a real typed prompt after the summary counts and clears the waiting-user flag", () => {
      const home = build([{ name: "alpha", status: "idle", statusAgo: 20 * MIN, lead: (sid) => [...askedThenCompacted(sid), human(1 * MIN, sid, "yes, ship it")] }]);
      const r = run(home);
      expect(r.out).toMatch(/^## alpha idle \| in status 20m \| last prompt 1m ago$/m);
      expect(flagOf(r.out, "waiting-user", "alpha")).toBeUndefined();
    });

    const GW_ANSWER = '#10 A\n(#10 was: "Ship it?")';
    const answered = (origin: Rec, extra: Rec = {}) => (sid: string) => [...askedThenCompacted(sid), { ...pluginAnswer(1 * MIN, sid, origin, GW_ANSWER), ...extra }];

    test("a groundwork question answer (origin asUser) counts as a prompt and clears the waiting-user flag", () => {
      const home = build([{ name: "alpha", status: "idle", statusAgo: 20 * MIN, lead: answered({ kind: "plugin", name: "groundwork", asUser: true }) }]);
      const r = run(home);
      expect(r.out).toMatch(/^## alpha idle \| in status 20m \| last prompt 1m ago$/m);
      expect(flagOf(r.out, "waiting-user", "alpha")).toBeUndefined();
    });

    test("a plugin record without asUser does not count as a prompt", () => {
      const home = build([{ name: "alpha", status: "idle", statusAgo: 20 * MIN, lead: answered({ kind: "plugin", name: "x" }) }]);
      const r = run(home);
      expect(r.out).toMatch(/^## alpha idle \| in status 20m \| last prompt 60m ago$/m);
      expect(flagOf(r.out, "waiting-user", "alpha")).toMatch(/^FLAG waiting-user alpha recommend \| /);
    });

    test("a task-notification record and an auto-continuation record do not count as prompts", () => {
      const notice = (sid: string) => notification(1 * MIN, sid, "a9", "repl_a9", "x");
      const home = build([{ name: "alpha", status: "idle", statusAgo: 20 * MIN, lead: (sid) => [...askedThenCompacted(sid), ...notice(sid)] }]);
      expect(run(home).out).toMatch(/^## alpha idle \| in status 20m \| last prompt 60m ago$/m);
      const auto = build([{ name: "alpha", status: "idle", statusAgo: 20 * MIN, lead: answered({ kind: "auto-continuation" }, { isMeta: true }) }]);
      expect(run(auto).out).toMatch(/^## alpha idle \| in status 20m \| last prompt 60m ago$/m);
    });

    test("lead-waiting is not reset by the summary and the hook reminder", () => {
      const home = build([{ name: "alpha", statusAgo: 40 * MIN, lead: (sid) => [human(60 * MIN, sid, "go"), compactSummary(5 * MIN, sid), hookReminder(5 * MIN - 1, sid)] }]);
      expect(flagOf(run(home).out, "lead-waiting", "alpha")).toMatch(/^FLAG lead-waiting alpha poll \| .*for 40m/);
    });
  });

  test("a dead pid and a reused pid print nothing", () => {
    const home = build([
      { name: "ghost", pid: deadPid(), start: "123456" },
      { name: "reused", start: "1" },
      { name: "alive" },
    ]);
    const r = run(home);
    expect(r.out).toContain("## alive ");
    expect(r.out).not.toContain("ghost");
    expect(r.out).not.toContain("reused");
  });

  test("--json carries the same data and the flags", () => {
    const home = build([
      {
        name: "alpha",
        status: "waiting",
        waitingFor: "permission prompt",
        statusAgo: 5 * MIN,
        subs: [runningSub({ startedAgo: 30 * MIN, lastAgo: 11 * MIN, pending: { tool: "Bash", input: { command: "sleep 99" } } })],
      },
    ]);
    const j = JSON.parse(run(home, ["--json"]).out);
    expect(j.sessions).toHaveLength(1);
    const s = j.sessions[0];
    expect(s.name).toBe("alpha");
    expect(s.status).toBe("waiting");
    expect(s.waiting_for).toBe("permission prompt");
    expect(s.status_minutes).toBeCloseTo(5, 0);
    expect(s.subagents).toHaveLength(1);
    expect(s.subagents[0]).toMatchObject({ id: "a1b2c3d4e5f6a7b8c", type: "groundwork:worker", description: "fix the cache" });
    expect(s.subagents[0].elapsed_minutes).toBeCloseTo(30, 0);
    expect(s.subagents[0].silent_minutes).toBeCloseTo(11, 0);
    expect(s.subagents[0].pending.tool).toBe("Bash");
    const kinds = j.flags.map((f: { kind: string }) => f.kind).sort();
    expect(kinds).toEqual(["subagent-long", "subagent-silent", "waiting-user"]);
    expect(j.flags[0]).toHaveProperty("session", "alpha");
  });
});

describe("running versus finished subagents", () => {
  const names = (out: string) => out.split("\n").filter((l) => l.startsWith("  subagent ")).map((l) => l.split(" | ")[1]);

  test("only the subagent with no completion record is listed", () => {
    const home = build([
      {
        name: "alpha",
        subs: [
          runningSub({ id: "run1", description: "still going" }),
          runningSub({ id: "done1", description: "notified", startedAgo: 10 * MIN, lastAgo: 5 * MIN, notifiedAgo: 5 * MIN - 4 }),
          runningSub({ id: "done2", description: "meta finished", startedAgo: 10 * MIN, lastAgo: 4 * MIN, metaFinished: true }),
        ],
      },
    ]);
    expect(names(run(home).out)).toEqual(["still going"]);
  });

  test("a subagent that wrote records after its notification is running again", () => {
    const home = build([{ name: "alpha", subs: [runningSub({ description: "resumed", startedAgo: 30 * MIN, lastAgo: 20, notifiedAgo: 10 * MIN })] }]);
    expect(names(run(home).out)).toEqual(["resumed"]);
  });

  test("a finished subagent raises no flag however old it is", () => {
    const home = build([{ name: "alpha", subs: [runningSub({ startedAgo: 90 * MIN, lastAgo: 80 * MIN, notifiedAgo: 80 * MIN - 4 })] }]);
    expect(flagLines(run(home).out)).toEqual([]);
  });

  test("a subagent whose last record is a user interrupt is stopped, not running", () => {
    const home = build([
      {
        name: "alpha",
        subs: [
          runningSub({ id: "int1", description: "interrupted", startedAgo: 40 * MIN, lastAgo: 30 * MIN, interrupted: "[Request interrupted by user]" }),
          runningSub({ id: "int2", description: "interrupted in a tool", startedAgo: 40 * MIN, lastAgo: 30 * MIN, interrupted: "[Request interrupted by user for tool use]" }),
          runningSub({ id: "run1", description: "still going" }),
        ],
      },
    ]);
    const r = run(home);
    expect(names(r.out)).toEqual(["still going"]);
    expect(flagLines(r.out)).toEqual([]);
  });

  test("a notification for a different agent does not finish this one", () => {
    const home = build([
      {
        name: "alpha",
        lead: (sid) => notification(2 * MIN, sid, "someoneelse", "repl_x", "other"),
        subs: [runningSub()],
      },
    ]);
    expect(names(run(home).out)).toEqual(["fix the cache"]);
  });
});

describe("a subagent whose transcript ended its turn", () => {
  const names = (out: string) => out.split("\n").filter((l) => l.startsWith("  subagent ")).map((l) => l.split(" | ")[1]);
  const ended = (over: Partial<Sub> = {}) => runningSub({ description: "design read", type: "Plan", startedAgo: 40 * MIN, lastAgo: 30 * MIN, endedAgo: 30 * MIN, ...over });

  test("an end_turn text record followed only by hook attachments is finished: no row, no flag", () => {
    const r = run(build([{ name: "alpha", subs: [ended()] }]));
    expect(names(r.out)).toEqual([]);
    expect(flagLines(r.out)).toEqual([]);
  });

  test("it is finished even when an earlier run's notification is older than its last record", () => {
    const r = run(build([{ name: "alpha", subs: [ended({ metaFinished: true, notifiedAgo: 35 * MIN })] }]));
    expect(names(r.out)).toEqual([]);
    expect(flagLines(r.out)).toEqual([]);
  });

  test("a later assistant tool_use record after the end_turn makes it running again", () => {
    const r = run(build([{ name: "alpha", subs: [ended({ endedAgo: 20 * MIN, lastAgo: 30, pending: { tool: "Bash", input: { command: "go test ./..." } } })] }]));
    expect(names(r.out)).toEqual(["design read"]);
    expect(flagLines(r.out).map((l) => l.split(" ")[1])).toEqual(["subagent-long"]);
  });

  test("a last tool_use with no result for 11 minutes still raises subagent-silent", () => {
    const r = run(build([{ name: "alpha", subs: [ended({ endedAgo: 20 * MIN, lastAgo: 11 * MIN, pending: { tool: "Bash", input: { command: "sleep 99" } } })] }]));
    expect(names(r.out)).toEqual(["design read"]);
    expect(flagOf(r.out, "subagent-silent", "alpha")).toContain("no record for 11m");
  });
});

describe("flags and their thresholds", () => {
  test("subagent-long fires above 25 minutes of elapsed time and not at 25", () => {
    const at = build([{ name: "alpha", subs: [runningSub({ startedAgo: 25 * MIN, lastAgo: 20 })] }]);
    expect(flagOf(run(at).out, "subagent-long", "alpha")).toBeUndefined();
    const over = build([{ name: "alpha", subs: [runningSub({ startedAgo: 25 * MIN + 1, lastAgo: 20 })] }]);
    expect(flagOf(run(over).out, "subagent-long", "alpha")).toMatch(/^FLAG subagent-long alpha a1b2c3d4e5f6a7b8c \| .*fix the cache/);
  });

  test("subagent-silent fires above 10 minutes without a record and not at 10", () => {
    const at = build([{ name: "alpha", subs: [runningSub({ startedAgo: 14 * MIN, lastAgo: 10 * MIN })] }]);
    expect(flagOf(run(at).out, "subagent-silent", "alpha")).toBeUndefined();
    const over = build([{ name: "alpha", subs: [runningSub({ startedAgo: 14 * MIN, lastAgo: 10 * MIN + 1 })] }]);
    expect(flagOf(run(over).out, "subagent-silent", "alpha")).toMatch(/^FLAG subagent-silent alpha a1b2c3d4e5f6a7b8c \| /);
  });

  const pollOnly = (ago: number) => (sid: string) => [human(60 * MIN, sid, "go"), toolUse(ago, sid, "toolu_poll", "Poll", {}), toolResult(ago - 1, sid, "toolu_poll")];

  test("lead-waiting fires after more than 10 minutes of Poll-only calls with no subagent", () => {
    const at = build([{ name: "alpha", statusAgo: 10 * MIN, lead: pollOnly(9 * MIN) }]);
    expect(flagOf(run(at).out, "lead-waiting", "alpha")).toBeUndefined();
    const over = build([{ name: "alpha", statusAgo: 10 * MIN + 1, lead: pollOnly(9 * MIN) }]);
    expect(flagOf(run(over).out, "lead-waiting", "alpha")).toMatch(/^FLAG lead-waiting alpha poll \| /);
  });

  test("lead-waiting fires when the lead made no tool call at all", () => {
    const home = build([{ name: "alpha", statusAgo: 11 * MIN, lead: (sid) => [human(60 * MIN, sid, "go")] }]);
    expect(flagOf(run(home).out, "lead-waiting", "alpha")).toBeDefined();
  });

  test("lead-waiting stays quiet with a running subagent or when not busy", () => {
    const withSub = build([{ name: "alpha", statusAgo: 30 * MIN, lead: pollOnly(25 * MIN), subs: [runningSub()] }]);
    expect(flagOf(run(withSub).out, "lead-waiting", "alpha")).toBeUndefined();
    const idle = build([{ name: "alpha", status: "idle", statusAgo: 30 * MIN, lead: pollOnly(25 * MIN) }]);
    expect(flagOf(run(idle).out, "lead-waiting", "alpha")).toBeUndefined();
  });

  const watchLoop = (sid: string) => {
    const recs: Rec[] = [human(60 * MIN, sid, "go")];
    for (let i = 12; i >= 1; i--) {
      recs.push(toolUse(i * MIN, sid, "toolu_w" + i, "REPL", { code: "await $`gh pr checks 2444`", description: "Watch PR 2444's checks" }));
      recs.push(toolResult(i * MIN - 1, sid, "toolu_w" + i));
    }
    return recs;
  };

  test("lead-waiting fires for a lead that only re-runs REPL watch scripts and names what it loops on", () => {
    const home = build([{ name: "alpha", statusAgo: 12 * MIN, lead: watchLoop }]);
    expect(flagOf(run(home).out, "lead-waiting", "alpha")).toMatch(/^FLAG lead-waiting alpha poll \| .*for 12m.*REPL: Watch PR 2444's checks$/);
  });

  test("lead-waiting trims the last call's description to 60 characters", () => {
    const long = "w".repeat(80);
    const home = build([{ name: "alpha", statusAgo: 40 * MIN, lead: (sid) => [human(60 * MIN, sid, "go"), toolUse(12 * MIN, sid, "toolu_l", "Bash", { command: "x", description: long })] }]);
    const line = flagOf(run(home).out, "lead-waiting", "alpha") ?? "";
    expect(line).toContain("Bash: " + "w".repeat(60));
    expect(line).not.toContain("w".repeat(61));
  });

  test("lead-waiting names the last call by its command or code when it has no description", () => {
    const home = build([{ name: "alpha", statusAgo: 40 * MIN, lead: (sid) => [human(60 * MIN, sid, "go"), toolUse(12 * MIN, sid, "toolu_c", "REPL", { code: "await $`gh pr checks 2444`" })] }]);
    expect(flagOf(run(home).out, "lead-waiting", "alpha")).toContain("REPL: await $`gh pr checks 2444`");
  });

  test("lead-waiting stays quiet 5 minutes after an Agent dispatch", () => {
    const home = build([{ name: "alpha", statusAgo: 40 * MIN, lead: (sid) => [...watchLoop(sid), toolUse(5 * MIN, sid, "toolu_ag", "Agent", { description: "fix the cache", prompt: "Read worker.md" })] }]);
    expect(flagOf(run(home).out, "lead-waiting", "alpha")).toBeUndefined();
  });

  test("lead-waiting stays quiet 5 minutes after a subagent finished", () => {
    const home = build([{ name: "alpha", statusAgo: 40 * MIN, lead: watchLoop, subs: [runningSub({ startedAgo: 30 * MIN, lastAgo: 5 * MIN + 4, notifiedAgo: 5 * MIN })] }]);
    expect(flagOf(run(home).out, "lead-waiting", "alpha")).toBeUndefined();
  });

  test("lead-waiting stays quiet while a subagent runs", () => {
    const home = build([{ name: "alpha", statusAgo: 40 * MIN, lead: watchLoop, subs: [runningSub({ startedAgo: 30 * MIN, lastAgo: 20 })] }]);
    expect(flagOf(run(home).out, "lead-waiting", "alpha")).toBeUndefined();
  });

  test("lead-waiting stays quiet 5 minutes after a typed prompt", () => {
    const home = build([{ name: "alpha", statusAgo: 40 * MIN, lead: (sid) => [...watchLoop(sid), human(5 * MIN, sid, "keep going")] }]);
    expect(flagOf(run(home).out, "lead-waiting", "alpha")).toBeUndefined();
  });

  // A subagent that ended the way live ones do: meta.finished, a SubagentStop hook record as its last line, and a
  // completion notice in the lead as a queue-operation plus a queued_command attachment, never a user record.
  const endedSubagent = (id: string, lastAgo: number) => ({
    sub: runningSub({ id, description: "ended " + id, startedAgo: 30 * MIN, lastAgo: lastAgo + 3, metaFinished: true }),
    stop: (sid: string) => ({
      parentUuid: "892832c8-4c9b-4c16-a153-434ffa765cad",
      isSidechain: true,
      agentId: id,
      attachment: { type: "hook_success", hookName: "SubagentStop", hookEvent: "SubagentStop", stdout: '{"continue":true}\n', stderr: "", exitCode: 0, durationMs: 3776 },
      type: "attachment",
      uuid: "e131f103-a2ee-4d2b-815d-a1183095ec64",
      timestamp: iso(lastAgo),
      sessionId: sid,
    }),
    notice: (sid: string): Rec[] => {
      const content = "<task-notification>\n<task-id>" + id + "</task-id>\n<status>completed</status>\n<summary>Agent \"ended " + id + "\" finished</summary>\n</task-notification>";
      return [
        { type: "queue-operation", operation: "enqueue", timestamp: iso(lastAgo - 2), sessionId: sid, content },
        { parentUuid: "627d2ee6-913b-4cc5-8209-244ff1720e39", isSidechain: false, attachment: { type: "queued_command", prompt: content }, type: "attachment", uuid: "13cd32db-2e95-4b3b-a66e-ace36fa49574", timestamp: iso(lastAgo - 2) },
      ];
    },
  });

  function homeWithEnded(lastAgos: number[]): string {
    const ended = lastAgos.map((ago, i) => endedSubagent("end" + i, ago));
    const home = build([{ name: "alpha", statusAgo: 40 * MIN, lead: (sid) => [human(60 * MIN, sid, "go"), ...ended.flatMap((e) => e.notice(sid))], subs: ended.map((e) => e.sub) }]);
    ended.forEach((e, i) => {
      const file = path.join(home, ".claude", "projects", SLUG, "sid-alpha", "subagents", "agent-" + e.sub.id + ".jsonl");
      writeFileSync(file, readFileSync(file, "utf8") + JSON.stringify(e.stop("sid-alpha")) + "\n");
      const when = NOW - lastAgos[i];
      utimesSync(file, when, when);
    });
    return home;
  }

  test("lead-waiting counts from the last record of a subagent that ended with a SubagentStop hook", () => {
    expect(flagOf(run(homeWithEnded([5 * MIN])).out, "lead-waiting", "alpha")).toBeUndefined();
    expect(flagOf(run(homeWithEnded([11 * MIN])).out, "lead-waiting", "alpha")).toMatch(/^FLAG lead-waiting alpha poll \| .*for 11m/);
  });

  test("lead-waiting counts from the newest of many ended subagents", () => {
    const old = Array.from({ length: 20 }, (_, i) => 30 * MIN + i * MIN);
    expect(flagOf(run(homeWithEnded([...old, 5 * MIN])).out, "lead-waiting", "alpha")).toBeUndefined();
  });

  test("waiting-user fires after more than 2 minutes in the waiting status", () => {
    const at = build([{ name: "alpha", status: "waiting", waitingFor: "permission prompt", statusAgo: 2 * MIN }]);
    expect(flagOf(run(at).out, "waiting-user", "alpha")).toBeUndefined();
    const over = build([{ name: "alpha", status: "waiting", waitingFor: "permission prompt", statusAgo: 2 * MIN + 1 }]);
    expect(flagOf(run(over).out, "waiting-user", "alpha")).toMatch(/^FLAG waiting-user alpha permission-prompt \| /);
  });

  const asks = (sid: string) => [human(60 * MIN, sid, "go"), assistantText(20 * MIN, sid, "Options.\nRecommend: ship it, yes?")];

  const asksAgo = (ago: number) => (sid: string) => [human(ago + 40 * MIN, sid, "go"), assistantText(ago, sid, "Options.\nRecommend: ship it, yes?")];

  test("waiting-user fires for an idle lead whose Recommend question is more than 15 minutes old", () => {
    const at = build([{ name: "alpha", status: "idle", statusAgo: 40 * MIN, lead: asksAgo(15 * MIN) }]);
    expect(flagOf(run(at).out, "waiting-user", "alpha")).toBeUndefined();
    const over = build([{ name: "alpha", status: "idle", statusAgo: 40 * MIN, lead: asksAgo(15 * MIN + 1) }]);
    expect(flagOf(run(over).out, "waiting-user", "alpha")).toMatch(/^FLAG waiting-user alpha recommend \| .*ship it/);
  });

  test("the recommend flag counts minutes from the question, not from the status change a compaction reset", () => {
    const home = build([{ name: "alpha", status: "idle", statusAgo: 2 * MIN, lead: asksAgo(70 * MIN) }]);
    expect(flagOf(run(home).out, "waiting-user", "alpha")).toMatch(/^FLAG waiting-user alpha recommend \| idle for 70m after: .*ship it/);
  });

  test("a question asked 5 minutes ago raises no recommend flag however old the status is", () => {
    const home = build([{ name: "alpha", status: "idle", statusAgo: 60 * MIN, lead: asksAgo(5 * MIN) }]);
    expect(flagOf(run(home).out, "waiting-user", "alpha")).toBeUndefined();
  });

  test("a busy session with an old question raises no recommend flag", () => {
    const home = build([{ name: "alpha", status: "busy", statusAgo: 2 * MIN, lead: asksAgo(70 * MIN) }]);
    expect(flagOf(run(home).out, "waiting-user", "alpha")).toBeUndefined();
  });

  test("an idle lead without a Recommend line, or a busy lead with one, is not waiting on the user", () => {
    const plain = build([{ name: "alpha", status: "idle", statusAgo: 40 * MIN, lead: (sid) => [assistantText(41 * MIN, sid, "All done.")] }]);
    expect(flagOf(run(plain).out, "waiting-user", "alpha")).toBeUndefined();
    const busy = build([{ name: "alpha", status: "busy", statusAgo: 40 * MIN, lead: asks }]);
    expect(flagOf(run(busy).out, "waiting-user", "alpha")).toBeUndefined();
  });

  test("a Recommend line in an older assistant text does not count, only the last one", () => {
    const home = build([
      { name: "alpha", status: "idle", statusAgo: 40 * MIN, lead: (sid) => [assistantText(50 * MIN, sid, "Recommend: old question?"), assistantText(41 * MIN, sid, "Shipped.")] },
    ]);
    const r = run(home);
    expect(flagOf(r.out, "waiting-user", "alpha")).toBeUndefined();
    expect(r.out).not.toContain("question:");
  });

  test("a shell-status lead is treated like an idle one for the recommend flag", () => {
    const home = build([{ name: "alpha", status: "shell", statusAgo: 40 * MIN, lead: asksAgo(20 * MIN) }]);
    const r = run(home);
    expect(r.out).toMatch(/^## alpha shell \| in status 40m /m);
    expect(flagOf(r.out, "waiting-user", "alpha")).toMatch(/^FLAG waiting-user alpha recommend \| idle for 20m after: .*ship it/);
  });

  describe("merge commands handed to the user", () => {
    const MERGE = "Both PRs are green.\nMerge them:\ngh pr merge 444 --repo o/r --merge\ngh pr merge 445 --repo o/r --merge\n";
    const handsMerge = (ago: number, text = MERGE) => (sid: string) => [human(ago + 40 * MIN, sid, "go"), assistantText(ago, sid, text)];

    test("an idle lead whose last text is older than 15 minutes raises waiting-user merge with the PR numbers", () => {
      const home = build([{ name: "alpha", status: "idle", statusAgo: 50 * MIN, lead: handsMerge(20 * MIN) }]);
      expect(flagOf(run(home).out, "waiting-user", "alpha")).toBe("FLAG waiting-user alpha merge | stopped for 20m with merge commands for the user: PR 444, 445");
    });

    test("a shell-status lead raises it too, and the status word prints unchanged", () => {
      const home = build([{ name: "alpha", status: "shell", statusAgo: 50 * MIN, lead: handsMerge(20 * MIN) }]);
      const r = run(home);
      expect(r.out).toMatch(/^## alpha shell \| in status 50m /m);
      expect(flagOf(r.out, "waiting-user", "alpha")).toMatch(/^FLAG waiting-user alpha merge \| .*PR 444, 445$/);
    });

    test("it counts from the text, not the status: 15 minutes raises nothing, 15 minutes and a second does", () => {
      const at = build([{ name: "alpha", status: "idle", statusAgo: 50 * MIN, lead: handsMerge(15 * MIN) }]);
      expect(flagOf(run(at).out, "waiting-user", "alpha")).toBeUndefined();
      const over = build([{ name: "alpha", status: "idle", statusAgo: 50 * MIN, lead: handsMerge(15 * MIN + 1) }]);
      expect(flagOf(run(over).out, "waiting-user", "alpha")).toMatch(/^FLAG waiting-user alpha merge \| /);
    });

    test("the same text 5 minutes ago raises nothing however old the status is", () => {
      const home = build([{ name: "alpha", status: "idle", statusAgo: 90 * MIN, lead: handsMerge(5 * MIN) }]);
      expect(flagOf(run(home).out, "waiting-user", "alpha")).toBeUndefined();
    });

    test("a typed prompt after the text clears it", () => {
      const home = build([{ name: "alpha", status: "idle", statusAgo: 50 * MIN, lead: (sid) => [...handsMerge(20 * MIN)(sid), human(2 * MIN, sid, "merged")] }]);
      expect(flagOf(run(home).out, "waiting-user", "alpha")).toBeUndefined();
    });

    test("an auto-merge line raises nothing, and a plain line beside it is still reported alone", () => {
      const auto = build([{ name: "alpha", status: "idle", statusAgo: 50 * MIN, lead: handsMerge(20 * MIN, "Queued:\ngh pr merge 444 --repo o/r --auto --merge\n") }]);
      expect(flagOf(run(auto).out, "waiting-user", "alpha")).toBeUndefined();
      const mixed = build([{ name: "alpha", status: "idle", statusAgo: 50 * MIN, lead: handsMerge(20 * MIN, "gh pr merge 444 --auto --merge\ngh pr merge 445 --merge\n") }]);
      expect(flagOf(run(mixed).out, "waiting-user", "alpha")).toMatch(/PR 445$/);
    });

    test("a running subagent, a busy status or a question line suppresses it", () => {
      const withSub = build([{ name: "alpha", status: "idle", statusAgo: 50 * MIN, lead: handsMerge(20 * MIN), subs: [runningSub()] }]);
      expect(flagOf(run(withSub).out, "waiting-user", "alpha")).toBeUndefined();
      const busy = build([{ name: "alpha", status: "busy", statusAgo: 2 * MIN, lead: handsMerge(20 * MIN) }]);
      expect(flagOf(run(busy).out, "waiting-user", "alpha")).toBeUndefined();
      const asked = build([{ name: "alpha", status: "idle", statusAgo: 50 * MIN, lead: handsMerge(20 * MIN, MERGE + "Recommend: merge both, yes?\n") }]);
      expect(flagOf(run(asked).out, "waiting-user", "alpha")).toMatch(/^FLAG waiting-user alpha recommend \| /);
    });
  });

  test("host-saturated fires above 3.5 load per cpu and not at it", () => {
    const home = build([{ name: "alpha" }]);
    expect(run(home, ["--loadavg", "42", "--cpus", "12"]).out).not.toContain("FLAG host-saturated");
    expect(run(home, ["--loadavg", "42.1", "--cpus", "12"]).out).toMatch(/^FLAG host-saturated host load \| .*12/m);
  });

  test("host-saturated ignores a high 5-minute load when the 15-minute load is under the limit", () => {
    const home = build([{ name: "alpha" }]);
    const loadFile = path.join(home, "load");
    writeFileSync(loadFile, loadLine(50, 30));
    const r = run(home, ["--cpus", "12", "--loadavg-file", loadFile]);
    expect(r.out).not.toContain("FLAG host-saturated");
  });

  test("host-saturated names the 15-minute load in its text", () => {
    const home = build([{ name: "alpha" }]);
    const loadFile = path.join(home, "load");
    writeFileSync(loadFile, loadLine(20, 42.1));
    const r = run(home, ["--cpus", "12", "--loadavg-file", loadFile]);
    expect(flagOf(r.out, "host-saturated", "host")).toContain("15-minute load 42.1 on 12 cpus, limit 42.0");
  });

  test("disk fires above 80 percent used and not at 80", () => {
    const home = build([{ name: "alpha" }]);
    expect(run(home, ["--disk-used", "80"]).out).not.toContain("FLAG disk");
    expect(run(home, ["--disk-used", "80.5"]).out).toMatch(/^FLAG disk host home \| /m);
  });

  test("the real host facts are read when none are injected", () => {
    const home = build([{ name: "alpha" }]);
    const r = Bun.spawnSync(["python3", "-I", SCRIPT, "--home", home, "--now", String(NOW), "--json"]);
    const j = JSON.parse(r.stdout.toString());
    expect(j.host.cpus).toBeGreaterThan(0);
    expect(j.host.load15).toBeGreaterThanOrEqual(0);
    expect(j.host.disk_used_pct).toBeGreaterThan(0);
  });
});

describe("read-only", () => {
  const snapshot = (dir: string): string[] =>
    readdirSync(dir, { recursive: true, withFileTypes: true })
      .filter((e) => e.isFile())
      .map((e) => {
        const p = path.join(e.parentPath, e.name);
        const s = statSync(p);
        return p + ":" + s.size + ":" + s.mtimeMs;
      })
      .sort();

  test("a run changes nothing under HOME", () => {
    const home = build([{ name: "alpha", subs: [runningSub()] }, { name: "ghost", pid: deadPid(), start: "5" }]);
    const before = snapshot(home);
    expect(run(home).exit).toBe(0);
    expect(snapshot(home)).toEqual(before);
  });
});

describe("--watch", () => {
  async function readLines(proc: ReturnType<typeof Bun.spawn>, want: number, waitMs: number): Promise<string[]> {
    const lines: string[] = [];
    let buf = "";
    const reader = (proc.stdout as ReadableStream<Uint8Array>).getReader();
    const deadline = Date.now() + waitMs;
    while (lines.length < want && Date.now() < deadline) {
      const next = await Promise.race([reader.read(), new Promise<null>((res) => setTimeout(() => res(null), Math.max(1, deadline - Date.now())))]);
      if (next === null || next.done) break;
      buf += new TextDecoder().decode(next.value);
      const parts = buf.split("\n");
      buf = parts.pop() ?? "";
      lines.push(...parts);
    }
    reader.releaseLock();
    return lines;
  }

  // readLines abandons a pending read when its wait lapses, which swallows the next chunk, so a quiet stretch mid-stream needs one reader kept for the whole run.
  function collect(proc: ReturnType<typeof Bun.spawn>) {
    const lines: string[] = [];
    let buf = "";
    void (async () => {
      const reader = (proc.stdout as ReadableStream<Uint8Array>).getReader();
      for (;;) {
        const next = await reader.read();
        if (next.done) break;
        buf += new TextDecoder().decode(next.value);
        const parts = buf.split("\n");
        buf = parts.pop() ?? "";
        lines.push(...parts);
      }
    })();
    return lines;
  }

  async function until(lines: string[], count: number, waitMs: number) {
    const deadline = Date.now() + waitMs;
    while (lines.length < count && Date.now() < deadline) await Bun.sleep(25);
  }

  const spawnWatch = (home: string) =>
    Bun.spawn(["python3", "-I", SCRIPT, "--home", home, "--now", String(NOW), ...HOST, "--watch", "0.2"], { stdout: "pipe", stderr: "pipe" });

  test("a flag prints once across iterations and CLEAR prints when the cause goes away", async () => {
    const home = build([{ name: "alpha", status: "waiting", waitingFor: "permission prompt", statusAgo: 5 * MIN }]);
    const proc = spawnWatch(home);
    try {
      const first = await readLines(proc, 1, 5000);
      expect(first).toHaveLength(1);
      expect(first[0]).toMatch(/^FLAG waiting-user alpha permission-prompt \| /);

      // A second session raises a different flag, proving a later iteration ran without repeating the first.
      writeSession(home, { name: "beta", status: "waiting", waitingFor: "elicitation", statusAgo: 9 * MIN });
      const second = await readLines(proc, 1, 5000);
      expect(second).toHaveLength(1);
      expect(second[0]).toMatch(/^FLAG waiting-user beta elicitation \| /);

      writeSession(home, { name: "alpha", status: "busy", statusAgo: 10 });
      const third = await readLines(proc, 1, 5000);
      expect(third).toEqual(["CLEAR waiting-user alpha permission-prompt"]);

      const rest = await readLines(proc, 1, 800);
      expect(rest).toEqual([]);
    } finally {
      proc.kill();
    }
  });

  describe("host-saturated hysteresis", () => {
    const watchWithLoad = (home: string, loadFile: string) =>
      Bun.spawn(["python3", "-I", SCRIPT, "--home", home, "--now", String(NOW), ...HOST, "--cpus", "12", "--loadavg-file", loadFile, "--watch", "0.2"], { stdout: "pipe", stderr: "pipe" });

    function loadFixture() {
      const home = build([{ name: "calm" }]);
      const loadFile = path.join(home, "load");
      writeFileSync(loadFile, loadLine(10, 42.1));
      return { home, loadFile };
    }

    test("stays raised between the clear and raise limits, clears at the clear limit, and needs the raise limit again", async () => {
      const { home, loadFile } = loadFixture();
      const proc = watchWithLoad(home, loadFile);
      const lines = collect(proc);
      try {
        await until(lines, 1, 5000);
        expect(lines).toHaveLength(1);
        expect(lines[0]).toMatch(/^FLAG host-saturated host load \| 15-minute load 42\.1 on 12 cpus, limit 42\.0/);

        writeFileSync(loadFile, loadLine(20, 38.0));
        await until(lines, 2, 800);
        expect(lines).toHaveLength(1);

        writeFileSync(loadFile, loadLine(50, 36.0));
        await until(lines, 2, 5000);
        expect(lines.slice(1)).toEqual(["CLEAR host-saturated host load"]);

        writeFileSync(loadFile, loadLine(50, 41.0));
        await until(lines, 3, 800);
        expect(lines).toHaveLength(2);
      } finally {
        proc.kill();
      }
    });

    test("a one-shot run at 41.0 on 12 cpus prints no host-saturated flag", () => {
      const { home, loadFile } = loadFixture();
      writeFileSync(loadFile, "41.0\n");
      const { out } = run(home, ["--cpus", "12", "--loadavg-file", loadFile]);
      expect(flagOf(out, "host-saturated", "host")).toBeUndefined();
    });
  });

  test("a session that dies clears its flags and a quiet host prints nothing", async () => {
    const home = build([{ name: "alpha", status: "waiting", waitingFor: "permission prompt", statusAgo: 5 * MIN }, { name: "calm" }]);
    const proc = spawnWatch(home);
    try {
      expect(await readLines(proc, 1, 5000)).toHaveLength(1);
      writeSession(home, { name: "alpha", status: "waiting", waitingFor: "permission prompt", statusAgo: 5 * MIN, start: "1" });
      expect(await readLines(proc, 1, 5000)).toEqual(["CLEAR waiting-user alpha permission-prompt"]);
      expect(await readLines(proc, 1, 800)).toEqual([]);
    } finally {
      proc.kill();
    }
  });

  describe("--state", () => {
    const spawnState = (home: string, stateFile: string, extra: string[] = []) =>
      Bun.spawn(["python3", "-I", SCRIPT, "--home", home, "--now", String(NOW), ...HOST, ...extra, "--state", stateFile, "--watch", "0.2"], { stdout: "pipe", stderr: "pipe" });

    async function untilFile(file: string) {
      const deadline = Date.now() + 5000;
      while (!existsSync(file) && Date.now() < deadline) await Bun.sleep(25);
      expect(existsSync(file)).toBe(true);
    }

    // The watcher writes its state after printing, so a first run is stopped only once the file exists.
    async function firstRun(home: string, stateFile: string, extra: string[] = []) {
      const proc = spawnState(home, stateFile, extra);
      try {
        const lines = await readLines(proc, 1, 5000);
        await untilFile(stateFile);
        return lines;
      } finally {
        proc.kill();
        await proc.exited;
      }
    }

    const alpha = (): Sess => ({ name: "alpha", status: "waiting", waitingFor: "permission prompt", statusAgo: 5 * MIN });

    test("a restart with the same state file does not repeat a flag that is still up", async () => {
      const home = build([alpha()]);
      const stateFile = path.join(home, "watch-state.json");
      const first = await firstRun(home, stateFile);
      expect(first).toHaveLength(1);
      expect(first[0]).toMatch(/^FLAG waiting-user alpha permission-prompt \| /);

      const proc = spawnState(home, stateFile);
      try {
        expect(await readLines(proc, 1, 800)).toEqual([]);
        // A new flag proves the second run iterated and printed only what is new.
        writeSession(home, { name: "beta", status: "waiting", waitingFor: "elicitation", statusAgo: 9 * MIN });
        const next = await readLines(proc, 1, 5000);
        expect(next).toHaveLength(1);
        expect(next[0]).toMatch(/^FLAG waiting-user beta elicitation \| /);
      } finally {
        proc.kill();
      }
    });

    test("a restart prints CLEAR for a flag in the state file that is gone", async () => {
      const home = build([alpha()]);
      const stateFile = path.join(home, "watch-state.json");
      expect(await firstRun(home, stateFile)).toHaveLength(1);

      writeSession(home, { name: "alpha", status: "busy", statusAgo: 10 });
      const proc = spawnState(home, stateFile);
      try {
        expect(await readLines(proc, 1, 5000)).toEqual(["CLEAR waiting-user alpha permission-prompt"]);
        expect(await readLines(proc, 1, 800)).toEqual([]);
      } finally {
        proc.kill();
      }
    });

    test("a state file written 46 minutes ago is ignored and the flag prints again", async () => {
      const home = build([alpha()]);
      const stateFile = path.join(home, "watch-state.json");
      expect(await firstRun(home, stateFile)).toHaveLength(1);
      const state = JSON.parse(readFileSync(stateFile, "utf8"));
      state.time = NOW - 46 * MIN;
      writeFileSync(stateFile, JSON.stringify(state));

      const proc = spawnState(home, stateFile);
      try {
        const lines = await readLines(proc, 1, 5000);
        expect(lines).toHaveLength(1);
        expect(lines[0]).toMatch(/^FLAG waiting-user alpha permission-prompt \| /);
      } finally {
        proc.kill();
      }
    });

    test("a state file that is not JSON is ignored and the watcher keeps running", async () => {
      const home = build([alpha()]);
      const stateFile = path.join(home, "watch-state.json");
      writeFileSync(stateFile, "not json");

      const proc = spawnState(home, stateFile);
      try {
        const lines = await readLines(proc, 1, 5000);
        expect(lines).toHaveLength(1);
        expect(lines[0]).toMatch(/^FLAG waiting-user alpha permission-prompt \| /);
        await untilFile(stateFile);
        await Bun.sleep(600);
        expect(proc.exitCode).toBeNull();
        expect(JSON.parse(readFileSync(stateFile, "utf8"))).toBeTruthy();
      } finally {
        proc.kill();
      }
    });

    describe("subagent-long re-flag", () => {
      const SUB_ID = "a1b2c3d4e5f6a7b8c";
      const stateOf = (home: string) => path.join(home, "watch-state.json");
      const alphaAt = (home: string, minutes: number, over: Partial<Sub> = {}) =>
        writeSession(home, { name: "alpha", subs: [runningSub({ startedAgo: minutes * MIN, ...over })] });
      const spawnLong = (home: string, stateFile: string) =>
        Bun.spawn(["python3", "-I", SCRIPT, "--home", home, "--now", String(NOW), ...HOST, "--state", stateFile, "--watch", "0.2"], { stdout: "pipe", stderr: "pipe" });

      test("a state file from before the tiers loads, stays quiet at 30 minutes, flags again at 46 and 76, and CLEARs once", async () => {
        const home = build([]);
        alphaAt(home, 30);
        // The state shape written before re-flagging: flag keys and a time, no tiers.
        writeFileSync(stateOf(home), JSON.stringify({ time: NOW, flags: [["subagent-long", "alpha", SUB_ID]] }));
        const proc = spawnLong(home, stateOf(home));
        const lines = collect(proc);
        try {
          await until(lines, 1, 800);
          expect(lines).toEqual([]);

          alphaAt(home, 46);
          await until(lines, 1, 5000);
          expect(lines).toHaveLength(1);
          expect(lines[0]).toMatch(/^FLAG subagent-long alpha a1b2c3d4e5f6a7b8c \| .* running 46m$/);

          alphaAt(home, 50);
          await until(lines, 2, 800);
          expect(lines).toHaveLength(1);

          alphaAt(home, 76);
          await until(lines, 2, 5000);
          expect(lines).toHaveLength(2);
          expect(lines[1]).toMatch(/^FLAG subagent-long alpha a1b2c3d4e5f6a7b8c \| .* running 76m$/);

          alphaAt(home, 80, { lastAgo: 5 * MIN, notifiedAgo: 5 * MIN - 4 });
          await until(lines, 3, 5000);
          expect(lines.slice(2)).toEqual(["CLEAR subagent-long alpha a1b2c3d4e5f6a7b8c"]);
          await until(lines, 4, 800);
          expect(lines).toHaveLength(3);
        } finally {
          proc.kill();
        }
      });

      test("a restart keeps the tier already shown, so 50 minutes is quiet and 76 minutes flags", async () => {
        const home = build([]);
        alphaAt(home, 46);
        const first = spawnLong(home, stateOf(home));
        const firstLines = collect(first);
        try {
          await until(firstLines, 1, 5000);
          expect(firstLines).toHaveLength(1);
          expect(firstLines[0]).toMatch(/running 46m$/);
          await untilFile(stateOf(home));
        } finally {
          first.kill();
          await first.exited;
        }

        alphaAt(home, 50);
        const second = spawnLong(home, stateOf(home));
        const lines = collect(second);
        try {
          await until(lines, 1, 800);
          expect(lines).toEqual([]);
          alphaAt(home, 76);
          await until(lines, 1, 5000);
          expect(lines).toHaveLength(1);
          expect(lines[0]).toMatch(/running 76m$/);
        } finally {
          second.kill();
        }
      });
    });

    test("host-saturated seeded from state keeps the lower clear level, and without state 38.0 stays quiet until 42.1", async () => {
      const home = build([{ name: "calm" }]);
      const loadFile = path.join(home, "load");
      const stateFile = path.join(home, "watch-state.json");
      const loadArgs = ["--cpus", "12", "--loadavg-file", loadFile];

      writeFileSync(loadFile, "42.1\n");
      const first = await firstRun(home, stateFile, loadArgs);
      expect(first).toHaveLength(1);
      expect(first[0]).toMatch(/^FLAG host-saturated host load \| /);

      writeFileSync(loadFile, "38.0\n");
      const held = spawnState(home, stateFile, loadArgs);
      try {
        expect(await readLines(held, 1, 800)).toEqual([]);
      } finally {
        held.kill();
      }

      const fresh = path.join(home, "no-state.json");
      const quiet = spawnState(home, fresh, loadArgs);
      try {
        expect(await readLines(quiet, 1, 800)).toEqual([]);
        writeFileSync(loadFile, "42.1\n");
        const raised = await readLines(quiet, 1, 5000);
        expect(raised).toHaveLength(1);
        expect(raised[0]).toMatch(/^FLAG host-saturated host load \| /);
      } finally {
        quiet.kill();
      }
    });
  });
});
