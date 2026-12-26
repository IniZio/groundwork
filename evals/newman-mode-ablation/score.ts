import { readFileSync, readdirSync, existsSync, writeFileSync, mkdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
const OUT = process.env.EVAL_OUT ?? join(tmpdir(), "newman-mode-ablation");
const RUBRIC = readFileSync(join(import.meta.dir, "tasks/explain/hidden/rubric.json"), "utf8");
const JUDGES = Number(process.env.EVAL_JUDGES ?? 0);
function analyze(id) {
  const dir = join(OUT, id);
  const ev = readFileSync(join(dir, "stream.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => { const i = l.indexOf("\t"); try { return { t: Number(l.slice(0, i)), ...JSON.parse(l.slice(i + 1)) }; } catch { return null; } }).filter(Boolean);
  const init = ev.find((e) => e.type === "system" && e.subtype === "init"), res = ev.filter((e) => e.type === "result").at(-1);
  const spawns = [], act = new Map();
  for (const e of ev) {
    if (e.parent_tool_use_id) { const a = act.get(e.parent_tool_use_id) ?? [e.t, e.t]; a[1] = e.t; act.set(e.parent_tool_use_id, a); continue; }
    if (e.type === "assistant") for (const b of e.message?.content ?? []) if (b.type === "tool_use" && (b.name === "Agent" || b.name === "Task")) spawns.push((b.input?.subagent_type ?? "default") + (b.input?.model ? ":" + b.input.model : ""));
  }
  const pts = [...act.values()].flatMap(([a, b]) => [[a, 1], [b, -1]]).sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  let cur = 0, peak = 0; for (const p of pts) { cur += p[1]; peak = Math.max(peak, cur); }
  const s = JSON.parse(readFileSync(join(dir, "score.json"), "utf8")), final = res?.result ?? "";
  return { id, task: s.task, arm: s.arm, model: init?.model, plugins: (init?.plugins ?? []).filter((p) => ["groundwork", "pstack", "house-rules"].includes(p.name)).map((p) => p.name + "@" + p.version).join(" ") || "none", hidden: s.hidden ? s.hidden.pass + "/" + (s.hidden.pass + s.hidden.fail) : "-", wallMin: Number((s.wallMs / 60000).toFixed(1)), cost: Number((res?.total_cost_usd ?? 0).toFixed(2)), spawns: spawns.length, spawnTypes: [...new Set(spawns)].join(","), peak, questions: (final.match(/\? Recommend:/g) ?? []).length };
}
function judge(id, k) {
  const report = join(OUT, id, "repo/REPORT.md"); if (!existsSync(report)) return null;
  const prompt = readFileSync(join(import.meta.dir, "judge-prompt.txt"), "utf8").replace("{{RUBRIC}}", RUBRIC).replace("{{REPORT}}", readFileSync(report, "utf8"));
  const cwd = join(OUT, "judge-cwd"); mkdirSync(cwd, { recursive: true });
  const off = JSON.stringify({ enabledPlugins: { "groundwork@groundwork": false, "house-rules@groundwork": false, "pstack@groundwork": false } });
  const r = spawnSync("claude", ["-p", "--model", process.env.EVAL_JUDGE_MODEL ?? "claude-opus-5-5", "--output-format", "json", "--settings", off, "--strict-mcp-config", "--no-session-persistence", "--max-budget-usd", "2"], { cwd, input: prompt, encoding: "utf8" });
  try { return { id, k, ...JSON.parse(JSON.parse(r.stdout).result.match(/\{[\s\S]*\}/)[0]) }; } catch { return { id, k, error: r.stdout.slice(0, 200) }; }
}
const ids = readdirSync(OUT).filter((d) => existsSync(join(OUT, d, "score.json")));
const rows = ids.map(analyze);
console.table(rows);
const judged = [];
for (const id of ids.filter((i) => i.startsWith("explain-"))) for (let k = 1; k <= JUDGES; k++) judged.push(judge(id, k));
if (judged.length) console.table(judged.filter(Boolean).map((j) => ({ id: j.id, k: j.k, facts: j.facts?.filter(Boolean).length, traps: j.traps?.filter(Boolean).length, falseClaims: j.false_claims?.filter(Boolean).length, clarity: j.clarity, actionability: j.actionability, picture: j.picture, note: j.note ?? j.error })));
writeFileSync(join(OUT, "summary.json"), JSON.stringify({ rows, judged }, null, 1));
