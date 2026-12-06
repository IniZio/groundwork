/**
 * PreToolUse Bash hook: denies a command that creates, renames or opens a PR from a branch whose name has a "/"
 * (other than hotfix/<issue>), unless the repo's .house-rules.json turns the branch-name rule off.
 */

import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import type { Node } from "./lib/tree-sitter.js";
import { getParser } from "./lib/tree-sitter-loader.js";
import { readHookInput, type HookInput } from "./lib/hook-input.js";
import { expandHome, literal, programCalls, type Parse, type ProgramCall } from "./lib/shell-calls.js";
import { branchNameEnabled } from "./lib/branch-name-enabled.js";
import { denyReason, hasSlashViolation } from "../../rules/branch-name/branch.js";
import type { HookResult } from "./commit-guard.js";

const allow = (): HookResult => ({ stdout: "", stderr: "", exit: 0 });

const deny = (reason: string): HookResult => ({
  stdout: JSON.stringify({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: reason } }) + "\n",
  stderr: "",
  exit: 0,
});

/** git options that take their value as the next word. */
const GIT_VALUE_GLOBALS = new Set(["-C", "-c", "--git-dir", "--work-tree", "--namespace", "--super-prefix", "--config-env", "--exec-path"]);

/** git branch flags that list, delete or edit a branch instead of creating one. */
const BRANCH_NON_CREATE = new Set([
  "-d", "-D", "--delete", "-l", "--list", "--show-current", "-a", "--all", "-r", "--remotes", "-v", "-vv", "--verbose",
  "--contains", "--no-contains", "--merged", "--no-merged", "--points-at", "-u", "--set-upstream-to", "--unset-upstream", "--edit-description",
]);
const BRANCH_MOVE = new Set(["-m", "-M", "--move", "-c", "-C", "--copy"]);
/** git branch flags that take their value as the next word. */
const BRANCH_VALUE_FLAGS = new Set(["--contains", "--no-contains", "--merged", "--no-merged", "--points-at", "-u", "--set-upstream-to", "--sort", "--format", "--abbrev", "--color", "--column"]);

/** A word the hook reads literally; null when it holds an expansion the shell fills in later. */
type Word = string | null;

/** The value of a flag that names a new branch: `-b name`, `-bname`, `--create name` or `--create=name`. Returns [found, value]. */
function flagValue(words: Word[], i: number, shorts: string[], longs: string[]): [boolean, Word, number] {
  const w = words[i];
  if (w === null || w === undefined) return [false, null, i];
  for (const s of shorts) {
    if (w === s) return [true, words[i + 1] ?? null, i + 1];
    if (w.length > 2 && w.startsWith(s) && !w.startsWith("--")) return [true, w.slice(2), i];
  }
  for (const l of longs) {
    if (w === l) return [true, words[i + 1] ?? null, i + 1];
    if (w.startsWith(l + "=")) return [true, w.slice(l.length + 1), i];
  }
  return [false, null, i];
}

/** New branch names that `git <sub> <args>` makes. A name the hook cannot read is left out. */
function gitNewBranches(sub: string, args: Word[]): string[] {
  const names: string[] = [];
  const add = (v: Word) => {
    if (v !== null && v !== "") names.push(v);
  };
  if (sub === "checkout" || sub === "switch" || sub === "worktree") {
    const shorts = sub === "checkout" ? ["-b", "-B"] : sub === "switch" ? ["-c", "-C"] : ["-b", "-B"];
    const longs = sub === "switch" ? ["--create", "--force-create", "--orphan"] : sub === "checkout" ? ["--orphan"] : [];
    const rest = sub === "worktree" ? (args[0] === "add" ? args.slice(1) : []) : args;
    for (let i = 0; i < rest.length; i++) {
      const [found, value, at] = flagValue(rest, i, shorts, longs);
      if (found) {
        add(value);
        i = at;
      }
    }
    return names;
  }
  if (sub === "branch") {
    const positionals: Word[] = [];
    let move = false;
    for (let i = 0; i < args.length; i++) {
      const w = args[i] as Word;
      if (w === null) {
        positionals.push(null);
        continue;
      }
      if (w === "--") continue;
      if (w.startsWith("-")) {
        const long = w.startsWith("--");
        const flag = w.includes("=") ? w.slice(0, w.indexOf("=")) : w;
        const letters = long ? [] : [...w.slice(1)].map((c) => "-" + c);
        if (BRANCH_NON_CREATE.has(flag) || letters.some((l) => BRANCH_NON_CREATE.has(l))) return [];
        if (BRANCH_MOVE.has(flag) || letters.some((l) => BRANCH_MOVE.has(l))) move = true;
        if (BRANCH_VALUE_FLAGS.has(flag) && !w.includes("=")) i++;
        continue;
      }
      positionals.push(w);
    }
    if (move) add(positionals.length >= 2 ? positionals[1] ?? null : positionals[0] ?? null);
    else add(positionals[0] ?? null);
    return names;
  }
  return names;
}

