import { afterAll, describe, expect, test } from "bun:test";
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const SCRIPT = path.resolve(import.meta.dir, "../../skills/watch-sessions/scripts/host_load.py");

const roots: string[] = [];
afterAll(() => {
  for (const r of roots) {
    Bun.spawnSync(["chmod", "-R", "u+rwX", r]);
    rmSync(r, { recursive: true, force: true });
  }
});

const ID_A = "abcdef012345" + "0".repeat(52);
const ID_B = "fedcba987654" + "1".repeat(52);

interface Thread {
  tid: number;
  comm: string;
  state: string;
}

interface Proc {
  pid: number;
  comm: string;
  ppid?: number;
  cgroup?: string;
  cwd?: string;
  threads: Thread[];
}

const PLAIN_CGROUP = "0::/user.slice/user-1000.slice/session-3.scope\n";
const dockerScope = (id: string) => "0::/system.slice/docker-" + id + ".scope\n";

const statLine = (pid: number, comm: string, state: string, ppid: number) =>
  pid + " (" + comm + ") " + state + " " + ppid + " " + pid + " " + pid + " 0 -1 4194560 0 0 0 0 5 3 0 0 20 0 1 0 12345 1000000 100 18446744073709551615\n";

const cpuStat = (cpu: number[], processes: number, cpus = 2) =>
  ["cpu  " + cpu.join(" ") + " 0 0", ...Array.from({ length: cpus }, (_, i) => "cpu" + i + " " + cpu.map((v) => Math.floor(v / cpus)).join(" ") + " 0 0"), "ctxt 99", "processes " + processes, "procs_running 3", ""].join("\n");

const ZERO_CPU = cpuStat([1000, 0, 500, 8000, 500, 0, 0, 0], 1000);

function makeRoot(prefix: string): string {
  const root = mkdtempSync(path.join(tmpdir(), prefix));
  roots.push(root);
  return root;
}

function dir(root: string, ...parts: string[]): string {
  const p = path.join(root, ...parts);
  mkdirSync(p, { recursive: true });
  return p;
}

function writeProc(procDir: string, p: Proc) {
  const pd = dir(procDir, String(p.pid));
  writeFileSync(path.join(pd, "stat"), statLine(p.pid, p.comm, "S", p.ppid ?? 1));
  writeFileSync(path.join(pd, "cgroup"), p.cgroup ?? PLAIN_CGROUP);
  if (p.cwd) symlinkSync(p.cwd, path.join(pd, "cwd"));
  for (const t of p.threads) {
    const td = dir(pd, "task", String(t.tid));
    writeFileSync(path.join(td, "stat"), statLine(t.tid, t.comm, t.state, p.ppid ?? 1));
  }
}

function buildProc(procs: Proc[], stat = ZERO_CPU): string {
  const procDir = dir(makeRoot("host-load-"), "proc");
  writeFileSync(path.join(procDir, "stat"), stat);
  writeFileSync(path.join(procDir, "loadavg"), "12.50 10.25 8.00 4/300 99999\n");
  for (const p of procs) writeProc(procDir, p);
  return procDir;
}

const rThread = (tid: number, comm: string): Thread => ({ tid, comm, state: "R" });

// Directories the cwd links point at are real, so the git-checkout-root rule sees a real .git.
function workspace() {
  const root = makeRoot("host-load-ws-");
  const worktree = dir(root, "work", "acme-widget", ".worktrees", "feat-x");
  const worktreeSub = dir(worktree, "src");
  const checkout = dir(root, "work", "solo-repo");
  dir(checkout, ".git");
  const elsewhere = dir(root, "elsewhere");
  return { root, worktree, worktreeSub, checkout, elsewhere };
}

function run(procDir: string, extra: string[] = [], env: Record<string, string> = {}) {
  const r = Bun.spawnSync(["python3", "-I", SCRIPT, "--proc", procDir, "--samples", "2", "--interval", "0", ...extra], { env: { ...process.env, ...env } });
  return { exit: r.exitCode, out: r.stdout.toString(), err: r.stderr.toString() };
}

