import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const SCRIPT = path.resolve(import.meta.dir, "../../skills/newman-mode/scripts/pr-diagram.ts");
const PINNED = path.resolve(import.meta.dir, "../../skills/newman-mode/scripts/projections.ts");
interface LooseBox { id: string; in: string; kind: string; label: string; change?: string; lines?: Record<string, string[]> }
interface LooseSpec { title: string; boxes: LooseBox[]; arrows: { from: string; to: string; kind: string; change?: string; at?: string }[] }
let repo: string;

const git = (...args: string[]) =>
  Bun.spawnSync(["git", "-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "core.hooksPath=/dev/null", "-c", "commit.gpgsign=false", ...args], { cwd: repo });

function run(spec: LooseSpec, args: string[] = [], env: Record<string, string> = {}) {
  const file = path.join(repo, "change.json");
  writeFileSync(file, JSON.stringify(spec));
  const r = Bun.spawnSync([process.execPath, SCRIPT, file, ...args], { cwd: repo, env: { ...process.env, ...env } });
  return { exit: r.exitCode, out: r.stdout.toString(), err: r.stderr.toString() };
}

const POST = { id: "post", in: "answer", kind: "function", label: "Service.post", change: "modified", lines: { does: ["put()", "pictures() then put()"] } };
const PICTURES = { id: "pictures", in: "answer", kind: "function", label: "Service.pictures(task) map", change: "added" };
const CLEAN = { id: "clean", in: "domain", kind: "function", label: "Clean" };
const boxes = [POST, PICTURES, CLEAN];
const good = { title: "Pictures", boxes, arrows: [{ from: "post", to: "pictures", kind: "calls", change: "added", at: "post.go:2" }] };

beforeAll(() => {
  repo = mkdtempSync(path.join(tmpdir(), "pr-diagram-"));
  git("init", "-q");
  writeFileSync(path.join(repo, "post.go"), "func post() {\n  old(x)\n}\n");
  git("add", "post.go");
  git("commit", "-qm", "base");
  writeFileSync(path.join(repo, "post.go"), "func post() {\n  s.pictures(x)\n\n}\n");
  git("commit", "-qam", "head");
});
afterAll(() => rmSync(repo, { recursive: true, force: true }));

describe("pr-diagram checks each arrow against the code", () => {
  test("an arrow whose line does not call the target is refused", () => {
    const r = run({ ...good, arrows: [{ from: "post", to: "clean", kind: "calls", at: "post.go:2" }] }, ["--check"]);
    expect(r.exit).toBe(1);
    expect(r.err).toContain('post -> clean: post.go:2 does not mention "Clean"');
  });

  test("an arrow with no call site is refused", () => {
    const r = run({ ...good, arrows: [{ from: "post", to: "pictures", kind: "calls" }] }, ["--check"]);
    expect(r.exit).toBe(1);
    expect(r.err).toContain("post -> pictures: needs at");
  });

  test("a missing file, a line past the end and a blank line are refused", () => {
    for (const at of ["nope.go:1", "post.go:99", "post.go:3"]) {
      const r = run({ ...good, arrows: [{ from: "post", to: "pictures", kind: "calls", at }] }, ["--check"]);
      expect(r.exit).toBe(1);
      expect(r.err).toContain(`${at} has no code`);
    }
  });

  test("a real call site passes and prints the line for review", () => {
    const r = run(good, ["--check"]);
    expect(r.err).toBe("");
    expect(r.exit).toBe(0);
    expect(r.out).toContain("post -> pictures  post.go:2  s.pictures(x)");
  });

  test("an arrow that is not a call prints its line and needs no name match", () => {
    const r = run({ ...good, arrows: [{ from: "post", to: "clean", kind: "writes", change: "added", at: "post.go:2" }] }, ["--check"]);
    expect(r.exit).toBe(0);
    expect(r.out).toContain("post -> clean  post.go:2  s.pictures(x)");
  });

  test("a removed arrow is read at the base", () => {
    const old = { id: "old", in: "answer", kind: "function", label: "old", change: "removed" };
    const spec = { ...good, boxes: [...boxes, old], arrows: [{ from: "post", to: "old", kind: "calls", change: "removed", at: "post.go:2" }] };
    expect(run(spec, ["--check", "--base", "HEAD~1"]).exit).toBe(0);
    const noBase = run(spec, ["--check"]);
    expect(noBase.exit).toBe(1);
    expect(noBase.err).toContain("--base");
  });
});

describe("pr-diagram refuses a spec that would draw a wrong picture", () => {
  const errors = (spec: LooseSpec) => run(spec, ["--check"]).err;

  test("unknown endpoint, repeated id and unknown change", () => {
    expect(errors({ ...good, arrows: [{ from: "post", to: "ghost", kind: "calls", at: "post.go:2" }] })).toContain('no box "ghost"');
    expect(errors({ ...good, boxes: [...boxes, POST] })).toContain('box "post" is listed twice');
    expect(errors({ ...good, boxes: [{ ...POST, change: "new" }, PICTURES] })).toContain('change "new"');
  });

  test("a modified box needs a line that differs, and only a modified box has lines", () => {
    expect(errors({ ...good, boxes: [{ ...POST, lines: undefined }, PICTURES] })).toContain('box "post" is modified but no line differs');
    expect(errors({ ...good, boxes: [{ ...POST, lines: { does: ["a", "a"] } }, PICTURES] })).toContain('box "post" is modified but no line differs');
    expect(errors({ ...good, boxes: [POST, { ...PICTURES, lines: { x: ["a", "b"] } }] })).toContain('box "pictures" has lines but is not modified');
  });

  test("an unchanged arrow cannot touch an added or removed box", () => {
    expect(errors({ ...good, arrows: [{ ...good.arrows[0], change: "same" }] })).toContain("post -> pictures: must be added");
  });

  test("a spec with no change is refused", () => {
    expect(errors({ title: "t", boxes: [CLEAN], arrows: [] })).toContain("nothing changed");
  });
});

describe("pr-diagram keeps its throwaway repository out of the caller's", () => {
  const cleanEnv = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("GIT_")));
  const inRepo = (dir: string, ...args: string[]) =>
    Bun.spawnSync(["git", "-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "core.hooksPath=/dev/null", "-c", "commit.gpgsign=false", ...args], { cwd: dir, env: cleanEnv() });
  const snapshot = (dir: string) => ({
    head: readFileSync(path.join(dir, ".git/HEAD")),
    config: readFileSync(path.join(dir, ".git/config")),
    branches: inRepo(dir, "branch", "--list", "-v").stdout.toString(),
  });

  test("GIT_DIR and GIT_WORK_TREE from the caller leave the repository they name untouched", () => {
    const other = mkdtempSync(path.join(tmpdir(), "pr-diagram-other-"));
    try {
      inRepo(other, "init", "-q");
      writeFileSync(path.join(other, "post.go"), "func post() {\n  s.pictures(x)\n}\n");
      inRepo(other, "add", "post.go");
      inRepo(other, "commit", "-qm", "theirs");
      const before = snapshot(other);
      const r = run(good, ["shots/kept-out.png"], { GIT_DIR: path.join(other, ".git"), GIT_WORK_TREE: other });
      const after = snapshot(other);
      expect(after.branches).toBe(before.branches);
      expect(after.head.equals(before.head)).toBe(true);
      expect(after.config.equals(before.config)).toBe(true);
      expect(r.err).toBe("");
      expect(r.exit).toBe(0);
    } finally {
      rmSync(other, { recursive: true, force: true });
    }
  }, 300_000);
});

describe("pr-diagram draws the picture", () => {
  const offline = (cache: string) => ({ XDG_CACHE_HOME: cache, HTTPS_PROXY: "http://127.0.0.1:1", https_proxy: "http://127.0.0.1:1", NO_PROXY: "", no_proxy: "" });

  test("a CLI that can't be fetched exits 3 and draws nothing", () => {
    const r = run(good, ["out.png"], offline(path.join(repo, "empty-cache")));
    expect(r.exit).toBe(3);
    expect(r.err).toContain("projections is unavailable");
    expect(existsSync(path.join(repo, "out.png"))).toBe(false);
  });

  test("a cached CLI with the wrong checksum is never run", () => {
    const cache = path.join(repo, "bad-cache");
    const dir = path.join(cache, "groundwork/projections-0.4.0");
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, "projections"), `#!/bin/sh\ntouch ${repo}/ran\n`, { mode: 0o755 });
    expect(run(good, ["out.png"], offline(cache)).exit).toBe(3);
    expect(existsSync(path.join(repo, "ran"))).toBe(false);
  });

  test("a clean machine fetches the pinned CLI, ignores the PATH and passes the exit code on", () => {
    const fake = path.join(repo, "fake-bin");
    mkdirSync(fake);
    writeFileSync(path.join(fake, "projections"), "#!/bin/sh\necho projections 9.9.9\n", { mode: 0o755 });
    const env = { ...process.env, XDG_CACHE_HOME: path.join(repo, "clean-cache"), PATH: `${fake}:${process.env.PATH}` };
    const cli = (...args: string[]) => Bun.spawnSync([process.execPath, PINNED, ...args], { cwd: repo, env });
    const first = cli("--version");
    expect(first.stdout.toString().trim()).toBe("projections 0.4.0");
    expect(first.stderr.toString()).toContain("downloading");
    const second = cli("--version");
    expect(second.stderr.toString()).toBe("");
    expect(cli("no-such-command").exitCode).not.toBe(0);
  }, 300_000);

  test("a picture too big to read is refused", () => {
    const many = Array.from({ length: 40 }, (_, i) => ({ id: `b${i}`, in: "steps", kind: "function", label: `step${i}(input) output`, change: "added" }));
    const arrows = many.slice(1).map((b, i) => ({ from: `b${i}`, to: b.id, kind: "next", change: "added", at: "post.go:2" }));
    const r = run({ title: "Big", boxes: many, arrows }, ["big.png"]);
    expect(r.err).toContain("clipped or too small");
    expect(r.exit).toBe(1);
    expect(existsSync(path.join(repo, "big.png"))).toBe(false);
  }, 300_000);

  test("writes a PNG and an interactive page, and replaces an old PNG", () => {
    mkdirSync(path.join(repo, "shots"), { recursive: true });
    const png = path.join(repo, "shots/out.png");
    writeFileSync(png, "old");
    const r = run(good, ["shots/out.png", "--html", "shots/out.html"]);
    expect(r.err).toBe("");
    expect(r.exit).toBe(0);
    expect(readFileSync(png).subarray(1, 4).toString()).toBe("PNG");
    expect(/<title>[^<]*/.exec(readFileSync(path.join(repo, "shots/out.html"), "utf8"))?.[0]).toContain("Pictures");
    expect(r.out).toContain("1 added, 1 modified of 3 boxes");
  }, 300_000);
});
