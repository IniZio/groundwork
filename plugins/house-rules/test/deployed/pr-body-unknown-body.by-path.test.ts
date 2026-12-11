import { describe, it, expect, beforeAll } from "bun:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { makeRepo } from "../hooks/commit-sandbox.js";

const REPO = path.resolve(import.meta.dir, "../..");
const VERIFIED = "\n\n## Verification\n\n- [run](https://github.com/o/r/actions/runs/1).";
const GOOD = "## Why\n\nOne fact.\n\n## What changed\n\n<!-- no picture: one part changed -->\n\n- Edits [a](https://github.com/o/r/blob/6406f6368908bd787d57cfaeaf95635c97149ae0/a.ts)." + VERIFIED;
const BAD = "## Why\n\nOne fact; another fact.\n\n## What changed\n\n<!-- no picture: one part changed -->\n\n- Edits [a](https://github.com/o/r/blob/6406f6368908bd787d57cfaeaf95635c97149ae0/a.ts)." + VERIFIED;
const BAD_REASON = "a semicolon joins clauses";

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

const PROSE_DENY = "breaks the pr-body prose rules";

const LAUNCHERS: Array<[string, (command: string) => string]> = [
  ["direct", (c) => c],
  ["timeout", (c) => c.replace(/\bgh (?=pr|api)/g, "timeout 60 gh ")],
  ["bash -c", (c) => `bash -c '${c.replaceAll("'", "'\\''")}'`],
];
const PREFIXES: Array<[string, string]> = [["direct", ""], ["timeout", "timeout 60 "]];
const HEREDOCS: Array<[string, (body: string) => string]> = [
  ["--body-file - quoted heredoc", (b) => `gh pr create --title t --body-file - <<'EOF'\n${b}\nEOF`],
  ["-F - quoted heredoc", (b) => `gh pr edit 1 -F - <<'EOF'\n${b}\nEOF`],
  ["--body-file - unquoted heredoc", (b) => `gh pr create --body-file - <<EOF\n${b}\nEOF`],
  ["--body-file - double-quoted delimiter", (b) => `gh pr create --body-file - <<"EOF"\n${b}\nEOF`],
  ["--body-file - tab-stripped heredoc", (b) => `gh pr create --body-file - <<-EOF\n\t${b.replaceAll("\n", "\n\t")}\n\tEOF`],
  ["inline $(cat <<EOF)", (b) => `gh pr create --title t --body "$(cat <<'EOF'\n${b}\nEOF\n)"`],
  ["gh api -F body=@-", (b) => `gh api -X PATCH repos/o/r/pulls/1 -F body=@- <<'EOF'\n${b}\nEOF`],
];
const PATCH = "gh api -X PATCH repos/o/r/pulls/1";
const UNREADABLE: Array<[string, string]> = [
  ['--body "$F"', 'gh pr create --title t --body "$F"'],
  ["--body $B", "gh pr create --title t --body $B"],
  ['--body "$(cat f)"', 'gh pr create --title t --body "$(cat f)"'],
  ['--body="$F"', 'gh pr create --title t --body="$F"'],
  ['-b "`cat f`"', 'gh pr edit 1 -b "`cat f`"'],
  ['--body "text; $F"', 'gh pr create --body "One fact; $F"'],
  ['gh api -f body="$F"', 'gh api -X PATCH repos/o/r/pulls/1 -f body="$F"'],
  ["an unquoted heredoc with an expansion", 'gh pr create --body-file - <<EOF\n$(cat f)\nEOF'],
  ['an inline unquoted heredoc with an expansion', 'gh pr create --body "$(cat <<EOF\n$F\nEOF\n)"'],
  ["an inline heredoc another program rewrites", `gh pr create --body "$(python3 - <<'EOF'\nprint("One fact; another.")\nEOF\n)"`],
  ["an inline heredoc piped on", `gh pr create --body "$(cat <<'EOF' | sed s/a/b/\nOne fact; another.\nEOF\n)"`],
  ['--body-file "$F"', 'gh pr edit 1 --body-file "$F"'],
  ['--body-file="$F"', 'gh pr edit 1 --body-file="$F"'],
  ["--body-file <(cat f)", "gh pr edit 1 --body-file <(cat f)"],
  ["--body-file /dev/stdin", "cat f | gh pr edit 1 --body-file /dev/stdin"],
  ["a missing file", "gh pr edit 1 --body-file new.md"],
  ["a new file from a heredoc", `cat > new.md <<'EOF'\n${BAD}\nEOF\ngh pr edit 1 --body-file new.md`],
  ["a new file from python", `python3 - <<'PY'\nopen("new.md", "w").write("One fact; another.")\nPY\ngh pr edit 1 --body-file new.md`],
  ["an existing good file overwritten by a heredoc", `cat > stale.md <<'EOF'\n${BAD}\nEOF\ngh pr edit 1 --body-file stale.md`],
  ["an overwrite chained on the heredoc line", `cat <<'EOF' > ./stale.md && gh pr edit 1 --body-file stale.md\n${BAD}\nEOF`],
  ["an append", "echo 'One fact; another.' >> stale.md; gh pr edit 1 --body-file stale.md"],
  ["tee", "cat f | tee -a stale.md && gh pr edit 1 --body-file stale.md"],
  ["an overwrite after cd", "cd sub && cat ../f > ../stale.md && cd .. && gh pr edit 1 --body-file stale.md"],
  ["an overwrite for gh api", `cat f > stale.md; ${PATCH} -F body=@stale.md`],
  ["a pipe to --body-file -", "cat f | gh pr edit 1 --body-file -"],
  ["a heredoc piped to --body-file -", `cat <<'EOF' | gh pr edit 1 --body-file -\n${BAD}\nEOF`],
  ["--body-file - < f", "gh pr edit 1 --body-file - < f"],
  ["gh api -F body=@$F", `${PATCH} -F body=@$F`],
  ["a pipe to --input -", `jq -n '{body: "One fact; another."}' | ${PATCH} --input -`],
  ['--input "$F"', `${PATCH} --input "$F"`],
  ["a missing --input file", `${PATCH} --input new.json`],
  ["an --input file that is not JSON", `${PATCH} --input f`],
  ["an overwritten --input file", `echo '{}' > title.json; ${PATCH} --input title.json`],
];
const ALLOWED: Array<[string, string]> = [
  ["gh pr edit --title", 'gh pr edit 1 --title "$T"'],
  ["gh pr edit --add-label", "gh pr edit 1 --add-label bug"],
  ["gh pr edit --attach", "gh pr edit 1 --attach shot.png"],
  ["gh pr create --fill", "gh pr create --fill"],
  ["gh api with a title field", `${PATCH} -f title="$T"`],
  ["a title-only --input file", `${PATCH} --input title.json`],
  ["a title-only --input heredoc", `${PATCH} --input - <<'EOF'\n{"title":"t"}\nEOF`],
  ["a good file another command reads first", "house-rules prose good.md --pr && gh pr edit 1 --body-file good.md"],
  ["a good file used as input first", "wc -w < good.md > count.txt; gh pr edit 1 --body-file good.md"],
  ["a good file with gh's output redirected to a log", "gh pr edit 1 --body-file good.md > out.log 2>&1"],
  ["a good file written after the call", "gh pr edit 1 --body-file good.md; echo x > good.md"],
  ["a good heredoc after cd", `cd sub && gh pr edit 1 --body-file - <<'EOF'\n${GOOD}\nEOF`],
  ['a good file in -F body="@file"', `${PATCH} -F body="@good.md"`],
];

