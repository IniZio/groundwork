import { describe, it, expect, beforeAll } from "bun:test";
import { check } from "../../src/hooks/branch-guard.js";
import { cases } from "../../rules/branch-name/cases.js";
import { git, makeRepo } from "./commit-sandbox.js";

let on: string;
let off: string;
let onSlash: string;

beforeAll(() => {
  on = makeRepo({ rules: { "branch-name": "error" } });
  off = makeRepo({ rules: { "branch-name": "off" } });
  onSlash = makeRepo(null);
  git(onSlash, ["checkout", "-q", "-b", "newman/wp-4979-reserve-by-account"]);
});

async function decide(command: string, cwd: string) {
  const r = await check({ tool_name: "Bash", tool_input: { command }, cwd });
  if (r.stdout.trim() === "") return { decision: "allow", reason: "" };
  const out = JSON.parse(r.stdout).hookSpecificOutput;
  return { decision: out.permissionDecision as string, reason: out.permissionDecisionReason as string };
}

const DENIED: Array<[string, string, string]> = [
  ["git checkout -b", "git checkout -b newman/wp-4979-reserve-by-account", "newman/wp-4979-reserve-by-account"],
  ["git checkout -B", "git checkout -B newman/wp-1-x origin/main", "newman/wp-1-x"],
  ["git checkout -b after a flag", "git checkout --track -b feature/login origin/main", "feature/login"],
  ["git checkout attached -b", "git checkout -bfeature/attached", "feature/attached"],
  ["git switch -c", "git switch -c newman/wp-2-y", "newman/wp-2-y"],
  ["git switch -C", "git switch -C newman/wp-3-z", "newman/wp-3-z"],
  ["git switch --create", "git switch --create newman/wp-4-a", "newman/wp-4-a"],
  ["git branch <name>", "git branch newman/wp-5-b", "newman/wp-5-b"],
  ["git branch <name> <start>", "git branch newman/wp-6-c origin/main", "newman/wp-6-c"],
  ["git branch -m <new>", "git branch -m newman/wp-7-d", "newman/wp-7-d"],
  ["git branch -m <old> <new>", "git branch -m old-name newman/wp-8-e", "newman/wp-8-e"],
  ["git branch -M <old> <new>", "git branch -M old-name newman/wp-9-f", "newman/wp-9-f"],
  ["git worktree add -b", "git worktree add -b newman/wp-10-g ../wt origin/main", "newman/wp-10-g"],
  ["git worktree add -B", "git worktree add ../wt -B newman/wp-11-h", "newman/wp-11-h"],
  ["git -C", "git -C /tmp/x checkout -b newman/wp-12-i", "newman/wp-12-i"],
  ["gh pr create --head", "gh pr create --head newman/wp-13-j --fill", "newman/wp-13-j"],
  ["gh pr create -H", "gh pr create -H newman/wp-14-k --fill", "newman/wp-14-k"],
  ["gh pr create --head=", "gh pr create --head=newman/wp-15-l --fill", "newman/wp-15-l"],
  ["gh pr create --head owner:", "gh pr create --head fork:newman/wp-16-m --fill", "newman/wp-16-m"],
  ["through timeout", "timeout 60 git checkout -b newman/wp-17-n", "newman/wp-17-n"],
  ["through bash -c", "bash -c 'git switch -c newman/wp-18-o'", "newman/wp-18-o"],
  ["through timeout and bash -c", "timeout 60 bash -c 'cd /tmp && gh pr create --head newman/wp-19-p'", "newman/wp-19-p"],
  ["after &&", "cd /tmp && git checkout -b newman/wp-20-q && echo done", "newman/wp-20-q"],
];

