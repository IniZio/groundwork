import { mkdirSync, cpSync, rmSync, writeFileSync, createWriteStream, existsSync, readFileSync, readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
const F2 = join(import.meta.dir, "tasks"), OUT = process.env.EVAL_OUT ?? join(tmpdir(), "newman-mode-ablation");
const OFF = { "groundwork@groundwork": false, "house-rules@groundwork": false };
const ARMS = {
  none: { settings: { enabledPlugins: { ...OFF, "pstack@groundwork": false } }, prefix: "" },
  pstack: { settings: { enabledPlugins: OFF }, prefix: "/pstack:poteto-mode " },
  groundwork: { settings: {}, prefix: "/groundwork:newman-mode " },
  variant: { settings: { enabledPlugins: { "groundwork@groundwork": false } }, prefix: "/groundwork:newman-mode ", args: process.env.EVAL_VARIANT_DIR ? ["--plugin-dir", process.env.EVAL_VARIANT_DIR] : null },
};
const MODEL = process.env.EVAL_MODEL ?? "claude-opus-5-5";
const REPS = Number(process.env.EVAL_REPS ?? 3), CONC = Number(process.env.EVAL_CONC ?? 6), CAP = process.env.EVAL_CAP ?? "15";
const TAIL = "\n\nWork in this directory only. There is no remote, so do not push or open a pull request.";
const STRIP = ["CLAUDECODE","CLAUDE_CODE_SESSION_ID","CLAUDE_CODE_CHILD_SESSION","CLAUDE_PID","CLAUDE_CODE_MESSAGING_SOCKET","CLAUDE_CODE_MESSAGING_TOKEN","CLAUDE_CODE_CHILD_NOTES_DIR","CLAUDE_CODE_SESSION_ATTENDED","CLAUDE_CODE_ENTRYPOINT","CLAUDE_CODE_EXECPATH","CLAUDE_PROJECT_DIR","CLAUDE_PLUGIN_ROOT"];
const env = { ...process.env }; for (const k of STRIP) delete env[k];
const penv = { ...process.env, PATH: "/usr/bin:" + process.env.PATH };
const count = (r) => { const s = r.stderr + r.stdout; return { pass: Number(/(\d+) pass/.exec(s)?.[1] ?? 0), fail: Number(/(\d+) fail/.exec(s)?.[1] ?? 0), errors: Number(/(\d+) error/.exec(s)?.[1] ?? 0), exit: r.status, fails: [...s.matchAll(/^\(fail\) (.*?)(?: \[[\d.]+ms\])?$/gm)].map((m) => m[1]) }; };
async function run(task, arm, rep) {
  if (arm === "variant" && !ARMS.variant.args) throw new Error("variant arm needs EVAL_VARIANT_DIR");
  const id = task + "-" + arm + "-" + rep, out = OUT + "/" + id, dir = out + "/repo";
  if (existsSync(out + "/score.json")) { console.log("skip", id); return; }
  rmSync(out, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
  cpSync(F2 + "/" + task + "/fixture", dir, { recursive: true });
  spawnSync("sh", ["-c", "git init -q && git add -A && git -c user.name=eval -c user.email=eval@example.com commit -qm init"], { cwd: dir });
  const prompt = ARMS[arm].prefix + readFileSync(F2 + "/" + task + "/prompt.txt", "utf8").trim() + TAIL;
  const args = ["-p", prompt, "--model", MODEL, "--output-format", "stream-json", "--verbose", "--settings", JSON.stringify(ARMS[arm].settings), "--strict-mcp-config", "--max-budget-usd", CAP, ...(ARMS[arm].args ?? [])];
  const start = Date.now();
  const proc = Bun.spawn(["claude", ...args], { cwd: dir, env, stdin: "ignore", stdout: "pipe", stderr: "pipe" });
  let timedOut = false; const timer = setTimeout(() => { timedOut = true; proc.kill(); }, 60 * 60 * 1000);
  const log = createWriteStream(out + "/stream.jsonl"); const dec = new TextDecoder(); let buf = "";
  for await (const chunk of proc.stdout) { buf += dec.decode(chunk, { stream: true }); let i; while ((i = buf.indexOf("\n")) >= 0) { log.write(Date.now() + "\t" + buf.slice(0, i) + "\n"); buf = buf.slice(i + 1); } }
  if (buf) log.write(Date.now() + "\t" + buf + "\n");
  const code = await proc.exited; clearTimeout(timer); log.end();
  const wallMs = Date.now() - start;
  writeFileSync(out + "/stderr.txt", await new Response(proc.stderr).text());
  const visible = count(spawnSync("bun", ["test"], { cwd: dir, env: penv, encoding: "utf8", timeout: 180000 }));
  const hiddenDir = F2 + "/" + task + "/hidden"; let hidden = null, hiddenRaw = "";
  if (readdirSync(hiddenDir).some((f) => f.endsWith(".test.ts"))) {
    rmSync(dir + "/tests-hidden", { recursive: true, force: true }); cpSync(hiddenDir, dir + "/tests-hidden", { recursive: true });
    const r = spawnSync("bun", ["test", "tests-hidden"], { cwd: dir, env: penv, encoding: "utf8", timeout: 300000 }); hidden = count(r); hiddenRaw = (r.stderr + r.stdout).slice(-4000);
  }
  const git = spawnSync("sh", ["-c", "git status --porcelain | wc -l; git log --oneline --all | wc -l; git branch --list | wc -l"], { cwd: dir, encoding: "utf8" }).stdout.trim().split("\n").map(Number);
  writeFileSync(out + "/score.json", JSON.stringify({ id, task, arm, rep, model: MODEL, exit: code, timedOut, wallMs, visible, hidden, git: { dirty: git[0], commits: git[1], branches: git[2] }, hasReport: existsSync(dir + "/REPORT.md"), hiddenRaw }, null, 1));
  console.log("done", id, code, Math.round(wallMs / 1000) + "s");
}
const tasks = (process.env.EVAL_TASKS ?? "wide,bug,design,explain").split(",");
const queue = []; for (let rep = 1; rep <= REPS; rep++) for (const task of tasks) for (const arm of (process.env.EVAL_ARMS ?? "none,pstack,groundwork").split(",")) queue.push([task, arm, rep]);
await Promise.all(Array.from({ length: CONC }, async () => { for (;;) { const j = queue.shift(); if (!j) return; try { await run(...j); } catch (e) { console.log("error", j.join("-"), String(e)); } } }));
console.log("ALL DONE");