interface OwnerRow {
  owner: string;
  threads: number;
  share_pct: number;
}
interface Report {
  samples: number;
  cpu: { elapsed_s: number; user: number; nice: number; system: number; idle: number; iowait: number; starts_per_sec: number } | null;
  cpu_note: string | null;
  loadavg: number[];
  by_owner: { owner: string; threads: number }[];
  top_owners: OwnerRow[];
  thread_names: { name: string; threads: number }[];
}

function runJson(procDir: string, extra: string[] = []): Report {
  const r = run(procDir, ["--json", ...extra]);
  if (r.exit !== 0) throw new Error("host_load exited " + r.exit + ": " + r.err);
  return JSON.parse(r.out) as Report;
}

const ownersOf = (rep: Report) => Object.fromEntries(rep.top_owners.map((o) => [o.owner, o.threads]));

describe("owner attribution", () => {
  test("a container process is owned by its 12-hex id, then renamed through the names file", () => {
    const proc = buildProc([
      { pid: 200, comm: "eslint", cgroup: dockerScope(ID_A), threads: [rThread(200, "eslint"), rThread(201, "eslint")] },
      { pid: 210, comm: "tsc", cgroup: "12:cpu,cpuacct:/docker/" + ID_B + "\n", threads: [rThread(210, "tsc")] },
    ]);
    expect(ownersOf(runJson(proc))).toEqual({ ["container:" + ID_A.slice(0, 12)]: 2, ["container:" + ID_B.slice(0, 12)]: 1 });

    const names = path.join(makeRoot("host-load-names-"), "names.txt");
    writeFileSync(names, ID_A.slice(0, 12) + " lint-gate\n\n" + ID_B.slice(0, 12) + " web build 2\n");
    expect(ownersOf(runJson(proc, ["--container-names", names]))).toEqual({ "container:lint-gate": 2, "container:web build 2": 1 });
  });

  test("a container id missing from the names file keeps its hex id", () => {
    const proc = buildProc([{ pid: 200, comm: "eslint", cgroup: dockerScope(ID_A), threads: [rThread(200, "eslint")] }]);
    const names = path.join(makeRoot("host-load-names-"), "names.txt");
    writeFileSync(names, ID_B.slice(0, 12) + " other-box\n");
    expect(ownersOf(runJson(proc, ["--container-names", names]))).toEqual({ ["container:" + ID_A.slice(0, 12)]: 1 });
  });

  test("never runs docker, even when a names file is given", () => {
    const bin = dir(makeRoot("host-load-bin-"), "bin");
    const marker = path.join(bin, "docker-ran");
    const stub = path.join(bin, "docker");
    writeFileSync(stub, "#!/bin/sh\ntouch " + marker + "\n");
    chmodSync(stub, 0o755);
    const env = { PATH: bin + ":" + process.env.PATH };
    // Positive control: the stub does leave the marker when something calls it.
    Bun.spawnSync(["docker"], { env });
    expect(statSync(marker).isFile()).toBe(true);
    rmSync(marker);

    const proc = buildProc([{ pid: 200, comm: "eslint", cgroup: dockerScope(ID_A), threads: [rThread(200, "eslint")] }]);
    const names = path.join(makeRoot("host-load-names-"), "names.txt");
    writeFileSync(names, ID_A.slice(0, 12) + " lint-gate\n");
    expect(run(proc, ["--container-names", names], env).exit).toBe(0);
    expect(() => statSync(marker)).toThrow();
  });

  test("a process whose cwd is inside a worktree is owned by session:<repo>/<worktree>", () => {
    const ws = workspace();
    const proc = buildProc([
      { pid: 300, comm: "bun", cwd: ws.worktree, threads: [rThread(300, "bun")] },
      { pid: 301, comm: "node", cwd: ws.worktreeSub, threads: [rThread(301, "node")] },
    ]);
    expect(ownersOf(runJson(proc))).toEqual({ "session:acme-widget/feat-x": 2 });
  });

  test("a process in a git checkout root is owned by session:<repo>", () => {
    const ws = workspace();
    const proc = buildProc([{ pid: 100, comm: "claude", cwd: ws.checkout, threads: [rThread(100, "claude")] }]);
    expect(ownersOf(runJson(proc))).toEqual({ "session:solo-repo": 1 });
  });

  test("a child with an unrelated cwd is owned through its parent, up to 8 levels", () => {
    const ws = workspace();
    const near = buildProc([
      { pid: 300, comm: "bun", ppid: 1, cwd: ws.worktree, threads: [] },
      { pid: 301, comm: "sh", ppid: 300, cwd: ws.elsewhere, threads: [] },
      { pid: 302, comm: "make", ppid: 301, cwd: ws.elsewhere, threads: [rThread(302, "make")] },
    ]);
    expect(ownersOf(runJson(near))).toEqual({ "session:acme-widget/feat-x": 1 });

    const chain: Proc[] = [{ pid: 300, comm: "bun", ppid: 1, cwd: ws.worktree, threads: [] }];
    for (let i = 1; i <= 12; i++) chain.push({ pid: 300 + i, comm: "sh", ppid: 299 + i, cwd: ws.elsewhere, threads: i === 12 ? [rThread(400, "deep")] : [] });
    expect(ownersOf(runJson(buildProc(chain)))).toEqual({ "other:sh": 1 });
  });

  test("a process with no session anywhere in its ancestry is owned by other:<comm>", () => {
    const ws = workspace();
    const proc = buildProc([
      { pid: 500, comm: "cron", ppid: 1, cwd: ws.elsewhere, threads: [rThread(500, "cron")] },
      { pid: 501, comm: "nocwd", ppid: 1, threads: [rThread(501, "nocwd")] },
    ]);
    expect(ownersOf(runJson(proc))).toEqual({ "other:cron": 1, "other:nocwd": 1 });
  });

  test("owner names come from the paths, not from a built-in repo list", () => {
    const root = makeRoot("host-load-ws-");
    const other = dir(root, "srv", "zeta.app", ".worktrees", "hot-fix");
    const proc = buildProc([{ pid: 300, comm: "bun", cwd: other, threads: [rThread(300, "bun")] }]);
    expect(ownersOf(runJson(proc))).toEqual({ "session:zeta.app/hot-fix": 1 });
  });
});

