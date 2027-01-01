import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import path from 'node:path';
import { readTranscript } from '../hooks/lib/transcript.js';
import { fileDirRoot } from '../hooks/lib/repo-root.js';
import { addedHunks, allLinesHunk, diffTextToHunks, gateBase, preImage, workScope, type WorkScope } from '../hooks/lib/work-scope.js';
import { languageForPath } from '../hooks/languages/registry.js';
import type { ParserFactory } from '../hooks/languages/parse.js';
import { forbiddenRedirect, inTypedArea, matchPath } from '../config/manifest.mjs';
import { resolveManifest } from '../../rules/artifact-structure/index.js';
import { createSourceFiles } from './source-file.js';
import type { DiffHunk, RuleContext, ScopedFile } from './types.js';

export interface BuildContextOpts {
  repoRoot: string;
  mode: 'guard' | 'gate' | 'cli';
  /** guard: repo-relative path(s) of the file(s) being edited; gate/cli: ignored */
  files?: string[];
  /** git ref; gate: defaults to gateBase (HEAD on default branch, merge-base with default branch on a feature branch) if omitted; guard: defaults to 'HEAD' if omitted */
  base?: string;
  transcriptPath?: string;
  /** guard only: the new file content being written */
  postText?: string;
  /** gate: for subagent directory lookup in touchedFiles */
  sessionId?: string;
  /** gate: default 'Stop' */
  event?: 'Stop' | 'SubagentStop';
  /** gate: agent ids still running; their touched files are excluded from scope */
  runningAgentIds?: string[];
  /** gate: the work scope when the caller already computed it (it does not depend on repoRoot); computed here if omitted */
  scope?: WorkScope;
  /** gate: the transcript's first touches when the caller already parsed them; parsed here, once per buildContext, if omitted */
  firstTouches?: () => FirstTouches;
  /** Injected once; defaults to the tree-sitter loader's getParser. */
  parserFactory?: ParserFactory;
  /** gate: test seam for Bash-created doc detection */
  detectDeps?: DetectDeps;
}

export interface DetectDeps {
  listUntracked?: () => string[];
}

/**
 * Session start = timestamp of the first transcript entry carrying a parseable
 * ISO `timestamp`: the earliest observable moment of the session, so a file
 * older than it cannot have been created by it. Older untracked files from
 * other sessions are excluded on purpose. Fails open: any error, or no
 * timestamp, yields [].
 */
export function detectBashCreatedDocs(
  repoRoot: string,
  transcriptPath: string | undefined,
  deps: DetectDeps = {},
): string[] {
  try {
    if (!transcriptPath) return [];
    const opts = resolveManifest(repoRoot);
    if (!opts) return [];
    const govern = opts.govern ?? [];
    if (!opts.types || Object.keys(opts.types).length === 0 || govern.length === 0) return [];

    const start = readTranscript(transcriptPath)?.find((e) => !Number.isNaN(e.timeMs))?.timeMs ?? NaN;
    if (Number.isNaN(start)) return [];

    const list = (extra: string[]): string[] => {
      const r = spawnSync('git', ['-C', repoRoot, 'ls-files', '--others', '--exclude-standard', ...extra], {
        encoding: 'utf8',
        maxBuffer: 64 * 1024 * 1024,
      });
      if (r.status !== 0) throw new Error('git ls-files failed');
      return r.stdout.split('\n').map((l) => l.trim()).filter(Boolean);
    };
    const untracked = deps.listUntracked?.() ?? list([]);
    // Forbidden or typed: kept whatever the ignore status. Governed-only: kept unless ignored outside every typed area.
    const ignored = deps.listUntracked ? [] : list(['--ignored']);
    const forbidden = opts.forbidden ?? [];
    const seen = new Set(untracked);
    const candidates = [...untracked, ...ignored.filter((p) => !seen.has(p))];

    return candidates.filter((p) => {
      const isGoverned = (seen.has(p) || inTypedArea(p, opts)) && govern.some((g) => forbiddenRedirect(p, { forbidden: [{ pattern: g, redirect: '' }] }) !== null);
      if (!isGoverned && forbiddenRedirect(p, { forbidden }) === null && matchPath(p, opts) === null) {
        return false;
      }
      try {
        return statSync(path.join(repoRoot, p)).mtimeMs >= start;
      } catch {
        return false;
      }
    });
  } catch {
    return [];
  }
}

function isTracked(repoRoot: string, relPath: string): boolean {
  const r = spawnSync('git', ['-C', repoRoot, 'ls-files', '--error-unmatch', '--', relPath], {
    encoding: 'utf8',
  });
  return r.status === 0;
}