describe("pr-body guard reads what it can know, by path", () => {
  let repo: string;
  let off: string;

  beforeAll(() => {
    repo = makeRepo({ rules: { "pr-body": "error" } });
    off = makeRepo({ rules: { "pr-body": "off" } });
    writeFileSync(path.join(repo, "f"), `${BAD}\n`);
    for (const f of ["stale.md", "good.md"]) writeFileSync(path.join(repo, f), GOOD);
    writeFileSync(path.join(repo, "title.json"), JSON.stringify({ title: "t" }));
  });

  for (const [prefix, launcher] of PREFIXES) {
    for (const [name, build] of HEREDOCS) {
      it(`${prefix}: ${name} allows a good body and denies a bad one`, async () => {
        const good = await spawnGuard(launcher + build(GOOD), repo);
        expect(good.exit).toBe(0);
        expect(good.stdout).toBe("");
        const bad = await spawnGuard(launcher + build(BAD), repo);
        expect(bad.exit).toBe(0);
        expect(bad.output?.permissionDecision).toBe("deny");
        expect(bad.output?.permissionDecisionReason).toContain(BAD_REASON);
      });
    }
  }

  for (const [prefix, launch] of LAUNCHERS) {
    for (const [name, command] of UNREADABLE) {
      it(`${prefix}: ${name} is denied as unreadable, with no prose finding`, async () => {
        const r = await spawnGuard(launch(command), repo);
        expect(r.exit).toBe(0);
        expect(r.output?.permissionDecision).toBe("deny");
        expect(r.output?.permissionDecisionReason).toContain("--body-file <file>");
        expect(r.output?.permissionDecisionReason).not.toContain(PROSE_DENY);
        expect(r.output?.permissionDecisionReason).not.toContain(BAD_REASON);
      });
    }

    for (const [name, command] of ALLOWED) {
      it(`${prefix}: ${name} is allowed`, async () => {
        const r = await spawnGuard(launch(command), repo);
        expect(r.exit).toBe(0);
        expect(r.stdout).toBe("");
      });
    }

    it(`${prefix}: the retry from an earlier call reaches the prose check`, async () => {
      for (const command of ["gh pr edit 1 --body-file f", `${PATCH} -F body=@f`, "house-rules prose f --pr && gh pr edit 1 --body-file f"]) {
        expect((await spawnGuard(launch(command), repo)).output?.permissionDecisionReason).toContain(BAD_REASON);
      }
    });
  }

  it("an unreadable body is allowed with pr-body off and outside any git repo", async () => {
    const outside = mkdtempSync(path.join(tmpdir(), "hr-no-repo-"));
    for (const cwd of [off, outside]) {
      for (const command of ['gh pr create --body "$F"', "gh pr edit 1 --body-file new.md", "cat f | gh pr edit 1 --body-file -", `${PATCH} --input -`]) {
        expect((await spawnGuard(command, cwd)).stdout).toBe("");
      }
    }
  });

  it("a bad heredoc after cd reaches the prose check", async () => {
    const r = await spawnGuard(`cd sub && gh pr edit 1 --body-file - <<'EOF'\n${BAD}\nEOF`, repo);
    expect(r.output?.permissionDecisionReason).toContain(BAD_REASON);
  });

  it("a quoted heredoc keeps $ as text, so its bad prose is still denied", async () => {
    const r = await spawnGuard(`gh pr create --body-file - <<'EOF'\n${BAD}\n\nThe cost is $F.\nEOF`, repo);
    expect(r.output?.permissionDecisionReason).toContain(BAD_REASON);
  });

  it("an escaped dollar in a quoted body is text, so its bad prose is still denied", async () => {
    const r = await spawnGuard('gh pr create --body "One fact costs \\$5; another fact."', repo);
    expect(r.output?.permissionDecisionReason).toContain(BAD_REASON);
  });

  it("a literal inline body stays checked, quoted or not", async () => {
    expect((await spawnGuard(`gh pr create --body "${BAD}"`, repo)).output?.permissionDecisionReason).toContain(BAD_REASON);
    expect((await spawnGuard(`gh pr create --body '${BAD}'`, repo)).output?.permissionDecisionReason).toContain(BAD_REASON);
    expect((await spawnGuard(`gh pr create --body "${GOOD}"`, repo)).stdout).toBe("");
  });

  it("a heredoc inside bash -c is read too", async () => {
    expect((await spawnGuard(`bash -c 'gh pr create -F - <<EOF\n${GOOD}\nEOF'`, repo)).stdout).toBe("");
    expect((await spawnGuard(`bash -c 'gh pr create -F - <<EOF\n${BAD}\nEOF'`, repo)).output?.permissionDecisionReason).toContain(BAD_REASON);
  });

  it("an --input heredoc with a good payload is allowed", async () => {
    expect((await spawnGuard(`gh api -X PATCH repos/o/r/pulls/1 --input - <<'EOF'\n${JSON.stringify({ body: GOOD })}\nEOF`, repo)).stdout).toBe("");
  });
});