describe("what counts as runnable", () => {
  test("only threads in state R are counted, whatever the comm looks like", () => {
    const proc = buildProc([
      {
        pid: 600,
        comm: "mix",
        threads: [
          { tid: 600, comm: "worker", state: "R" },
          { tid: 601, comm: "worker", state: "R" },
          { tid: 602, comm: "worker", state: "S" },
          { tid: 603, comm: "worker", state: "D" },
          { tid: 604, comm: "x) R 1 (y", state: "S" },
          { tid: 605, comm: "npm ci", state: "R" },
        ],
      },
    ]);
    const rep = runJson(proc);
    expect(ownersOf(rep)).toEqual({ "other:mix": 3 });
    expect(rep.thread_names).toEqual([
      { name: "worker", threads: 2 },
      { name: "npm ci", threads: 1 },
    ]);
  });

  test("lists at most 12 owners in detail and 8 thread names, largest first", () => {
    const procs: Proc[] = [];
    for (let i = 0; i < 14; i++) {
      const id = i.toString(16).padStart(12, "a") + "0".repeat(52);
      const threads = Array.from({ length: i + 1 }, (_, k) => rThread(1000 * (i + 1) + k, "name" + (i % 10)));
      procs.push({ pid: 1000 * (i + 1), comm: "p", cgroup: dockerScope(id), threads });
    }
    const rep = runJson(buildProc(procs));
    expect(rep.top_owners).toHaveLength(12);
    expect(rep.top_owners.map((o) => o.threads)).toEqual([14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3]);
    expect(rep.by_owner).toEqual([{ owner: "container", threads: 105 }]);
    expect(rep.thread_names).toHaveLength(8);
    expect(rep.thread_names[0]).toEqual({ name: "name3", threads: 4 + 14 });
  });
});

