#!/usr/bin/env bun
import { $ } from "bun";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { projectionsOrExit } from "./projections.ts";

const CHANGES = ["added", "removed", "modified", "same"];

type Change = "added" | "removed" | "modified" | "same";
interface Box { id: string; in: string; kind: string; label: string; change?: Change; lines?: Record<string, [string, string]> }
interface Arrow { from: string; to: string; kind: string; change?: Change; at?: string }
interface Spec { title: string; boxes: Box[]; arrows: Arrow[] }
type Side = "before" | "after";

const changeOf = (item: Box | Arrow): Change => item.change ?? "same";
const on = (side: Side) => (item: Box | Arrow) => changeOf(item) !== (side === "before" ? "added" : "removed");
const nameOf = (a: Arrow) => `${a.from} -> ${a.to}`;

function specErrors(spec: Spec): string[] {
  const out: string[] = [];
  const byId = new Map<string, Box>();
  for (const b of spec.boxes) {
    if (byId.has(b.id)) out.push(`box "${b.id}" is listed twice`);
    byId.set(b.id, b);
    const differs = Object.values(b.lines ?? {}).some(([before, after]) => before !== after);
    if (!CHANGES.includes(changeOf(b))) out.push(`box "${b.id}" has change "${b.change}"; use ${CHANGES.join(", ")}`);
    else if (changeOf(b) === "modified" && !differs) out.push(`box "${b.id}" is modified but no line differs; add lines: { name: [before, after] }`);
    else if (changeOf(b) !== "modified" && b.lines) out.push(`box "${b.id}" has lines but is not modified; put the signature in its label`);
  }
  for (const a of spec.arrows) {
    if (!["added", "removed", "same"].includes(changeOf(a))) out.push(`${nameOf(a)}: change "${a.change}"; use added, removed, same`);
    for (const id of [a.from, a.to]) {
      const box = byId.get(id);
      if (!box) out.push(`${nameOf(a)}: no box "${id}"`);
      else if (["added", "removed"].includes(changeOf(box)) && changeOf(a) !== changeOf(box)) out.push(`${nameOf(a)}: must be ${box.change}, because box "${id}" is`);
    }
  }
  if ([...spec.boxes, ...spec.arrows].every((i) => changeOf(i) === "same")) out.push("nothing changed, so there is nothing to draw");
  return out;
}

/** The last name before the parameters, so `Service.pictures(task) map` is called as `pictures`. */
const calledName = (label: string) => label.split("(")[0]?.trim().split(/[.\s/]/).pop() ?? label;

async function siteErrors(spec: Spec, base: string | undefined, head: string): Promise<{ errors: string[]; sites: string[] }> {
  const errors: string[] = [];
  const sites: string[] = [];
  for (const a of spec.arrows) {
    const [, file, line] = /^(.+):(\d+)$/.exec(a.at ?? "") ?? [];
    const rev = changeOf(a) === "removed" ? base : head;
    if (!file || !line) errors.push(`${nameOf(a)}: needs at: "path:line", the line that makes this relation`);
    else if (!rev) errors.push(`${nameOf(a)}: is removed, so pass --base <rev> to read ${a.at}`);
    else {
      const source = await $`git show ${`${rev}:${file}`}`.quiet().nothrow();
      const code = source.exitCode === 0 ? source.text().split("\n")[Number(line) - 1]?.trim() : "";
      const target = calledName(spec.boxes.find((b) => b.id === a.to)?.label ?? a.to);
      if (!code) errors.push(`${nameOf(a)}: ${a.at} has no code at ${rev}`);
      else if (a.kind === "calls" && !code.includes(target)) errors.push(`${nameOf(a)}: ${a.at} does not mention "${target}": ${code}`);
      else sites.push(`${nameOf(a)}  ${a.at}  ${code}`);
    }
  }
  return { errors, sites };
}

