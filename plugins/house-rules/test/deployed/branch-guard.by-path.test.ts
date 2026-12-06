import { describe, it, expect, beforeAll } from "bun:test";
import path from "node:path";
import { git, makeRepo, pluginHookCommand } from "../hooks/commit-sandbox.js";

const REPO = path.resolve(import.meta.dir, "../..");

async function spawnHook(command: string, cwd: string) {
  const { CLAUDE_PROJECT_DIR: _dir, CLAUDE_PLUGIN_ROOT: _root, ...env } = process.env;
  const proc = Bun.spawn(["bun", path.join(REPO, "src/hooks/branch-guard.ts")], { stdin: "pipe", stdout: "pipe", stderr: "pipe", cwd, env });
  proc.stdin.write(JSON.stringify({ session_id: "test", hook_event_name: "PreToolUse", cwd, tool_name: "Bash", tool_input: { command } }));
  proc.stdin.end();
  const stdout = await new Response(proc.stdout).text();
  const exit = await proc.exited;
  const output = stdout.trim() === "" ? null : (JSON.parse(stdout) as { hookSpecificOutput: { permissionDecision?: string; permissionDecisionReason?: string } }).hookSpecificOutput;
  return { stdout, exit, output };
}

const WRAPPERS: Array<[string, string]> = [
  ["bare", "%"],
  ["GH_TOKEN prefix", "GH_TOKEN=x %"],
  ["piped to tail", "% 2>&1 | tail -2"],
  ["command", "command %"],
  ["exec", "exec %"],
  ["env", "env A=1 %"],
  ["sudo", "sudo -n %"],
  ["timeout with duration", "timeout 60 %"],
  ["timeout with flags", "timeout -k 5 --preserve-status 60s %"],
  ["nice", "nice -n 5 %"],
  ["xargs", "printf 1 | xargs %"],
  ["a wrapper no list names", "some-new-wrapper --opt %"],
  ["stacked wrappers", "timeout 60 nice -n 5 %"],
  ["bash -c", "bash -c '%'"],
  ["bash -lc", "bash -lc '%'"],
  ["bash -c double quoted", 'bash -c "%"'],
  ["timeout then bash -c", "timeout 60 bash -c 'cd . && %'"],
  ["flock -c", "flock /tmp/hr.lock -c '%'"],
  ["eval quoted", "eval '%'"],
];
const wrap = (wrapper: string, command: string) => wrapper.replace("%", command);

describe("branch-guard, by path", () => {
  let on: string;
  let off: string;
  let onSlash: string;

  beforeAll(() => {
    on = makeRepo({ rules: { "branch-name": "error" } });
    off = makeRepo({ rules: { "branch-name": "off" } });
    onSlash = makeRepo(null);
    git(onSlash, ["checkout", "-q", "-b", "newman/wp-4979-reserve-by-account"]);
  });

  for (const [name, wrapper] of WRAPPERS) {
    it(`${name}: git checkout -b and gh pr create follow the branch name`, async () => {
      const bad = await spawnHook(wrap(wrapper, "git checkout -b newman/wp-4979-reserve-by-account"), on);
      expect(bad.exit).toBe(0);
      expect(bad.output?.permissionDecision).toBe("deny");
      expect(bad.output?.permissionDecisionReason).toContain('"newman/wp-4979-reserve-by-account"');
      const head = await spawnHook(wrap(wrapper, "gh pr create --head fork:newman/wp-1-x --fill"), on);
      expect(head.output?.permissionDecision).toBe("deny");
      expect(head.output?.permissionDecisionReason).toContain('"newman/wp-1-x"');
      const good = await spawnHook(wrap(wrapper, "git checkout -b wp-4979-reserve-by-account origin/main"), on);
      expect(good.exit).toBe(0);
      expect(good.stdout).toBe("");
    });
  }

  it("gh pr create with no --head denies the current slash branch", async () => {
    const r = await spawnHook("timeout 60 gh pr create --fill", onSlash);
    expect(r.output?.permissionDecision).toBe("deny");
    expect(r.output?.permissionDecisionReason).toContain('"newman/wp-4979-reserve-by-account"');
  });

  it("a repo that sets branch-name to off allows the slash name through a wrapper", async () => {
    const r = await spawnHook("timeout 60 git checkout -b newman/wp-1-x", off);
    expect(r.exit).toBe(0);
    expect(r.stdout).toBe("");
  });

  it("an empty payload is allowed", async () => {
    const proc = Bun.spawn(["bun", path.join(REPO, "src/hooks/branch-guard.ts")], { stdin: "pipe", stdout: "pipe", stderr: "pipe" });
    proc.stdin.write("");
    proc.stdin.end();
    expect(await proc.exited).toBe(0);
  });

  it("plugin.json registers the hook for Bash next to pr-body-guard", () => {
    const branch = pluginHookCommand("PreToolUse", "branch-guard.ts");
    expect(branch.at(-1)).toEndWith("src/hooks/branch-guard.ts");
  });
});