export type FirstTouches = ReadonlyMap<string, 'Write' | 'Edit'>;

/** How the transcript first touched each file through Write, Edit or MultiEdit: a first Write means the session created it. */
export function sessionFirstTouches(transcriptPath: string | undefined): FirstTouches {
  const touches = new Map<string, 'Write' | 'Edit'>();
  for (const entry of (transcriptPath ? readTranscript(transcriptPath) : null) ?? []) {
    if (entry.type !== 'assistant') continue;
    for (const blk of entry.blocks) {
      if (blk.kind !== 'tool_use' || !blk.filePath || touches.has(blk.filePath)) continue;
      if (blk.name === 'Write') touches.set(blk.filePath, 'Write');
      else if (blk.name === 'Edit' || blk.name === 'MultiEdit') touches.set(blk.filePath, 'Edit');
    }
  }
  return touches;
}

type WithTouches = BuildContextOpts & { firstTouches: () => FirstTouches };

function withFirstTouches(opts: BuildContextOpts): WithTouches {
  if (opts.firstTouches) return { ...opts, firstTouches: opts.firstTouches };
  let touches: FirstTouches | undefined;
  return { ...opts, firstTouches: () => touches ??= sessionFirstTouches(opts.transcriptPath) };
}

export function scopeFiles(opts: BuildContextOpts): string[] {
  return scopeWithBash(withFirstTouches(opts)).files;
}

function realpathOrSelf(p: string): string {
  try { return realpathSync(p); } catch { return p; }
}

function scopeWithBash(opts: WithTouches): { files: string[]; bashCreated: Set<string>; interpreterCreated: Set<string> } {
  const bashCreated = new Set<string>();
  const interpreterCreated = new Set<string>();
  const { repoRoot, mode } = opts;

  if (mode === 'guard') {
    return { files: opts.files ?? [], bashCreated, interpreterCreated };
  }

  if (mode === 'gate') {
    const scope = opts.scope ?? workScope({
      event: opts.event ?? 'Stop',
      transcriptPath: opts.transcriptPath ?? '',
      sessionId: opts.sessionId ?? '',
      agentTranscriptPath: undefined,
      runningAgentIds: opts.runningAgentIds,
    });

    const result: string[] = [];
    const realRoot = realpathOrSelf(repoRoot);
    for (const absPath of scope.files) {
      const realAbs = realpathOrSelf(absPath);
      if (realAbs !== realRoot && !realAbs.startsWith(realRoot + path.sep)) continue;
      if (!existsSync(absPath)) continue;
      if (fileDirRoot(absPath, realRoot) !== realRoot) continue;
      const relPath = path.relative(repoRoot, absPath);
      const tracked = isTracked(repoRoot, relPath);
      if (!tracked) {
        const written = opts.firstTouches().get(absPath) === 'Write';
        if (!written && !scope.created.has(absPath)) continue;
        if (!written) interpreterCreated.add(relPath);
      }
      result.push(relPath);
    }
    for (const rel of detectBashCreatedDocs(repoRoot, opts.transcriptPath, opts.detectDeps)) {
      if (result.includes(rel) || !existsSync(path.join(repoRoot, rel))) continue;
      result.push(rel);
      bashCreated.add(rel);
    }
    return { files: result, bashCreated, interpreterCreated };
  }

  // cli mode
  const rawBase = opts.base ?? '';

  // Resolve the base ref to determine the correct diff form.
  let committedDiffArgs: string[];
  if (rawBase === '') {
    // No base provided; fall back to legacy behaviour (three-dot with empty LHS).
    committedDiffArgs = ['-C', repoRoot, 'diff', '--name-only', '...HEAD'];
  } else {
    // Peel to commit first; annotated tags and commits both succeed here.
    const peelCommit = spawnSync(
      'git',
      ['-C', repoRoot, 'rev-parse', '--verify', '--quiet', `${rawBase}^{commit}`],
      { encoding: 'utf8' },
    );
    if (peelCommit.status === 0) {
      const sha = peelCommit.stdout.trim();
      const mb = spawnSync('git', ['-C', repoRoot, 'merge-base', sha, 'HEAD'], {
        encoding: 'utf8',
      });
      if (mb.status === 0) {
        committedDiffArgs = ['-C', repoRoot, 'diff', '--name-only', `${sha}...HEAD`];
      } else {
        committedDiffArgs = ['-C', repoRoot, 'diff', '--name-only', sha, 'HEAD'];
      }
    } else {
      const peelTree = spawnSync(
        'git',
        ['-C', repoRoot, 'rev-parse', '--verify', '--quiet', `${rawBase}^{tree}`],
        { encoding: 'utf8' },
      );
      if (peelTree.status === 0) {
        committedDiffArgs = ['-C', repoRoot, 'diff', '--name-only', rawBase, 'HEAD'];
      } else {
        throw new Error(
          `house-rules: base ref "${rawBase}" is not a valid git object or has unsupported type`,
        );
      }
    }
  }

  const committed = spawnSync('git', committedDiffArgs, { encoding: 'utf8' });
  if (committed.status !== 0) {
    throw new Error(
      `house-rules: git diff --name-only (committed) failed: ${committed.stderr.trim()}`,
    );
  }

  const staged = spawnSync('git', ['-C', repoRoot, 'diff', '--name-only', 'HEAD'], {
    encoding: 'utf8',
  });
  if (staged.status !== 0) {
    throw new Error(
      `house-rules: git diff --name-only HEAD (staged) failed: ${staged.stderr.trim()}`,
    );
  }

  const unstaged = spawnSync('git', ['-C', repoRoot, 'diff', '--name-only'], {
    encoding: 'utf8',
  });
  if (unstaged.status !== 0) {
    throw new Error(
      `house-rules: git diff --name-only (unstaged) failed: ${unstaged.stderr.trim()}`,
    );
  }

  const allFiles = new Set<string>();
  for (const r of [committed, staged, unstaged]) {
    for (const line of r.stdout.split('\n')) {
      const f = line.trim();
      if (f) allFiles.add(f);
    }
  }

  // Filter: only tracked files
  const result: string[] = [];
  for (const relPath of allFiles) {
    if (isTracked(repoRoot, relPath)) {
      result.push(relPath);
    }
  }
  return { files: result, bashCreated, interpreterCreated };
}

