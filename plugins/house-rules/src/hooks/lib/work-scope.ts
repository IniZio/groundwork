import { existsSync, readFileSync, readdirSync, realpathSync, statSync, writeFileSync, unlinkSync } from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import os from "node:os";
import { randomUUID } from "node:crypto";
import { readTranscript, transcriptEntries, type TranscriptEntry } from "./transcript.js";
import { dirRoot } from "./repo-root.js";

const EMPTY_TREE = "4b825dc642cb6eb9a060e54bf8d69288fbee4904";

function parseTs(s: string | null): number {
  if (!s) return NaN;
  const n = s.replace(" ", "T");
  return Date.parse(/[+-]\d\d:\d\d$|Z$/.test(n) ? n : n + "Z");
}

function firstTimestamp(transcriptPath: string): string | null {
  try {
    for (const entry of transcriptEntries(transcriptPath)) if (entry.timestamp) return entry.timestamp;
  } catch { }
  return null;
}

export function sessionBase(transcriptPath: string, repo: string): string {
  const ts = firstTimestamp(transcriptPath);
  if (!ts) return EMPTY_TREE;
  const tsMs = parseTs(ts);
  if (isNaN(tsMs)) return EMPTY_TREE;

  const result = spawnSync("git", ["-C", repo, "log", "--format=%H %ct"], {
    encoding: "utf8",
  });
  if (result.status !== 0 || !result.stdout.trim()) return EMPTY_TREE;

  let best: string | null = null;
  let bestMs = -Infinity;

  for (const line of result.stdout.split("\n")) {
    const parts = line.trim().split(" ");
    if (parts.length < 2) continue;
    const sha = parts[0];
    const commitMs = parseInt(parts[1], 10) * 1000;
    if (isNaN(commitMs)) continue;
    if (commitMs < tsMs && commitMs > bestMs) {
      best = sha;
      bestMs = commitMs;
    }
  }

  return best ?? EMPTY_TREE;
}

function git(repo: string, args: string[]): string | null {
  const r = spawnSync("git", ["-C", repo, ...args], { encoding: "utf8" });
  if (r.status !== 0) return null;
  return r.stdout.trim() || null;
}

export function createdFrom(repoRoot: string, branch: string): string | null {
  const log = git(repoRoot, ["reflog", "show", "--format=%gs", `refs/heads/${branch}`, "--"]);
  const ref = log?.split("\n").at(-1)?.match(/^branch: Created from (.+)$/)?.[1];
  if (!ref || ref === "HEAD" || ref === branch || ref === `origin/${branch}`) return null;
  return git(repoRoot, ["rev-parse", "--verify", "-q", `${ref}^{commit}`]) ? ref : null;
}

const TRUNKS = ["main", "master", "develop", "trunk"];

export interface ForkPoint { ref: string; mergeBase: string }

/** The candidate whose merge-base is nearest HEAD, because a clone-time origin/HEAD and a reflog fork ref can each name a stale trunk. */
export function forkPoint(repoRoot: string, branch: string): ForkPoint | null {
  const own = new Set([branch, `origin/${branch}`]);
  const trunks = trunkCommits(repoRoot);
  const created = createdFrom(repoRoot, branch);
  const candidates = [created, "origin/HEAD", ...TRUNKS.flatMap((t) => [`origin/${t}`, t])];
  const measured = new Set<string>();
  let best: (ForkPoint & { ahead: number }) | null = null;
  for (const ref of new Set(candidates)) {
    if (!ref || own.has(ref)) continue;
    const commit = trunks.get(ref) ?? (ref === created ? git(repoRoot, ["rev-parse", "--verify", "-q", `${ref}^{commit}`]) : null);
    if (!commit || measured.has(commit)) continue;
    measured.add(commit);
    const mergeBase = git(repoRoot, ["merge-base", "HEAD", ref]);
    const ahead = mergeBase ? Number(git(repoRoot, ["rev-list", "--count", `${mergeBase}..HEAD`])) : NaN;
    if (mergeBase && Number.isFinite(ahead) && (best === null || ahead < best.ahead)) best = { ref, mergeBase, ahead };
  }
  return best && { ref: best.ref, mergeBase: best.mergeBase };
}