/** The program's words after the program name, as literals (null for an expansion). */
function words(call: ProgramCall): Word[] {
  return call.nodes.slice(1).map((n: Node) => literal(n));
}

/** The branch a `gh pr create` opens from: --head/-H, with an owner: prefix dropped. Null when no head is given. */
function ghHead(args: Word[]) {
  for (let i = 0; i < args.length; i++) {
    const [found, value] = flagValue(args, i, ["-H"], ["--head"]);
    if (found) return { given: true, name: value === null ? null : value.replace(/^[^:/]+:/, "") };
  }
  return { given: false, name: null as Word };
}

function currentBranch(cwd: string): string | null {
  let at = cwd;
  while (!existsSync(at) && path.dirname(at) !== at) at = path.dirname(at);
  const r = spawnSync("git", ["branch", "--show-current"], { cwd: at, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  const name = r.status === 0 ? r.stdout.trim() : "";
  return name === "" ? null : name;
}

/** The first new branch name in `command` that breaks the rule, or null. */
function findViolation(root: Node, command: string, cwd: string, parse: Parse): string | null {
  for (const call of programCalls("git", root, command, cwd, parse)) {
    const args = words(call);
    let at = 0;
    let dir = call.cwd;
    while (at < args.length && args[at] !== null && (args[at] as string).startsWith("-")) {
      const w = args[at] as string;
      const value = args[at + 1];
      if (w === "-C" && value) dir = path.resolve(dir, expandHome(value));
      at += GIT_VALUE_GLOBALS.has(w) ? 2 : 1;
    }
    const sub = args[at];
    if (sub === null || sub === undefined || !branchNameEnabled(dir)) continue;
    const bad = gitNewBranches(sub, args.slice(at + 1)).find(hasSlashViolation);
    if (bad !== undefined) return bad;
  }
  for (const call of programCalls("gh", root, command, cwd, parse)) {
    const args = words(call);
    if (args[0] !== "pr" || args[1] !== "create" || !branchNameEnabled(call.cwd)) continue;
    const head = ghHead(args.slice(2));
    const name = head.given ? head.name : currentBranch(call.cwd);
    if (name !== null && hasSlashViolation(name)) return name;
  }
  return null;
}

export async function check(inp: HookInput): Promise<HookResult> {
  try {
    const command = inp.tool_input?.command;
    if (inp.tool_name !== "Bash" || command === undefined || !/\b(?:git|gh)\b/.test(command)) return allow();
    const parser = await getParser("bash");
    if (!parser.ok) return allow();
    const tree = parser.parser.parse(command);
    if (!tree) return allow();
    const bad = findViolation(tree.rootNode, command, inp.cwd ?? process.cwd(), (source: string) => parser.parser.parse(source));
    return bad === null ? allow() : deny(denyReason(bad));
  } catch {
    return allow();
  }
}

if (import.meta.main) {
  const r = await check(readHookInput(await Bun.stdin.text()));
  process.stdout.write(r.stdout);
  process.exit(r.exit);
}