describe("report", () => {
  function reportFixture() {
    const ws = workspace();
    return buildProc([
      { pid: 100, comm: "claude", cwd: ws.checkout, threads: [rThread(100, "claude"), { tid: 101, comm: "claude", state: "S" }] },
      { pid: 200, comm: "lint", cgroup: dockerScope(ID_A), threads: [rThread(200, "eslint"), rThread(201, "eslint"), { tid: 202, comm: "eslint", state: "D" }] },
      { pid: 300, comm: "bun", ppid: 1, cwd: ws.worktree, threads: [rThread(300, "bun")] },
      { pid: 400, comm: "make", ppid: 300, cwd: ws.elsewhere, threads: [rThread(400, "make")] },
      { pid: 500, comm: "cron", ppid: 1, cwd: ws.elsewhere, threads: [rThread(500, "cron")] },
    ]);
  }

  test("text output is exact, and a run with no CPU time elapsed says so instead of dividing", () => {
    const names = path.join(makeRoot("host-load-names-"), "names.txt");
    writeFileSync(names, ID_A.slice(0, 12) + " lint-gate\n");
    const r = run(reportFixture(), ["--container-names", names]);
    expect(r.exit).toBe(0);
    expect(r.out).toBe(
      [
        "no CPU time elapsed",
        "runnable threads by owner (average per sample, 2 samples):",
        "     2.0  container",
        "     2.0  session:acme-widget",
        "     1.0  other",
        "     1.0  session:solo-repo",
        "top owners in detail:",
        "     2.0   33%  container:lint-gate",
        "     2.0   33%  session:acme-widget/feat-x",
        "     1.0   17%  other:cron",
        "     1.0   17%  session:solo-repo",
        "most common runnable thread names:",
        "     2.0  eslint",
        "     1.0  bun",
        "     1.0  claude",
        "     1.0  cron",
        "     1.0  make",
        "",
      ].join("\n"),
    );
  });

  test("--json carries the same numbers as the text", () => {
    const names = path.join(makeRoot("host-load-names-"), "names.txt");
    writeFileSync(names, ID_A.slice(0, 12) + " lint-gate\n");
    const rep = runJson(reportFixture(), ["--container-names", names]);
    expect(rep.samples).toBe(2);
    expect(rep.cpu).toBeNull();
    expect(rep.cpu_note).toBe("no CPU time elapsed");
    expect(rep.loadavg).toEqual([12.5, 10.25, 8]);
    expect(rep.by_owner).toEqual([
      { owner: "container", threads: 2 },
      { owner: "session:acme-widget", threads: 2 },
      { owner: "other", threads: 1 },
      { owner: "session:solo-repo", threads: 1 },
    ]);
    expect(rep.top_owners).toEqual([
      { owner: "container:lint-gate", threads: 2, share_pct: 33 },
      { owner: "session:acme-widget/feat-x", threads: 2, share_pct: 33 },
      { owner: "other:cron", threads: 1, share_pct: 17 },
      { owner: "session:solo-repo", threads: 1, share_pct: 17 },
    ]);
    expect(rep.thread_names).toEqual([
      { name: "eslint", threads: 2 },
      { name: "bun", threads: 1 },
      { name: "claude", threads: 1 },
      { name: "cron", threads: 1 },
      { name: "make", threads: 1 },
    ]);
  });

  test("an idle host lists nothing under each heading", () => {
    const rep = runJson(buildProc([{ pid: 700, comm: "sleep", threads: [{ tid: 700, comm: "sleep", state: "S" }] }]));
    expect(rep.by_owner).toEqual([]);
    expect(rep.top_owners).toEqual([]);
    expect(rep.thread_names).toEqual([]);
  });

  // The one thread's stat file is a FIFO. The writer opens it first, which only succeeds once the run has read the first /proc/stat
  // and started sampling. Only then does it swap in the last /proc/stat, so the run sees two different readings without a timing guess.
  async function cpuRun(first: string, last: string, extra: string[]) {
    const procDir = buildProc([{ pid: 700, comm: "spin", threads: [] }], first);
    const fifo = path.join(dir(procDir, "700", "task", "700"), "stat");
    expect(Bun.spawnSync(["mkfifo", fifo]).exitCode).toBe(0);
    const feed = dir(makeRoot("host-load-feed-"), "feed");
    writeFileSync(path.join(feed, "thread"), statLine(700, "spin", "R", 1));
    writeFileSync(path.join(procDir, "stat.next"), last);
    const writer = Bun.spawn(["sh", "-c", 'exec 3> "$1"; mv "$2/stat.next" "$2/stat"; cat "$3" >&3', "sh", fifo, procDir, path.join(feed, "thread")]);
    const py = Bun.spawn(["python3", "-I", SCRIPT, "--proc", procDir, "--samples", "1", "--interval", "0", ...extra], { stdout: "pipe", stderr: "pipe" });
    const timer = setTimeout(() => py.kill(), 10000);
    const [out, err, exit] = await Promise.all([new Response(py.stdout).text(), new Response(py.stderr).text(), py.exited]);
    clearTimeout(timer);
    writer.kill();
    return { exit, out, err };
  }

  const FIRST = cpuStat([1000, 0, 500, 8000, 500, 0, 0, 0], 1000);
  const LAST = cpuStat([1400, 0, 600, 8400, 600, 0, 0, 0], 1050);

  test("CPU shares and process starts per second come from the first and last reading", async () => {
    const r = await cpuRun(FIRST, LAST, []);
    expect(r.exit).toBe(0);
    expect(r.out.split("\n")[0]).toBe("cpu over 5.0s: user 40.0%, nice 0.0%, system 10.0%, idle 40.0%, iowait 10.0%; process starts 10.0/s");
  }, 20000);

  test("--json carries the CPU shares too", async () => {
    const r = await cpuRun(FIRST, LAST, ["--json"]);
    expect(r.exit).toBe(0);
    const rep = JSON.parse(r.out) as Report;
    expect(rep.cpu).toEqual({ elapsed_s: 5, user: 40, nice: 0, system: 10, idle: 40, iowait: 10, starts_per_sec: 10 });
    expect(rep.cpu_note).toBeNull();
  }, 20000);
});

