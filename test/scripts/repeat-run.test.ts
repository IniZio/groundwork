import { afterAll, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const SCRIPT = path.resolve(import.meta.dir, "../../skills/deflake/scripts/repeat_run.py");

const dirs: string[] = [];
afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

function tmp(): string {
  const d = mkdtempSync(path.join(os.tmpdir(), "repeat-run-"));
  dirs.push(d);
  return d;
}

function repeat(args: string[]) {
  const r = Bun.spawnSync(["python3", "-I", SCRIPT, ...args]);
  return { code: r.exitCode, out: r.stdout.toString(), err: r.stderr.toString() };
}

const KEYS = /^(runs|fails|fail_rate|upper_95|median_s|p90_s|max_s|load|logs): (.*)$/;

function summary(out: string) {
  const pairs = out.split("\n").flatMap((line) => {
    const m = KEYS.exec(line);
    return m ? [[m[1], m[2]] as const] : [];
  });
  return Object.fromEntries(pairs);
}

function alive(pid: number): boolean {
  try {
    const stat = readFileSync("/proc/" + pid + "/stat", "utf8");
    return stat.slice(stat.lastIndexOf(")") + 2)[0] !== "Z";
  } catch {
    return false;
  }
}

function loadPids(scriptPid: number): number[] {
  const marker = "deflake-load-" + scriptPid;
  const found: number[] = [];
  for (const name of readdirSync("/proc")) {
    if (!/^\d+$/.test(name)) continue;
    try {
      if (readFileSync("/proc/" + name + "/cmdline", "utf8").includes(marker) && alive(Number(name))) found.push(Number(name));
    } catch {}
  }
  return found;
}

async function until(cond: () => boolean, ms = 4000): Promise<boolean> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (cond()) return true;
    await Bun.sleep(25);
  }
  return cond();
}

const FAIL_EVERY_THIRD = [
  "import os,sys",
  "p=sys.argv[1]",
  "n=int(open(p).read())+1 if os.path.exists(p) else 1",
  "open(p,'w').write(str(n))",
  "sys.exit(1 if n%3==0 else 0)",
].join("\n");

