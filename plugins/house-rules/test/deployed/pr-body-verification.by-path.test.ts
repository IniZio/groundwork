import { describe, it, expect, beforeAll } from "bun:test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { makeRepo } from "../hooks/commit-sandbox.js";

const REPO = path.resolve(import.meta.dir, "../..");
const HEAD = "## Why\n\nOne fact.\n\n## What changed\n\n<!-- no picture: one part changed -->\n\n- Edits [a](https://github.com/o/r/blob/6406f6368908bd787d57cfaeaf95635c97149ae0/a.ts).\n\n## Verification\n\n";
const BARE = `${HEAD}- Ran it once and it worked.`;
const PROVEN = `${HEAD}- Ran it in [the job](https://github.com/o/r/actions/runs/123).`;
const FENCED = `${HEAD}- Output of the run.\n\n  \`\`\`\n  ok 3 tests\n  \`\`\``;
const DENY_REASON = "Verification bullet shows no evidence";

async function spawnGuard(command: string, cwd: string) {
  const { CLAUDE_PROJECT_DIR: _dir, CLAUDE_PLUGIN_ROOT: _root, ...env } = process.env;
  const proc = Bun.spawn(["bun", path.join(REPO, "src/hooks/pr-body-guard.ts")], { stdin: "pipe", stdout: "pipe", stderr: "pipe", cwd, env });
  proc.stdin.write(JSON.stringify({ session_id: "test", hook_event_name: "PreToolUse", cwd, tool_name: "Bash", tool_input: { command } }));
  proc.stdin.end();
  const stdout = await new Response(proc.stdout).text();
  const exit = await proc.exited;
  const output = stdout.trim() === "" ? null : (JSON.parse(stdout) as { hookSpecificOutput: { permissionDecision?: string; permissionDecisionReason?: string } }).hookSpecificOutput;
  return { stdout, exit, output };
}

const create = (body: string) => `gh pr create --title t --body-file - <<'EOF'\n${body}\nEOF`;

describe("pr-body guard enforces Verification evidence, by path", () => {
  let repo: string;

  beforeAll(() => {
    repo = makeRepo({ rules: { "pr-body": "error" } });
  });

  it("gh pr create with a bare-claim Verification is denied", async () => {
    const r = await spawnGuard(create(BARE), repo);
    expect(r.exit).toBe(0);
    expect(r.output?.permissionDecision).toBe("deny");
    expect(r.output?.permissionDecisionReason).toContain(DENY_REASON);
  });

  it("gh pr create with a run link or fenced output in Verification is allowed", async () => {
    for (const body of [PROVEN, FENCED]) {
      const r = await spawnGuard(create(body), repo);
      expect(r.exit).toBe(0);
      expect(r.stdout).toBe("");
    }
  });

  it("gh pr create for three changed pages proved with words only is denied, and the text offers no way out", async () => {
    const r = await spawnGuard(create(readFileSync(path.join(REPO, "test/fixtures/pr-body/ui-change-words-only.md"), "utf8")), repo);
    const reason = r.output?.permissionDecisionReason ?? "";
    expect(r.exit).toBe(0);
    expect(r.output?.permissionDecision).toBe("deny");
    expect(reason).toContain("this section links 3");
    expect(reason).toContain("web/admin/order/orderDetail.jsp");
    expect(reason).toContain("before and after screenshot");
    expect(reason).not.toContain("no picture:");
    expect(reason).not.toMatch(/not run/i);
  });

  it("gh pr create with no Verification heading is denied and names the heading", async () => {
    const r = await spawnGuard(create(HEAD.split("## Verification")[0] ?? ""), repo);
    expect(r.output?.permissionDecision).toBe("deny");
    expect(r.output?.permissionDecisionReason).toContain('PR body has no "## Verification" heading');
  });
});