describe("read-only and argument handling", () => {
  test("reads only under --proc: a write-protected fixture is left byte-for-byte as it was", () => {
    const ws = workspace();
    const proc = buildProc([
      { pid: 300, comm: "bun", cwd: ws.worktree, threads: [rThread(300, "bun")] },
      { pid: 200, comm: "eslint", cgroup: dockerScope(ID_A), threads: [rThread(200, "eslint")] },
    ]);
    const snapshot = () => {
      const seen: string[] = [];
      const walk = (d: string) => {
        for (const e of readdirSync(d, { withFileTypes: true })) {
          const p = path.join(d, e.name);
          const st = statSync(p, { throwIfNoEntry: false });
          seen.push(p + ":" + (st ? st.mtimeMs + ":" + st.size : "dangling"));
          if (e.isDirectory()) walk(p);
          else if (e.isFile()) seen.push(readFileSync(p, "utf8"));
        }
      };
      walk(proc);
      return seen;
    };
    Bun.spawnSync(["chmod", "-R", "a-w", proc]);
    const before = snapshot();
    const r = run(proc);
    expect(r.exit).toBe(0);
    expect(r.out).toContain("session:acme-widget/feat-x");
    expect(snapshot()).toEqual(before);
  });

  test("a --proc directory without /proc/stat fails with a message and a non-zero exit", () => {
    const empty = dir(makeRoot("host-load-empty-"), "proc");
    const r = run(empty);
    expect(r.exit).not.toBe(0);
    expect(r.err).toContain("stat");
  });

  test("a missing names file fails with a message and a non-zero exit", () => {
    const proc = buildProc([]);
    const r = run(proc, ["--container-names", path.join(makeRoot("host-load-names-"), "nope.txt")]);
    expect(r.exit).not.toBe(0);
    expect(r.err).toContain("nope.txt");
  });
});