export function buildContext(opts: BuildContextOpts): RuleContext {
  const { repoRoot, mode } = opts;
  const withTouches = withFirstTouches(opts);
  const { firstTouches } = withTouches;
  const { files: relPaths, bashCreated, interpreterCreated } = scopeWithBash(withTouches);
  const sources = createSourceFiles(opts.parserFactory);

  let resolvedBase: string | undefined;
  const baseRef = (): string => {
    if (resolvedBase !== undefined) return resolvedBase;
    if (opts.base !== undefined) return resolvedBase = opts.base;
    return resolvedBase = mode === 'guard' ? 'HEAD' : mode === 'gate' ? gateBase(repoRoot) : '';
  };

  const files: ScopedFile[] = [];

  for (const relPath of relPaths) {
    const absPath = path.join(repoRoot, relPath);

    let text: string | undefined;
    if (mode === 'guard') {
      text = opts.postText;
    } else {
      try {
        text = readFileSync(absPath, 'utf8');
      } catch {
        text = undefined;
      }
    }

    const lang = languageForPath(relPath, text?.split('\n')[0]) ?? undefined;

    let baseText: string;
    const base = baseRef();
    const pre = mode === 'guard' ? null : preImage(absPath, base, opts.transcriptPath);
    const baseSrc = pre?.kind === 'path' ? pre.src : relPath;
    const showResult = spawnSync('git', ['-C', repoRoot, 'show', `${base}:${baseSrc}`], {
      encoding: 'utf8',
    });
    if (showResult.status === 0) {
      baseText = showResult.stdout;
    } else {
      baseText = '';
    }

    let hunks: DiffHunk[] | undefined;
    if (mode === 'guard') {
      hunks = diffTextToHunks(baseText, opts.postText ?? '');
    } else {
      const h = addedHunks(absPath, base, opts.transcriptPath, pre ?? undefined);
      hunks = h ?? (interpreterCreated.has(relPath) && text !== undefined ? allLinesHunk(text) : undefined);
    }

    const tracked = isTracked(repoRoot, relPath);

    let sessionCreated = false;
    if (mode === 'gate') {
      sessionCreated = firstTouches().get(absPath) === 'Write';
      if (bashCreated.has(relPath) || interpreterCreated.has(relPath)) sessionCreated = true;
    }

    files.push({
      path: relPath,
      text,
      lang,
      baseText,
      addedHunks: hunks,
      tracked,
      sessionCreated,
    });
  }

  return {
    repoRoot,
    mode,
    files,
    sourceFile(file: ScopedFile) {
      if (!file.lang || file.text === undefined) return Promise.resolve(null);
      return sources.get(file.lang, file.text, file.path);
    },
  };
}