const ALLOWED: Array<[string, string]> = [
  ["a dash name", "git checkout -b wp-4979-reserve-by-account"],
  ["hotfix/", "git checkout -b hotfix/wp-4979"],
  ["a slash start point", "git checkout -b wp-4979-fix oursky/main"],
  ["switch -c with a slash start point", "git switch -c wp-4979-fix origin/main"],
  ["branch with a slash start point", "git branch wp-4979-fix oursky/main"],
  ["branch -d", "git branch -d newman/old-work"],
  ["branch -D", "git branch -D newman/old-work"],
  ["branch --delete", "git branch --delete newman/old-work"],
  ["branch --list", "git branch --list 'newman/*'"],
  ["branch -r", "git branch -r"],
  ["branch --show-current", "git branch --show-current"],
  ["branch -m to a dash name", "git branch -m newman/old wp-1-new"],
  ["branch --set-upstream-to", "git branch --set-upstream-to=origin/newman/x"],
  ["checkout of an existing slash branch", "git checkout newman/existing"],
  ["switch to an existing slash branch", "git switch newman/existing"],
  ["worktree add of a dash branch", "git worktree add -b wp-1-x ../wt origin/main"],
  ["worktree list", "git worktree list"],
  ["gh pr create --head dash", "gh pr create --head wp-4979-fix --fill"],
  ["gh pr create --head owner: dash", "gh pr create --head fork:wp-4979-fix --fill"],
  ["gh pr create --head hotfix/", "gh pr create --head hotfix/wp-4979 --fill"],
  ["gh pr view", "gh pr view 1"],
  ["echo naming the command", "echo git checkout -b newman/wp-1-x"],
  ["an unparsable expansion", 'git checkout -b "$NAME"'],
  ["an unrelated command", "ls -la"],
];

describe("branch-guard denies a new branch name with a slash", () => {
  for (const [name, command, branch] of DENIED) {
    it(`${name}`, async () => {
      const r = await decide(command, on);
      expect(r.decision).toBe("deny");
      expect(r.reason).toContain(`"${branch}"`);
      expect(r.reason).toContain("dashes only");
      expect(r.reason).toContain("Linear");
    });
  }

  it("names the dash-only fix and the rename command", async () => {
    const r = await decide("git checkout -b newman/wp-4979-reserve-by-account", on);
    expect(r.reason).toContain('Use "wp-4979-reserve-by-account" instead');
    expect(r.reason).toContain("git branch -m wp-4979-reserve-by-account");
  });

  it("gh pr create with no --head reads the current branch of the command directory", async () => {
    const r = await decide("gh pr create --fill", onSlash);
    expect(r.decision).toBe("deny");
    expect(r.reason).toContain('"newman/wp-4979-reserve-by-account"');
  });

  it("gh pr create with no --head follows a cd into the slash branch repo", async () => {
    const r = await decide(`cd ${onSlash} && gh pr create --fill`, off);
    expect(r.decision).toBe("deny");
    expect(r.reason).toContain('"newman/wp-4979-reserve-by-account"');
  });

  it("gh pr create with no --head on a dash branch is allowed", async () => {
    expect((await decide("gh pr create --fill", on)).decision).toBe("allow");
  });

  it("a command that cannot be parsed is allowed", async () => {
    expect((await decide("git checkout -b 'newman/x", on)).decision).toBe("allow");
  });
});

describe("branch-guard allows everything else", () => {
  for (const [name, command] of ALLOWED) {
    it(`${name}`, async () => {
      const r = await decide(command, on);
      expect(r).toEqual({ decision: "allow", reason: "" });
    });
  }
});

describe("branch-guard opt-out and default", () => {
  it("a repo that sets branch-name to off allows the slash name", async () => {
    for (const command of ["git checkout -b newman/wp-1-x", "gh pr create --head newman/wp-1-x", "timeout 5 git switch -c newman/wp-1-x"]) {
      expect((await decide(command, off)).decision).toBe("allow");
    }
  });

  it("a repo with no .house-rules.json is on by default", async () => {
    const bare = makeRepo(null);
    const r = await decide("git checkout -b newman/wp-1-x", bare);
    expect(r.decision).toBe("deny");
    expect(r.reason).toContain('"newman/wp-1-x"');
  });

  it("a repo whose config sets only other rules is on by default", async () => {
    const other = makeRepo({ rules: { "pr-body": "off" } });
    expect((await decide("git checkout -b newman/wp-1-x", other)).decision).toBe("deny");
  });

  it("a non-Bash tool is ignored", async () => {
    const r = await check({ tool_name: "Edit", tool_input: { command: "git checkout -b newman/x" }, cwd: on });
    expect(r.stdout).toBe("");
  });
});

describe("cases.ts replayed through the real hook", () => {
  for (const c of cases.valid) {
    it(`valid: ${c.why}`, async () => {
      expect((await decide(c.code ?? "", on)).decision).toBe("allow");
    });
  }
  for (const c of cases.invalid) {
    it(`invalid: ${c.why}`, async () => {
      const r = await decide(c.code ?? "", on);
      expect(r.decision).toBe("deny");
      expect(r.reason).toBe(c.findings[0]?.message as string);
    });
  }
});