function extraction(spec: Spec, side: Side) {
  const boxes = spec.boxes.filter(on(side));
  const modules = [...new Set(boxes.map((b) => b.in))];
  return {
    protocolVersion: 0,
    schema: "architecture/v0",
    entities: [
      ...modules.map((m) => ({ id: `module:${m}`, kind: "module", label: m })),
      ...boxes.map((b) => ({ id: b.id, kind: b.kind, label: b.label, data: Object.fromEntries(Object.entries(b.lines ?? {}).map(([k, v]) => [k, v[side === "before" ? 0 : 1]])) })),
    ],
    relationships: [
      ...boxes.map((b) => ({ id: `in:${b.id}`, kind: "contains", from: `module:${b.in}`, to: b.id })),
      ...spec.arrows.flatMap((a) => (on(side)(a) ? [{ id: `${a.kind}:${a.from}>${a.to}`, kind: a.kind, from: a.from, to: a.to }] : [])),
    ],
  };
}

const CALLERS_GIT = ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_COMMON_DIR", "GIT_OBJECT_DIRECTORY", "GIT_NAMESPACE", "GIT_CEILING_DIRECTORIES"];

/** Git prefers these over the working directory, so a caller that sets them would have the throwaway repository made in its own. */
const throwawayEnv = (): Record<string, string> =>
  Object.fromEntries(Object.entries(process.env).filter((e): e is [string, string] => e[1] !== undefined && !CALLERS_GIT.includes(e[0])));

/** Projections reads definitions from a git repository with a commit, so the render gets a throwaway one. */
async function draw(cli: string, spec: Spec, png: string, html: string | undefined): Promise<void> {
  const dir = mkdtempSync(path.join(tmpdir(), "pr-diagram-"));
  const env = throwawayEnv();
  try {
    mkdirSync(path.join(dir, ".projections"));
    writeFileSync(path.join(dir, ".projections/change.json"), JSON.stringify({ id: "change", title: spec.title, extractor: { command: ["true"] }, renderer: "architecture" }));
    await $`git init -q && git -c user.name=pr-diagram -c user.email=pr-diagram@localhost -c core.hooksPath=/dev/null -c commit.gpgsign=false commit -q --allow-empty -m start`.cwd(dir).env(env).quiet();
    for (const side of ["before", "after"] as const) {
      writeFileSync(path.join(dir, `${side}.raw.json`), JSON.stringify(extraction(spec, side)));
      await $`${cli} show --from ${side}.raw.json -p change --output ${side}.json`.cwd(dir).env(env).quiet();
    }
    const r = await $`${cli} compare --before-extraction before.json --after-extraction after.json -p change --png out.png --scale 2 --html out.html`.cwd(dir).env(env).quiet();
    const warnings = r.stderr.toString().split("\n").filter((l) => /warning:|cuts .* off|draws it smaller|of its size/.test(l));
    if (warnings.length > 0) throw new Error(`the picture is clipped or too small to read; draw fewer boxes\n${warnings.join("\n")}`);
    for (const [from, to] of [["out.png", png], ["out.html", html]] as const) {
      if (!to) continue;
      mkdirSync(path.dirname(to), { recursive: true });
      copyFileSync(path.join(dir, from), to);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function fail(code: number, ...lines: string[]): never {
  console.error(lines.join("\n"));
  process.exit(code);
}

const { values, positionals } = parseArgs({ allowPositionals: true, options: { base: { type: "string" }, head: { type: "string", default: "HEAD" }, html: { type: "string" }, check: { type: "boolean", default: false } } });
const [specFile, png] = positionals;
if (!specFile || (!png && !values.check)) fail(2, "usage: bun pr-diagram.ts <change.json> <out.png> [--html <page.html>] [--base <rev>] [--head <rev>] [--check]");

const spec = (await Bun.file(specFile).json()) as Spec;
const { errors, sites } = await siteErrors(spec, values.base, values.head);
const problems = [...specErrors(spec), ...errors];
if (problems.length > 0) fail(1, ...problems);
console.log(sites.join("\n"));

if (png && !values.check) {
  const cli = await projectionsOrExit();
  try {
    await draw(cli, spec, path.resolve(png), values.html && path.resolve(values.html));
  } catch (e) {
    fail(1, e instanceof $.ShellError ? e.stderr.toString() : String(e));
  }
  const count = (c: Change) => spec.boxes.filter((b) => changeOf(b) === c).length;
  console.log(`${png}: ${(["added", "modified", "removed"] as const).flatMap((c) => (count(c) > 0 ? [`${count(c)} ${c}`] : [])).join(", ")} of ${spec.boxes.length} boxes`);
}