/** The commit of each trunk branch that exists, local and on origin, and of origin/HEAD, keyed as forkPoint names them. */
function trunkCommits(repoRoot: string): Map<string, string> {
  const refs = ["refs/remotes/origin/HEAD", ...TRUNKS.flatMap((t) => [`refs/remotes/origin/${t}`, `refs/heads/${t}`])];
  const out = git(repoRoot, ["for-each-ref", "--format=%(refname) %(objectname) %(objecttype)", ...refs]) ?? "";
  const commits = new Map<string, string>();
  for (const line of out.split("\n")) {
    const [name, sha, type] = line.split(" ");
    if (name && sha && type === "commit") commits.set(name.replace(/^refs\/(heads|remotes)\//, ""), sha);
  }
  return commits;
}

/** Gate base: HEAD on a trunk branch or detached; else the nearest fork point. */
export function gateBase(repoRoot: string): string {
  const head = git(repoRoot, ["rev-parse", "--verify", "HEAD"]);
  if (!head) return EMPTY_TREE;

  const branch = git(repoRoot, ["symbolic-ref", "--short", "-q", "HEAD"]);
  if (!branch || TRUNKS.includes(branch)) return head;
  return forkPoint(repoRoot, branch)?.mergeBase ?? head;
}

/** A Bash call: the directories it ran in and the wall-clock span between its tool_use and tool_result entries. */
interface BashWindow { dirs: string[]; start: number; end: number }

interface AgentTouches {
  /** Edit/Write/MultiEdit targets */
  edited: Set<string>;
  /** paths parsed out of Bash command text */
  parsed: Set<string>;
  windows: BashWindow[];
  /** every directory a Bash call ran in or cd'd to */
  dirs: Set<string>;
  /** the text of every Bash command */
  commands: string[];
  /** every Bash command and tool_use file_path this agent sent, joined: what it names, never what tools answered */
  inputText: string;
}

/** How a file entered an agent's scope, weakest first. */
const ATTRIBUTIONS = ["window", "command", "edit"] as const;
export type Attribution = (typeof ATTRIBUTIONS)[number];

function claim(into: Map<string, Attribution>, file: string, how: Attribution): void {
  const prev = into.get(file);
  if (prev === undefined || ATTRIBUTIONS.indexOf(how) > ATTRIBUTIONS.indexOf(prev)) into.set(file, how);
}

function names(t: AgentTouches, file: string): boolean {
  const base = path.basename(file).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?:^|[^\\w.-])${base}(?![\\w-])`).test(t.inputText);
}

const WINDOW_SLACK_MS = 1000;

function cdTargets(cmd: string, cwd: string): string[] {
  const dirs = [cwd];
  let cur = cwd;
  for (const m of cmd.matchAll(/(?:^|[;&|(\s])cd\s+(?:--\s+)?("[^"]+"|'[^']+'|[^\s;&|)]+)/g)) {
    let d = m[1].replace(/^["']|["']$/g, "");
    if (d.includes("$") || d === "-") continue;
    if (d === "~" || d.startsWith("~/")) d = path.join(os.homedir(), d.slice(1));
    cur = path.resolve(cur, d);
    dirs.push(cur);
  }
  return dirs;
}

function scanTranscript(entries: Iterable<TranscriptEntry>): AgentTouches {
  const touches: AgentTouches = { edited: new Set(), parsed: new Set(), windows: [], dirs: new Set(), commands: [], inputText: "" };
  const named: string[] = [];
  const pending = new Map<string, { dirs: string[]; start: number }>();
  for (const entry of entries) {
    for (const blk of entry.blocks) {
      if (entry.type === "user" && blk.kind === "tool_result") {
        const open = blk.toolUseId ? pending.get(blk.toolUseId) : undefined;
        if (open && !isNaN(entry.timeMs)) touches.windows.push({ ...open, end: entry.timeMs });
        continue;
      }
      if (entry.type !== "assistant" || blk.kind !== "tool_use") continue;
      if (blk.filePath) named.push(blk.filePath);
      if (blk.name === "Edit" || blk.name === "Write" || blk.name === "MultiEdit") {
        if (blk.filePath) touches.edited.add(blk.filePath);
      } else if (blk.name === "Bash") {
        const cmd = blk.command ?? "";
        extractBashTargets(cmd, entry.cwd, touches.parsed);
        touches.commands.push(cmd);
        named.push(cmd);
        if (entry.cwd) for (const d of cdTargets(cmd, entry.cwd)) touches.dirs.add(d);
        if (blk.id && entry.cwd && !isNaN(entry.timeMs)) {
          pending.set(blk.id, { dirs: cdTargets(cmd, entry.cwd), start: entry.timeMs });
        }
      }
    }
  }
  touches.inputText = named.join("\n");
  return touches;
}

interface Candidate { abs: string; untracked: boolean; changedMs: number; bornMs: number }

class GitScope {
  private roots = new Map<string, string | null>();
  private candidates = new Map<string, Candidate[]>();
  private touchedDirs = new Set<string>();
  private commandText = "";

  /** Registers what an agent touched. Call it for every agent before `attribute`, because candidates are cached across windows and agents. */
  note(t: AgentTouches): void {
    for (const p of [...t.edited, ...t.parsed, ...t.dirs]) {
      for (let d = p; !this.touchedDirs.has(d); d = path.dirname(d)) {
        this.touchedDirs.add(d);
        if (path.dirname(d) === d) break;
      }
    }
    this.commandText += t.commands.join("\n") + "\n";
  }

  /** An edit or a Bash directory lies in the repo, or a Bash command names its directory. */
  private touched(dir: string): boolean {
    return this.touchedDirs.has(dir) || this.commandText.includes(path.basename(dir));
  }

  /**
   * Files differing from the gate base, or untracked and not ignored, in one repo. A nested repo
   * that git lists as untracked is scanned only when touched; a changed one (a submodule) always is.
   */
  private scan(repoRoot: string): Candidate[] {
    const cached = this.candidates.get(repoRoot);
    if (cached) return cached;
    const list = (args: string[]): string[] => {
      const r = spawnSync("git", ["-C", repoRoot, ...args, "-z"], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
      return r.status === 0 ? r.stdout.split("\0").filter(Boolean) : [];
    };
    const untracked = new Set(list(["ls-files", "--others", "--exclude-standard"]));
    const changed = list(["diff", "--name-only", "--no-renames", gateBase(repoRoot)]);
    const out: Candidate[] = [];
    for (const rel of new Set([...changed, ...untracked])) {
      const abs = path.join(repoRoot, rel);
      try {
        const st = statSync(abs);
        if (st.isDirectory() && existsSync(path.join(abs, ".git"))) {
          const dir = abs.replace(/\/$/, "");
          if (!untracked.has(rel) || this.touched(dir)) out.push(...this.scan(dir));
        }
        if (!st.isFile()) continue;
        out.push({ abs, untracked: untracked.has(rel), changedMs: Math.max(st.mtimeMs, st.ctimeMs), bornMs: st.birthtimeMs });
      } catch { continue; }
    }
    this.candidates.set(repoRoot, out);
    return out;
  }

  private root(dir: string): string | null {
    if (!this.roots.has(dir)) this.roots.set(dir, dirRoot(dir));
    return this.roots.get(dir) ?? null;
  }

  /** Every candidate whose last change falls inside one of the windows, mapped to whether it is untracked and was born inside it. */
  attribute(windows: BashWindow[], onlyRepo?: string): Map<string, boolean> {
    const found = new Map<string, boolean>();
    for (const w of windows) {
      const lo = w.start - WINDOW_SLACK_MS;
      const hi = w.end + WINDOW_SLACK_MS;
      const repos = new Set(w.dirs.map((d) => this.root(d)).filter((r): r is string => r !== null && (onlyRepo === undefined || r === onlyRepo)));
      for (const repo of repos) {
        for (const c of this.scan(repo)) {
          if (c.changedMs < lo || c.changedMs > hi) continue;
          const born = c.untracked && (c.bornMs <= 0 || c.bornMs >= lo);
          found.set(c.abs, (found.get(c.abs) ?? false) || born);
        }
      }
    }
    return found;
  }
}

function addPath(
  raw: string,
  cwd: string,
  files: Set<string>,
): void {
  if (!raw || raw.includes("$")) return;
  const stripped = raw.replace(/^["']|["']$/g, "");
  if (!stripped) return;
  const resolved = stripped.startsWith("/")
    ? stripped
    : path.join(cwd, stripped);
  if (resolved === "/dev/null") return;
  files.add(resolved);
}

function extractBashTargets(
  cmd: string,
  cwd: string,
  files: Set<string>,
): void {
  for (const line of cmd.split("\n")) {
    try {
      let m: RegExpMatchArray | null;

      m = line.match(/\bcat\s+>>?\s+(["']?[^\s'"<>&|$;]+["']?)\s*<</);
      if (m) { addPath(m[1], cwd, files); continue; }

      m = line.match(/\btee\s+(?:-a\s+)?(["']?[^\s'"<>&|$;]+["']?)\s*(?:$|[|&])/);
      if (m) { addPath(m[1], cwd, files); continue; }

      m = line.match(/\bsed\s+(?:-i\S*|-i\s)\s+\S+\s+(["']?[^\s'"<>&|$;]+["']?)\s*(?:$|[|&])/);
      if (m) { addPath(m[1], cwd, files); continue; }

      m = line.match(/\b(?:cp|mv)\s+(?:-\S+\s+)*\S+\s+(["']?[^\s'"<>&|$;]+["']?)\s*(?:$|[|&])/);
      if (m) { addPath(m[1], cwd, files); continue; }

      m = line.match(/(?:^|[^<])>>?\s+(["']?[^\s'"<>&|$;]+["']?)(?:\s|$)/);
      if (m) { addPath(m[1], cwd, files); continue; }
    } catch { continue; }
  }
}

export interface TouchedFilesOpts {
  event: "Stop" | "SubagentStop";
  transcriptPath: string;
  sessionId: string;
  agentTranscriptPath?: string;
  runningAgentIds?: string[];
  /** Stop only: the repo the lead works in. A finished agent's files under any other root are left to that agent's own SubagentStop gate. */
  leadRoot?: string;
}

export function runningAgentIds(backgroundTasks: unknown): string[] {
  if (!Array.isArray(backgroundTasks)) return [];
  const ids: string[] = [];
  for (const entry of backgroundTasks) {
    if (!entry || typeof entry !== "object") continue;
    const e = entry as Record<string, unknown>;
    if (e.status !== "running") continue;
    if (e.type !== undefined && e.type !== "subagent") continue;
    if (typeof e.id === "string" && e.id) ids.push(e.id);
  }
  return ids;
}

export function touchedFiles(opts: TouchedFilesOpts): string[] {
  return [...workScope(opts).files];
}

export interface WorkScope {
  files: Set<string>;
  /** Untracked files a Bash call of this agent brought into existence: every line counts as added. */
  created: Set<string>;
  /** How each file in `files` was attributed; `files` is its key set. */
  how: Map<string, Attribution>;
}

function readTouches(tp: string): AgentTouches | null {
  const entries = readTranscript(tp);
  return entries ? scanTranscript(entries) : null;
}

function subagentTranscripts(dir: string): string[] {
  try {
    return readdirSync(dir).filter((e) => /^agent-.+\.jsonl$/.test(e)).map((e) => path.join(dir, e));
  } catch { return []; }
}

/**
 * Files this agent changed. Edit/Write targets and paths parsed from Bash commands come from
 * the transcript; any other Bash write is found in git: a file differing from the gate base,
 * or untracked, in a repo the call ran in, whose last change falls inside the call's window.
 */
/** Whether the nearest directory holding a .git above a file is the given repo root, answered from the filesystem alone. */
function nearestRepoIs(repoRoot: string): (file: string) => boolean {
  const byDir = new Map<string, boolean>();
  const check = (dir: string): boolean => {
    const known = byDir.get(dir);
    if (known !== undefined) return known;
    const parent = path.dirname(dir);
    const answer = existsSync(path.join(dir, ".git")) ? dir === repoRoot : parent === dir ? false : check(parent);
    byDir.set(dir, answer);
    return answer;
  };
  return (file) => {
    try { return check(realpathSync(path.dirname(file))); } catch { return false; }
  };
}

export function workScope(opts: TouchedFilesOpts): WorkScope {
  const { event, transcriptPath, sessionId, agentTranscriptPath, runningAgentIds: runningIds } = opts;
  const scope = new GitScope();
  const how = new Map<string, Attribution>();
  const created = new Set<string>();
  const done = (): WorkScope => ({ files: new Set(how.keys()), created, how });
  // A window file counts only when the agent itself names it: in a shared tree any sibling's write lands in the window.
  const collect = (t: AgentTouches, into: Map<string, Attribution>, born: Set<string>, onlyRepo?: string) => {
    for (const f of t.edited) claim(into, f, "edit");
    for (const f of t.parsed) claim(into, f, "command");
    for (const [f, isBorn] of scope.attribute(t.windows, onlyRepo)) {
      if (!names(t, f)) continue;
      claim(into, f, "window");
      if (isBorn) born.add(f);
    }
  };

  if (event === "SubagentStop") {
    const tp = agentTranscriptPath ?? transcriptPath;
    const own = readTouches(tp);
    if (!own) return done();
    scope.note(own);
    const mine = new Map<string, Attribution>();
    collect(own, mine, created);
    const siblingEdits = new Set<string>();
    for (const sib of subagentTranscripts(path.dirname(tp))) {
      if (sib === tp) continue;
      for (const f of readTouches(sib)?.edited ?? []) siblingEdits.add(f);
    }
    for (const [f, h] of mine) {
      if (h === "window" && siblingEdits.has(f)) { created.delete(f); continue; }
      how.set(f, h);
    }
    return done();
  }

  const main = readTouches(transcriptPath);
  const subs = subagentTranscripts(path.join(path.dirname(transcriptPath), sessionId, "subagents")).flatMap((sub) => {
    const t = readTouches(sub);
    return t ? [{ agentId: path.basename(sub).replace(/^agent-|\.jsonl$/g, ""), t }] : [];
  });
  for (const t of [main, ...subs.map((s) => s.t)]) if (t) scope.note(t);

  if (main) collect(main, how, created);

  const { leadRoot } = opts;
  const runningSet = new Set(runningIds ?? []);
  const runningFiles = new Set<string>();
  const finishedFiles = new Map<string, Attribution>();
  const finishedCreated = new Set<string>();
  for (const { agentId, t } of subs) {
    if (runningSet.has(agentId)) {
      for (const f of [...t.edited, ...t.parsed, ...scope.attribute(t.windows).keys()]) runningFiles.add(f);
    } else collect(t, finishedFiles, finishedCreated, leadRoot);
  }
  const inLeadRepo = leadRoot === undefined ? () => true : nearestRepoIs(leadRoot);
  for (const [f, h] of finishedFiles) {
    if (!how.has(f) && !inLeadRepo(f)) continue;
    claim(how, f, h);
    if (finishedCreated.has(f)) created.add(f);
  }

  for (const f of runningFiles) {
    how.delete(f);
    created.delete(f);
  }
  return done();
}

type TouchKind =
  | { kind: "Write" }
  | { kind: "Edit" }
  | { kind: "Bash"; from: string };

function firstTouchInfo(transcriptPath: string, file: string): TouchKind | null {
  const entries = readTranscript(transcriptPath);
  if (!entries) return null;

  for (const entry of entries) {
    if (entry.type !== "assistant") continue;
    for (const blk of entry.blocks) {
      if (blk.kind !== "tool_use") continue;
      if (blk.name === "Write" || blk.name === "Edit" || blk.name === "MultiEdit") {
        if (blk.filePath && blk.filePath === file) {
          return blk.name === "Write" ? { kind: "Write" } : { kind: "Edit" };
        }
      } else if (blk.name === "Bash") {
        for (const cmdLine of (blk.command ?? "").split("\n")) {
          const m = cmdLine.match(
            /\b(?:mv|cp)\s+(?:-\S+\s+)*(['"]?[^\s'"<>&|$;]+['"]?)\s+(['"]?[^\s'"<>&|$;]+['"]?)\s*(?:$|[|&;])/,
          );
          if (m) {
            const src = m[1].replace(/^["']|["']$/g, "");
            const dst = m[2].replace(/^["']|["']$/g, "");
            if (dst === file || path.resolve(dst) === file) {
              return { kind: "Bash", from: src };
            }
          }
        }
      }
    }
  }
  return null;
}

function findRenameSourceFromGit(relPath: string, base: string, repoRoot: string): string | null {
  const result = spawnSync(
    "git",
    ["-C", repoRoot, "diff", base, "--name-status", "-M", "-C"],
    { encoding: "utf8" },
  );
  if (result.status !== 0) return null;
  for (const line of result.stdout.split("\n")) {
    const m = line.match(/^[RC]\d*\t(.+)\t(.+)$/);
    if (m && m[2] === relPath) return m[1];
  }
  return null;
}

function diffVsCommittedSource(
  file: string,
  src: string,
  base: string,
  repoRoot: string,
): string | null {
  const srcAbs = src.startsWith("/") ? src : path.resolve(repoRoot, src);
  const srcRel = path.relative(repoRoot, srcAbs);

  const showResult = spawnSync(
    "git",
    ["-C", repoRoot, "show", `${base}:${srcRel}`],
    { encoding: "utf8" },
  );
  if (showResult.status !== 0) return null;

  const tmpFile = `/dev/shm/hr-work-scope-orig-${Date.now()}-${Math.random().toString(36).slice(2)}.tmp`;
  try {
    writeFileSync(tmpFile, showResult.stdout, "utf8");
    const diffResult = spawnSync(
      "git",
      ["diff", "--no-index", "--no-ext-diff", "--unified=0", "--", tmpFile, file],
      { encoding: "utf8" },
    );
    // git diff --no-index exits 1 when there are differences, 0 when identical
    if (diffResult.status !== 0 && diffResult.status !== 1) return null;
    return diffResult.stdout;
  } finally {
    try { unlinkSync(tmpFile); } catch { /* ok */ }
  }
}

function addedVsCommittedSource(file: string, src: string, base: string, repoRoot: string): number[] | null {
  const diff = diffVsCommittedSource(file, src, base, repoRoot);
  return diff === null ? null : parseDiffAdded(diff);
}

export function addedRanges(file: string, base: string, transcriptPath?: string, knownRoot?: string | null): number[] | null {
  const dir = path.dirname(file);

  let repoRoot: string;
  if (knownRoot !== undefined) {
    if (knownRoot === null) return null;
    repoRoot = knownRoot;
  } else {
    const rootResult = spawnSync("git", ["-C", dir, "rev-parse", "--show-toplevel"], {
      encoding: "utf8",
    });
    if (rootResult.status !== 0) return null;
    repoRoot = rootResult.stdout.trim();
  }

  let exists = false;
  try { exists = statSync(file).isFile(); } catch { /* ok */ }
  if (!exists) return null;

  const relPath = path.relative(repoRoot, file);

  const isTrackedResult = spawnSync(
    "git",
    ["-C", repoRoot, "ls-files", "--error-unmatch", "--", relPath],
    { encoding: "utf8" },
  );

  if (isTrackedResult.status !== 0) {
    // Fail-closed: if we can't consult the transcript, don't treat as session-added
    if (!transcriptPath) return null;

    const touch = firstTouchInfo(transcriptPath, file);
    if (!touch) return null;

    if (touch.kind === "Write") {
      const content = readFileSync(file, "utf8");
      const lines = content.split("\n");
      if (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();
      return lines.map((_, i) => i + 1);
    }

    if (touch.kind === "Bash") {
      return addedVsCommittedSource(file, touch.from, base, repoRoot);
    }

    return null;
  }

  const catFileResult = spawnSync(
    "git",
    ["-C", repoRoot, "cat-file", "-e", `${base}:${relPath}`],
    { encoding: "utf8" },
  );

  if (catFileResult.status !== 0) {
    const gitSrc = findRenameSourceFromGit(relPath, base, repoRoot);
    const transcriptSrc =
      !gitSrc && transcriptPath
        ? (() => {
            const touch = firstTouchInfo(transcriptPath, file);
            return touch?.kind === "Bash" ? touch.from : null;
          })()
        : null;
    const src = gitSrc ?? transcriptSrc;
    if (src) return addedVsCommittedSource(file, src, base, repoRoot);
    const content = readFileSync(file, "utf8");
    const lines = content.split("\n");
    if (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();
    return lines.map((_, i) => i + 1);
  }

  const diffResult = spawnSync(
    "git",
    ["-C", repoRoot, "diff", base, "--", relPath],
    { encoding: "utf8" },
  );
  if (diffResult.status !== 0) return null;

  return parseDiffAdded(diffResult.stdout);
}

export interface DiffHunk {
  /** New-file 1-based line numbers of added lines in this hunk */
  added: number[];
  /** Texts of removed lines (parallel to removedBaseLineNos) */
  removed: string[];
  /** Base-file 1-based line numbers of the removed lines */
  removedBaseLineNos: number[];
}

export function parseDiffHunks(diffText: string): DiffHunk[] {
  const result: DiffHunk[] = [];
  let hunk: DiffHunk | null = null;
  let oldLineNo = 0;
  let newLineNo = 0;

  for (const raw of diffText.split("\n")) {
    if (
      raw.startsWith("+++ ") ||
      raw.startsWith("--- ") ||
      raw.startsWith("diff ") ||
      raw.startsWith("index ")
    ) continue;

    const hunkMatch = raw.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
    if (hunkMatch) {
      if (hunk && (hunk.added.length > 0 || hunk.removed.length > 0)) {
        result.push(hunk);
      }
      oldLineNo = parseInt(hunkMatch[1], 10) - 1;
      newLineNo = parseInt(hunkMatch[2], 10) - 1;
      hunk = { added: [], removed: [], removedBaseLineNos: [] };
      continue;
    }

    if (!hunk) continue;

    if (raw.startsWith("+")) {
      newLineNo++;
      hunk.added.push(newLineNo);
    } else if (raw.startsWith("-")) {
      oldLineNo++;
      hunk.removedBaseLineNos.push(oldLineNo);
      hunk.removed.push(raw.slice(1));
    } else {
      newLineNo++;
      oldLineNo++;
    }
  }

  if (hunk && (hunk.added.length > 0 || hunk.removed.length > 0)) {
    result.push(hunk);
  }

  return result;
}

/** Pure helper: given the full text of a newly-added file, return the single DiffHunk that marks every line as added. */
export function allLinesHunk(content: string): DiffHunk[] {
  const lines = content.split("\n");
  if (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();
  return [{ added: lines.map((_, i) => i + 1), removed: [], removedBaseLineNos: [] }];
}

/** Where a file's content was at base, following a git rename/copy or the Bash mv/cp that first touched it. */
export type PreImage =
  | { kind: "path"; repoRoot: string; relPath: string; src: string }
  | { kind: "new"; repoRoot: string; relPath: string }
  | { kind: "unknown" };

export function preImage(file: string, base: string, transcriptPath?: string): PreImage {
  const rootResult = spawnSync("git", ["-C", path.dirname(file), "rev-parse", "--show-toplevel"], {
    encoding: "utf8",
  });
  if (rootResult.status !== 0) return { kind: "unknown" };
  const repoRoot = rootResult.stdout.trim();

  let exists = false;
  try { exists = statSync(file).isFile(); } catch { /* ok */ }
  if (!exists) return { kind: "unknown" };

  const relPath = path.relative(repoRoot, file);
  const at = (src: string): PreImage =>
    ({ kind: "path", repoRoot, relPath, src: path.relative(repoRoot, path.resolve(repoRoot, src)) });
  const bashSource = (): string | null => {
    const touch = transcriptPath ? firstTouchInfo(transcriptPath, file) : null;
    return touch?.kind === "Bash" ? touch.from : null;
  };

  const isTrackedResult = spawnSync(
    "git",
    ["-C", repoRoot, "ls-files", "--error-unmatch", "--", relPath],
    { encoding: "utf8" },
  );
  if (isTrackedResult.status !== 0) {
    if (!transcriptPath) return { kind: "unknown" };
    const touch = firstTouchInfo(transcriptPath, file);
    if (touch?.kind === "Write") return { kind: "new", repoRoot, relPath };
    if (touch?.kind === "Bash") return at(touch.from);
    return { kind: "unknown" };
  }

  const catFileResult = spawnSync(
    "git",
    ["-C", repoRoot, "cat-file", "-e", `${base}:${relPath}`],
    { encoding: "utf8" },
  );
  if (catFileResult.status === 0) return at(relPath);
  const src = findRenameSourceFromGit(relPath, base, repoRoot) ?? bashSource();
  return src ? at(src) : { kind: "new", repoRoot, relPath };
}

export function addedHunks(
  file: string,
  base: string,
  transcriptPath?: string,
  pre: PreImage = preImage(file, base, transcriptPath),
): DiffHunk[] | null {
  if (pre.kind === "unknown") return null;
  if (pre.kind === "new") return allLinesHunk(readFileSync(file, "utf8"));

  const diff = pre.src === pre.relPath
    ? (() => {
        const r = spawnSync(
          "git",
          ["-C", pre.repoRoot, "diff", "--no-ext-diff", "--unified=0", base, "--", pre.relPath],
          { encoding: "utf8" },
        );
        return r.status === 0 ? r.stdout : null;
      })()
    : diffVsCommittedSource(file, pre.src, base, pre.repoRoot);
  return diff === null ? null : parseDiffHunks(diff);
}

export function diffTextToHunks(baseText: string, postText: string): DiffHunk[] {
  const tmpDir = os.tmpdir();
  const id = randomUUID();
  const baseTmpPath = path.join(tmpDir, `hr-diff-base-${id}`);
  const postTmpPath = path.join(tmpDir, `hr-diff-post-${id}`);
  try {
    writeFileSync(baseTmpPath, baseText, { encoding: "utf8", mode: 0o600 });
    writeFileSync(postTmpPath, postText, { encoding: "utf8", mode: 0o600 });
    const diffResult = spawnSync(
      "git",
      ["diff", "--no-index", "--no-ext-diff", "--unified=0", "--", baseTmpPath, postTmpPath],
      { encoding: "utf8" },
    );
    // exit code 1 is normal when files differ
    if (diffResult.status !== 0 && diffResult.status !== 1) return [];
    return parseDiffHunks(diffResult.stdout);
  } finally {
    try { unlinkSync(baseTmpPath); } catch { /* ok */ }
    try { unlinkSync(postTmpPath); } catch { /* ok */ }
  }
}

function parseDiffAdded(diffOutput: string): number[] {
  const added: number[] = [];
  let newLineNo = 0;
  for (const raw of diffOutput.split("\n")) {
    if (raw.startsWith("+++ ") || raw.startsWith("--- ") ||
        raw.startsWith("diff ") || raw.startsWith("index ")) continue;
    const hunkMatch = raw.match(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
    if (hunkMatch) {
      newLineNo = parseInt(hunkMatch[1], 10) - 1;
      continue;
    }
    if (raw.startsWith("+")) {
      newLineNo++;
      added.push(newLineNo);
    } else if (!raw.startsWith("-")) {
      newLineNo++;
    }
  }
  return added;
}