describe("repeat_run.py", () => {
  test("an always-passing command reports zero fails and keeps no logs", () => {
    const keep = tmp();
    const r = repeat(["--runs", "3", "--keep", keep, "--", "true"]);
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/^run 1\/3 pass exit=0 [\d.]+s$/m);
    expect(r.out).toMatch(/^run 3\/3 pass exit=0 [\d.]+s$/m);
    const s = summary(r.out);
    expect(s.runs).toBe("3");
    expect(s.fails).toBe("0");
    expect(s.fail_rate).toBe("0.00");
    expect(s.load).toBe("0");
    expect(s.logs).toBe(keep);
    expect(readdirSync(keep)).toEqual([]);
  });

  test("zero fails in 20 runs gives the rule-of-three upper bound 0.15", () => {
    const r = repeat(["--", "true"]);
    expect(r.code).toBe(0);
    const s = summary(r.out);
    expect(s.runs).toBe("20");
    expect(s.upper_95).toBe("0.15");
  });

  test("an always-failing command fails every run and its log holds the output", () => {
    const keep = tmp();
    const r = repeat(["--runs", "3", "--keep", keep, "--", "sh", "-c", "echo out-line; echo err-line >&2; exit 1"]);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/^run 2\/3 fail exit=1 [\d.]+s$/m);
    const s = summary(r.out);
    expect(s.fails).toBe("3");
    expect(s.runs).toBe("3");
    expect(s.fail_rate).toBe("1.00");
    expect(s.upper_95).toBe("1.00");
    expect(readdirSync(keep).sort()).toEqual(["run-1.log", "run-2.log", "run-3.log"]);
    const log = readFileSync(path.join(keep, "run-2.log"), "utf8");
    expect(log).toContain("out-line");
    expect(log).toContain("err-line");
  });

  test("a command failing every third run fails exactly the third and sixth of seven", () => {
    const d = tmp();
    const keep = path.join(d, "logs");
    const counter = path.join(d, "counter");
    const r = repeat(["--runs", "7", "--keep", keep, "--", "python3", "-c", FAIL_EVERY_THIRD, counter]);
    expect(r.code).toBe(1);
    const failed = [...r.out.matchAll(/^run (\d+)\/7 fail /gm)].map((m) => m[1]);
    expect(failed).toEqual(["3", "6"]);
    const s = summary(r.out);
    expect(s.fails).toBe("2");
    expect(s.fail_rate).toBe("0.29");
    expect(readdirSync(keep).sort()).toEqual(["run-3.log", "run-6.log"]);
  });

  test("one fail in ten runs gives the Wilson upper bound 0.40", () => {
    const d = tmp();
    const counter = path.join(d, "counter");
    const code = "import sys,os; p=sys.argv[1]; n=os.path.exists(p); open(p,'w').write('x'); sys.exit(0 if n else 1)";
    const r = repeat(["--runs", "10", "--keep", path.join(d, "logs"), "--", "python3", "-c", code, counter]);
    expect(r.code).toBe(1);
    const s = summary(r.out);
    expect(s.fails).toBe("1");
    expect(s.fail_rate).toBe("0.10");
    expect(s.upper_95).toBe("0.40");
  });

  test("--timeout kills a sleeping command and its child and marks the run timeout", () => {
    const d = tmp();
    const pidFile = path.join(d, "child.pid");
    const started = Date.now();
    const r = repeat(["--runs", "1", "--timeout", "1", "--keep", path.join(d, "logs"), "--", "sh", "-c", `sleep 60 & echo $! > ${pidFile}; wait`]);
    expect(Date.now() - started).toBeLessThan(5000);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/^run 1\/1 fail timeout [\d.]+s$/m);
    expect(summary(r.out).fails).toBe("1");
    const child = Number(readFileSync(pidFile, "utf8").trim());
    expect(child).toBeGreaterThan(1);
    expect(alive(child)).toBe(false);
  });

  test("--load 2 runs two busy loops during the session and none after a normal exit", () => {
    const d = tmp();
    const seen = path.join(d, "seen");
    const code = [
      "import os,sys",
      "m='deflake-load-'+str(os.getppid())",
      "n=0",
      "for p in os.listdir('/proc'):",
      "  try: n+=m in open('/proc/'+p+'/cmdline').read()",
      "  except OSError: pass",
      "open(sys.argv[1],'w').write(str(n))",
    ].join("\n");
    const proc = Bun.spawnSync(["python3", "-I", SCRIPT, "--runs", "1", "--load", "2", "--", "python3", "-c", code, seen]);
    expect(proc.exitCode).toBe(0);
    expect(readFileSync(seen, "utf8")).toBe("2");
    expect(summary(proc.stdout.toString()).load).toBe("2");
    expect(loadPids(proc.pid ?? 0)).toEqual([]);
  });

  test("SIGTERM to the script stops the load, the running command and its child", async () => {
    const d = tmp();
    const pidFile = path.join(d, "child.pid");
    const proc = Bun.spawn(["python3", "-I", SCRIPT, "--runs", "5", "--load", "2", "--keep", path.join(d, "logs"), "--", "sh", "-c", `sleep 60 & echo $! > ${pidFile}; wait`], { stdout: "pipe", stderr: "pipe" });
    expect(await until(() => existsSync(pidFile) && readFileSync(pidFile, "utf8").trim() !== "" && loadPids(proc.pid).length === 2)).toBe(true);
    const child = Number(readFileSync(pidFile, "utf8").trim());
    expect(alive(child)).toBe(true);
    proc.kill("SIGTERM");
    await proc.exited;
    expect(proc.exitCode).not.toBe(0);
    expect(loadPids(proc.pid)).toEqual([]);
    expect(await until(() => !alive(child))).toBe(true);
  });

  test("SIGKILL to the script still ends the load", async () => {
    const proc = Bun.spawn(["python3", "-I", SCRIPT, "--runs", "1", "--load", "2", "--keep", tmp(), "--", "sleep", "30"], { stdout: "pipe", stderr: "pipe" });
    expect(await until(() => loadPids(proc.pid).length === 2)).toBe(true);
    proc.kill("SIGKILL");
    await proc.exited;
    expect(await until(() => loadPids(proc.pid).length === 0)).toBe(true);
  });

  test("--stop-on-fail stops at the first fail", () => {
    const r = repeat(["--runs", "5", "--stop-on-fail", "--keep", tmp(), "--", "sh", "-c", "exit 1"]);
    expect(r.code).toBe(1);
    expect(r.out.match(/^run \d+\//gm)).toEqual(["run 1/"]);
    const s = summary(r.out);
    expect(s.runs).toBe("1");
    expect(s.fails).toBe("1");
  });

  test("--json prints the summary as one JSON object", () => {
    const keep = tmp();
    const r = repeat(["--runs", "4", "--json", "--keep", keep, "--", "true"]);
    expect(r.code).toBe(0);
    const j = JSON.parse(r.out);
    expect(Object.keys(j).sort()).toEqual(["fail_rate", "fails", "load", "logs", "max_s", "median_s", "p90_s", "runs", "upper_95"]);
    expect(j.runs).toBe(4);
    expect(j.fails).toBe(0);
    expect(j.fail_rate).toBe(0);
    expect(j.upper_95).toBe(0.75);
    expect(j.load).toBe(0);
    expect(j.logs).toBe(keep);
  });

  test("--load auto starts two busy loops per cpu", () => {
    const r = repeat(["--runs", "1", "--load", "auto", "--", "true"]);
    expect(r.code).toBe(0);
    expect(Number(summary(r.out).load)).toBe(2 * os.cpus().length);
  });

  test.each([
    ["no command separator", ["--runs", "2", "true"]],
    ["empty command", ["--runs", "2", "--"]],
    ["zero runs", ["--runs", "0", "--", "true"]],
    ["non-numeric load", ["--load", "lots", "--", "true"]],
    ["zero timeout", ["--timeout", "0", "--", "true"]],
    ["unknown flag", ["--bogus", "--", "true"]],
    ["missing executable", ["--runs", "1", "--", "/nonexistent/deflake-test-binary"]],
  ])("usage error exits 2: %s", (_name, args) => {
    const r = repeat(args as string[]);
    expect(r.code).toBe(2);
    expect(r.err).toMatch(/usage: repeat_run\.py|deflake-test-binary/);
  });
});
