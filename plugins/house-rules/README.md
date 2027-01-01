# house-rules

Code-quality rule engine for Claude Code. Developers guard codebase health against vibe-coded bloat by registering per-file and per-pattern rules that run as hooks.

## Install

Add the groundwork marketplace to Claude Code, then install the `house-rules` plugin:

```
/plugin marketplace add IniZio/groundwork
/plugin install house-rules@groundwork
```

Requires Claude Code v2.1.193 or later (plugin dependencies); older versions silently lose enforcement.

## Rules

| Rule | What it enforces | Guard (PreToolUse) | Gate (Stop/SubagentStop) | CLI | Autofix |
|---|---|---|---|---|---|
| commit-message | the repo's commit preset (see Commit messages below) | DENY a Bash `git commit` whose message fails | none | `house-rules lint-commit-msg <file>` | none |
| comment-density | 5 net-new comment lines per 100 added lines; reword pairing encouraged. A `SAFETY:` comment that justifies a non-const type assertion in TypeScript is not counted; other comments are | every language in the Supported languages table below: strips over-budget comments before Write/Edit/MultiEdit; other languages pass through | blocks when session-changed file is over budget; auto-trims every language in the Supported languages table | `house-rules check --base <ref>` | all supported languages: stable |
| artifact-structure | coexisting synonym dir pairs (doc+docs, test+tests, scripts+script, util+utils, lib+libs) and root scratch files (test-*.{js,mjs,ts}, *.bak, tmp*, scratch*) | DENY Write into either synonym dir when its sibling exists | blocks if session-created strays exist | `house-rules check --base <ref>` | none |
| type-escape-hatches | warn. TypeScript only, except no-runtime-typeof, which also runs on JavaScript. no-runtime-typeof takes the option `allowInTypeGuards` (see Configuration). Checks: no-unknown-parameters, no-unknown-returns, no-unknown-type-aliases, no-unsafe-dictionary-type, no-object-parameters, no-chained-type-assertions, no-runtime-typeof, no-widen-then-assert, no-known-value-widening (all ported) | non-blocking: adds context, never denies | non-blocking: shows a message, never blocks | reports, exit 0 | none |
| effect | off by default; turn it on with `"rules": {"effect": "warn"}`. When on, warn. TypeScript and JavaScript. Checks: prefer-effect-match, no-manual-effect-error-tag, no-service-constructor-imports (skips `.test` and `.spec` files), no-manual-tag-comparison, no-manual-tagged-construction (all ported) | non-blocking: adds context, never denies | non-blocking: shows a message, never blocks | reports, exit 0 | none |
| require-safety-comment-for-type-assertion | off by default; `["warn"]` opts in. TypeScript only. Flags non-const type assertions (`x as T`, `<T>x`) with no `SAFETY:` comment. The comment must come right before the assertion or its statement. `as const` is exempt. The marker is fixed to `SAFETY:`; the upstream `markers` option is not ported. A line that a type-escape-hatches check already reports gets no safety-comment finding, so one line never yields two reports (ported) | non-blocking: adds context, never denies | non-blocking: shows a message, never blocks | reports, exit 0 | none |
| require-readable-spacing | off by default; `["warn"]` opts in. TypeScript and JavaScript. Flags statements that need a blank line before them. The blank-line policy comes from ESLint Stylistic's padding-line-between-statements rule, through anti-slop's vendored copy. Warn only, no autofix (ported) | non-blocking: adds context, never denies | non-blocking: shows a message, never blocks | reports, exit 0 | none |
| code-smells | warn. TypeScript and JavaScript. Checks: no-reflect-apply, no-reflect-get, no-conditional-empty-object-spread, no-array-filter-map, no-reduce-accumulator-copy, no-shape-in-symbol-names (all ported), and no-accumulator-spread (original to house-rules, not from anti-slop: flags `{...acc, …}` or `[...acc, …]` returned from a reduce callback) | non-blocking: adds context, never denies | non-blocking: shows a message, never blocks | reports, exit 0 | none |
| no-module-mocking | warn. TypeScript and JavaScript. Flags Vitest and Jest module mocking (`mock`, `doMock`, `unstable_mockModule`) (ported) | non-blocking: adds context, never denies | non-blocking: shows a message, never blocks | reports, exit 0 | none |
| pr-body | on by default; `"off"` opts out. Markdown prose limits for PR bodies and docs: a sentence over 25 words, `;` or a mid-sentence `:` joining clauses, a bare `path:line` or backticked path outside a link label, and a github.com `/blob/` link whose ref is not a commit sha. A PR body also needs the `## Why`, `## What changed` and `## Verification` headings and may use only Why, What changed, Verification and Blast Radius. `## What changed` needs a picture, which is a diagram of how the changed parts relate, given as an image or an `<img>` or `<video>` tag. It is not a screenshot, so a change with no screen needs one too. A fenced block or Mermaid is not a picture. A `<!-- no picture: <reason> -->` comment replaces it only when the section links at most one distinct commit-pinned file, or for any number of files when the reason is exactly `projections could not be fetched`. Every top-level `## Verification` bullet needs evidence, which is an image, a non-empty fenced block, an `<img>` or `<video>` tag, or a link or URL that is not a github.com `/blob/` or `/tree/` source link, or it must start with `Not run` and a reason. When `## What changed` links a UI source file (JSP, TSX, JSX, Vue, Svelte, Astro, HTML, CSS or a server template, except test, spec and stories files), `## Verification` also needs an image, an `<img>` or `<video>` tag, or a `/blob/` link with `?raw=true` outside fences, unless every top-level bullet is a `Not run` with a reason. A `## Why` section holds 1-3 sentences and a `## What changed` section holds 1-3 bullets, counting each list item once whether nested or not. A PR body holds at most 200 words of rendered prose, where fenced code, images, link URLs and `<details>` blocks do not count. `gh pr create`, `gh pr edit` and a `gh api` PATCH or POST to `repos/<o>/<r>/pulls[/<n>]` with a failing body are denied, including behind a wrapper such as `timeout`, `xargs` or `bash -c`. A body the hook cannot read before the command runs is denied too, with no prose finding. That is a value, path or unquoted heredoc with an expansion, a missing file, a pipe or other stdin that is not a heredoc, a file the same command writes first, or an `--input` payload that is not readable JSON, even when that payload might hold no body. Write the body to a file in an earlier call and pass `--body-file <file>`. A top-level PR comment is denied too. The exception is a body that starts with `<!-- <marker>` for an allowed marker. Markers come from the `commentMarkers` option and the `HOUSE_RULES_PR_COMMENT_MARKERS` env of the Claude process. A write to `doc/`, `docs/` or `README.md` gets an advisory. Run `house-rules prose <file> [--pr]` to check a file by hand | denies the `gh pr` call | advisory on doc writes |
| branch-name | on by default; `"off"` opts out. Branch names use dashes only, as the Oursky handbook says. A new branch name with a `/` is denied unless it starts with `hotfix/`. Covers `git checkout -b/-B`, `git switch -c/-C`, `git branch <name>`, `git branch -m/-M`, `git worktree add -b/-B` and `gh pr create --head/-H` (an `owner:` prefix is dropped; with no `--head`, the current branch is checked), including behind a wrapper such as `timeout` or `bash -c`. A start point such as `origin/main`, `git branch -d` and listing are allowed. The reason names the branch and the dash-only name to use, and says not to reuse the name Linear suggests | denies the git or `gh pr create` call | none |
| silent-early-return-in-test | warn. TypeScript and JavaScript, in test files. Flags `if (cond) return;` in a `test`/`it` body when no `expect` on the condition comes first: the test then passes without checking anything. Fix: assert the precondition with `expect(...)`, or declare the skip with `it.skipIf(cond)` / `test.skipIf(cond)` so the report shows it as skipped | non-blocking: adds context, never denies | non-blocking: shows a message, never blocks | reports, exit 0 | none |

Warn rules flag only lines added in the diff. Generated and vendored files are skipped; see Generated and vendored files below. The edit guard adds a context line, `house-rules <rule>: [<check>] <msg>`, and never denies. The Stop and SubagentStop gate lists unbaselined warn findings in a non-blocking message. It shows at most 10, then `… N more`. Checks marked as ported come from anti-slop; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). All 23 ported checks match anti-slop c44ef22. This was verified by running Oxlint with anti-slop in an isolated VM and comparing its findings with the port's on every anti-slop test case, on extra probe files and on a 100-file sample of real code. The probe files include every code sample from the port's own test cases for no-runtime-typeof, no-widen-then-assert, no-known-value-widening, the five effect checks, require-safety-comment-for-type-assertion and require-readable-spacing, so anti-slop, not the port's authors, decides what those cases should report. That comparison found one real difference: the port missed a widening assertion on a value taken out of a destructured `const`. The port now reports it, as anti-slop does. Two files remain where the two sides differ, both because anti-slop's parser rejects code that the port's parser accepts. Anti-slop reports nothing in a rejected file, and the port reports as usual. The first file declares the same type alias twice in one scope; there the port reports the alias and two missing blank lines. The second file asserts a value as `readonly Foo`, where `readonly` is allowed only on array and tuple types; there the port reports the widened binding, the assertion without a `SAFETY:` comment and two missing blank lines. Test cases that set rule options now run with those options and are checked against anti-slop's expected output; no-runtime-typeof matches on 5 of 5 such cases. The require-safety-comment-for-type-assertion `markers` option is not ported, so cases that set it are not compared. The real-code sample contains no Effect code, so the five effect checks were compared only on anti-slop's test cases and the port's test cases. The 23 checks are the type-escape-hatches checks no-unknown-parameters, no-unknown-returns, no-unknown-type-aliases, no-unsafe-dictionary-type, no-object-parameters, no-chained-type-assertions, no-runtime-typeof, no-widen-then-assert and no-known-value-widening; the six code-smells ported checks; no-module-mocking; the five effect checks; require-safety-comment-for-type-assertion; and require-readable-spacing.

Per-rule READMEs are generated under `rules/<id>/`. A case that sets rule options shows them under its heading.

### Generated and vendored files

Rules skip a file whose first 5 lines hold a comment with `@generated` or `DO NOT EDIT`, and any file that `.gitattributes` marks `linguist-generated` or `linguist-vendored`. They also skip minified text, meaning at least 20000 characters with a mean line length above 1000. artifact-structure still checks them, because a generated file in the wrong directory is a layout fault whatever its content. There is no config key to ignore paths. A key would let each repo carve out exceptions that a reader cannot see from the code; the marker in the file or in `.gitattributes` travels with the file instead.

## Configuration

Repo-level config lives in `.house-rules.json` at the repo root:

```json
{
  "$schema": "https://raw.githubusercontent.com/IniZio/groundwork/main/plugins/house-rules/house-rules.schema.json",
  "rules": {
    "commit-message": ["error", {"preset": "conventional"}],
    "comment-density": "error",
    "artifact-structure": "error",
    "code-smells": "off"
  }
}
```

| Rule | Allowed values |
|---|---|
| commit-message | severity `off` or `error` (default `error`); `preset`: `handbook`, `conventional`, `subject-only`, or `scoped` |
| comment-density | severity `error` only; no options (the cap is fixed at 5 comment lines per 100 added lines) |
| artifact-structure | severity `error` only; options `govern`, `types`, `forbidden` (see Doc-type manifest below) |
| type-escape-hatches | severity `off` or `warn` (default `warn`); option `allowInTypeGuards` (boolean, default `false`) |
| code-smells | severity `off` or `warn` (default `warn`); no options |
| no-module-mocking | severity `off` or `warn` (default `warn`); no options |
| effect | severity `off` or `warn` (default `off`); no options; turn on with `"rules": {"effect": "warn"}` |
| require-safety-comment-for-type-assertion | severity `off` or `warn` (default `off`); no options; `["warn"]` opts in |
| require-readable-spacing | severity `off` or `warn` (default `off`); no options; `["warn"]` opts in |
| silent-early-return-in-test | severity `off` or `warn` (default `warn`); no options |
| pr-body | severity `off` or `error` (default `error`); option `commentMarkers` (array of non-empty strings: markers that let a top-level PR comment through) |
| branch-name | severity `off` or `error` (default `error`); no options |

The former id `stray-artifacts` remains accepted as a config alias for `artifact-structure`.

The configurable options are the commit-message `preset`, the artifact-structure manifest options `govern`, `types` and `forbidden`, the type-escape-hatches option `allowInTypeGuards`, and the pr-body option `commentMarkers`.

`allowInTypeGuards` lets no-runtime-typeof accept `typeof` inside a type guard. The rule is configured flat, as `["warn", {"allowInTypeGuards": true}]`. The nearest enclosing function decides: it must return `x is T` or `asserts x is T`. A closure nested inside a guard is a different function, so `typeof` there is still flagged. The default is `false` because a guard that leans on `typeof` is often the cast it replaces; a per-line exemption was rejected because it scatters the decision across the code instead of stating it once.

Commit preset precedence: explicit config, then `.gitmessage`, then commitlint config, then git history (conventional first, then `scoped`: `[TICKET-1] area: description`, `android, ios: text`), then the `handbook` default.

`house-rules config [--repo <dir>] [--format json]` prints the active values, the source of each, and `change with:` lines. Invalid config exits 2 with the key path and allowed values.

A PreToolUse config guard denies edits to `.house-rules.json` that loosen a rule. Loosening is a human decision; tightening edits pass.

The `house-rules:configure` skill walks an agent through a rejected commit message: read the active config, then rewrite the message or pin the matching preset.

## Commit messages

House-rules checks commit messages in every repo, with or without `.house-rules.json`. The commit-message rule and its preset decide what passes. Every preset forbids a commit body. This overrides any handbook or git-workflow guidance that asks for a body, and the deny reason says so. Two hooks enforce it.

- **Guard.** A PreToolUse Bash hook denies a `git commit` whose message fails, and the deny reason lists each failing line. It reads the message from every `-m` (joined as git joins them), `-F <file>`, `-F -` fed by a heredoc, a here-string or a `<` redirect, and `--amend -m`. It follows `git -C <dir>`, `cd <dir> &&`, chained commands, any wrapper before `git` (`timeout`, `xargs`, `nice`) and a string run by `eval` or `bash -c`. It parses the command with tree-sitter-bash. A commit inside a script file or a string given to another program passes. A commit with no message source opens an editor and passes through, as does a message built from shell expansion, a piped `-F -`, and a `-F` file that does not exist yet. A command or config that cannot be parsed passes; a message that fails the lint is always denied.
- **Git hook.** At SessionStart, house-rules writes `commit-msg` into the repo's hooks dir (`git rev-parse --git-path hooks`, so `core.hooksPath` and linked worktrees resolve to the right place). The hook runs `src/cli/lint-commit-msg.mjs` with bun, or with node when bun is missing. It honours `core.commentChar` and `commit.cleanup` as git would apply them. If neither runtime is on `PATH`, or the plugin path in the hook no longer exists, the hook prints one line and lets the commit through. Each session rewrites the plugin path, so a plugin upgrade keeps the hook working.

In a repo whose `.house-rules.json` sets `"commit-message": "off"`, the installer writes nothing and prints nothing, and it deletes a `commit-msg` hook that carries either marker below. Otherwise it writes the hook only when the file is absent or carries house-rules' marker line (`# HOUSE-RULES-COMMIT-MSG`) or the older `# GROUNDWORK-COMMIT-MSG` marker. It never overwrites another hook. When another hook exists, or `core.hooksPath` points at husky, lefthook or pre-commit, it prints one line and installs nothing. To check commit messages from such a hook, call this line from it:

```sh
house-rules lint-commit-msg "$1"
```

`house-rules lint-commit-msg <file>` exits 1 with the failing lines when the message fails and exits 0 otherwise. To opt a repo out, set `{"rules":{"commit-message":"off"}}` in `.house-rules.json`. The config guard denies that edit from an agent, so only a human can make it. To keep house-rules from installing the git hook, put a `commit-msg` hook of your own in the hooks dir.

## Doc-type manifest (artifact-structure)

The `artifact-structure` rule accepts three options that describe where documents go. They live in the rule's options object: `["error", {...}]`.

- `govern`: array of globs. A new file that matches a glob but no type and no forbidden pattern is reported as outside every doc type path, with the nearest types. Files outside every glob are not reported. `govern` has an effect only when `types` or `forbidden` is also set.
- `types`: object of doc type id to definition. Each definition takes these keys; `tier` and `generates` are required, the others are optional:
  - `tier`: `product`, `working` or `ephemeral`. A label shown by `house-rules structure`.
  - `generates`: the path template for files of this type, for example `doc/decisions/{slug:kebab}.md`. A path matches a type when it equals the template with every placeholder filled.
  - `description`: one line shown by `structure` and in findings.
  - `instruction`: guidance shown by `where`.
  - `template`: inline text (not a file path) that `house-rules new` writes. `{{key}}` body placeholders are filled from the `key=value` arguments; `{{created}}` defaults to today (YYYY-MM-DD); any other missing key is an error. `null` is accepted and writes an empty file.
  - `frontmatter`: a JSON Schema checked against the file's YAML frontmatter (see the keyword subset below).
  - `headings`: array of required headings. `"Context"` matches a heading of any level; `"## Context"` matches only that level. Headings inside code fences are ignored.
  - `headingsWhen`: array of `{property, in, headings}`. The `headings` are required only when the frontmatter `property` has one of the values in `in`. A list-valued property matches when any of its items is in `in`.
- `forbidden`: array of `{pattern, redirect}`. A new file matching `pattern` (a glob: `*` within one segment, `**` across segments, `?` one character) is rejected with the `redirect` text.

Path placeholders in `generates`: `{name}` matches one path segment (no `/`); `{name:kebab}`, `{name:camel}` and `{name:pascal}` also require that case. When a value is rendered (`house-rules new`), it is converted to that case. A repeated name must have the same value everywhere. Other case names are errors.

Frontmatter schema keywords: `type` (`object`, `array`, `string`, `number`, `integer`, `boolean`, `null`, or an array of them), `required`, `properties`, `enum`, `const`, `pattern`, `format` (only `date`, meaning YYYY-MM-DD), `if` with `then`, and `oneOf`. The annotations `$schema`, `description` and `title` are ignored. Any other keyword is reported as unsupported.

Manifest checks run only when the options set `types` or `forbidden`; findings use the configured severity. With neither option, the rule runs only the built-in synonym-directory and root-scratch checks. The old id `stray-artifacts` is the same rule under its former name.

Checks by moment. Manifest checks apply to new files only; a path already in HEAD is not checked. At edit time (PreToolUse on Write) a forbidden pattern or an unmatched governed path is denied; a file that matches a type passes, because a fresh write is a draft. Frontmatter and heading content is checked at Stop (and by `house-rules check`).

Ignore semantics: forbidden patterns and type-matched paths are enforced even when the file is gitignored or excluded. Only an unmatched governed path is exempt when it is ignored.

Complete example:

```json
{
  "$schema": "https://raw.githubusercontent.com/IniZio/groundwork/main/plugins/house-rules/house-rules.schema.json",
  "rules": {
    "commit-message": ["error", {"preset": "conventional"}],
    "comment-density": "error",
    "artifact-structure": ["error", {
      "govern": ["doc/**", "notes/**"],
      "types": {
        "decision": {
          "tier": "product",
          "generates": "doc/decisions/{slug:kebab}.md",
          "description": "An architecture decision record",
          "instruction": "One decision per file; name the slug after the choice.",
          "template": "---\ntitle: {{title}}\nstatus: proposed\ncreated: {{created}}\n---\n\n# {{title}}\n\n## Context\n\n## Decision\n",
          "frontmatter": {
            "type": "object",
            "required": ["title", "status"],
            "properties": {
              "status": {"enum": ["proposed", "accepted", "superseded"]},
              "created": {"type": "string", "format": "date"}
            }
          },
          "headings": ["Context", "Decision"]
        },
        "scratch-note": {
          "tier": "ephemeral",
          "generates": "notes/{slug:kebab}.md",
          "description": "A throwaway working note"
        }
      },
      "forbidden": [
        {"pattern": "docs/**", "redirect": "Documents live under doc/; run `house-rules structure`."}
      ]
    }]
  }
}
```

Commands that read the manifest (all accept `--repo <dir>`):

- `house-rules structure` lists every type as `id (tier): generates — description`, then each `forbidden: pattern → redirect`. With no `types` it prints `artifact-structure: legacy (no types)`.
- `house-rules where <type|text>` with a type id prints `id: generates` and the instruction. With free text (contains whitespace) it prints up to 3 best-matching types. A single word that is not a type id exits 1 and lists the types.
- `house-rules new <type> key=value...` writes a new file from the type's `template` and prints its path, for example `house-rules new decision slug=use-bun title="Use Bun"`. `title` defaults to `name` when only `name` is given. It exits 1 when the target exists or the rendered path does not match the type.

## CLI

```
house-rules check [--all | --base <ref>] [--fix] [--format <text|json>] [--verbose] [<pathspec>...]
house-rules baseline [--all | --base <ref>] [--format <text|json>] [<pathspec>...]
house-rules housekeep [--all | --since <ref>] [--rules <a,b>] [--paths <glob,...>] [--baseline] [--max <n>] [--dry-run] [--diff] [--format <text|json>] [<pathspec>...]
```

**Scope**: pass `--base <ref>` to diff against a commit; `--all` to scan all tracked files. `--all` cannot be combined with `--base` or `--since` (exit 2). Positional arguments are pathspecs that narrow the file set.

**Exit codes** — same meaning for `check`, `check --fix`, and `housekeep`:

| Code | Meaning |
|---|---|
| 0 | No error-severity findings remain (warn findings never change the exit code) |
| 0 | No error-severity findings remain and every language grammar loaded (warn findings never change the exit code) |
| 1 | Error-severity findings remain, or a language grammar did not load and a file was not checked |
| 2 | Usage error, unknown flag, or runtime error |

`--fix` is valid only for the `check` subcommand; using it on another subcommand is a usage error (exit 2).

**Text output**: `check` prints a summary: the count per rule and check, each hint once, the 10 files with most findings, and the total. The full report goes to `.house-rules/check-report.json`, and `check` adds that one file to `.git/info/exclude` (never to `.gitignore`) so the report does not show up as untracked while `.house-rules/baseline.json` stays committed. `--verbose` prints every row.

**JSON output**: `--format json` emits one JSON line to stdout; no scope header is written. Text mode prints the scope header to stderr: `house-rules: base=<ref|all> files=<N>`.

```
{"scope":{"base":"HEAD","mode":"diff","files":1},"findings":[{"ruleId":"comment-density","path":"demo.ts","line":2,"severity":"error","message":"100.0/100 (5 comments in 5 added lines; rows 2, 3, 4, 5, 6)"}],"fixed":[],"manual":[],"summary":{"fixed":0,"manual":0,"findings":1},"coverage":{"notChecked":[],"partiallyChecked":[],"failed":[]}}
```

Shape: `scope.base` is the ref or `"all"`; `scope.mode` is `"diff"` or `"all"`; `scope.files` is a count. `findings`, `fixed`, and `manual` are arrays of `{ruleId, path, line, severity, message}`; `manual` entries also carry `reason`. `summary` mirrors array lengths. `coverage` is `{notChecked, partiallyChecked, failed}`: `notChecked` lists source files whose language no enabled rule covers, `partiallyChecked` holds `{path, rows}` entries where `rows` are the 1-based rows that did not parse, and `failed` holds `{path, language, reason}` entries for files whose grammar did not load.

**Housekeep options**: `--dry-run` runs the fix in memory — no files written, no ledger entries appended. `--diff` (text mode) prints a unified diff of what would change. `--baseline` targets entries in `.house-rules/baseline.json`; after a real (non-dry-run) run, fixed entries are pruned from the baseline. `--max <n>` caps the number of fixes applied; findings beyond the cap appear in the manual-fix list with reason `--max limit reached`. The manual-fix list groups its lines under a `<reason> (<count>):` heading.

## Baseline

`.house-rules/baseline.json` records known violations at a point in time. `house-rules check` subtracts baseline entries so that violations at or below baseline are not errors. Run `house-rules baseline` to ratchet the baseline to current state. Use this to introduce enforcement to an existing codebase without blocking on pre-existing violations.

## Keep policy

When trimming a file to meet the density cap, comment groups are sorted shortest-first (fewest rows; ties broken by source order). The density trim drops the longest kept group first until the file is within budget.

## Divider and spacer exemptions

Dividers and spacers are exempt from the comment count and do not count toward density.

- **Divider**: a comment whose entire stripped content is either 2+ box-drawing characters (U+2500–U+257F, i.e. `─` through `╿`) or 4+ of `-=#*~_`. Exempt reason: `divider`.
- **Spacer**: a `//` comment with no content after stripping. Exempt reason: `spacer`.

A `/* */` block is exempt only if every non-blank inner line is individually exempt. Dividers and spacers on added rows are removed together with the comment group they frame, or when left orphaned next to a removal; pre-existing ones stay.

## Lint-tool marker exemptions

Lint-tool markers and toolchain directives are recognised only in the language that uses them: TypeScript/JavaScript (`eslint-disable`/`enable`, `prettier-ignore`, `biome-ignore`, `/// <reference`), Python (`noqa`, `type: ignore`, `pylint:`, `pyright:`, `nosec`, `pragma:`, `fmt: off`/`on`/`skip`, `isort: skip`/`skip_file`/`off`/`on`, `mypy:`, `flake8: noqa`, `ruff: noqa`, `pyre-ignore`/`fixme`/`strict`, and PEP 263 encoding declarations on lines 1–2 only such as `# coding=utf-8` or `# -*- coding: utf-8 -*-`), Bash (`shellcheck`, vim/emacs modelines such as `# vim:` or `# -*- ... -*-`), YAML (`yaml-language-server:`, `yamllint disable`/`enable`, `prettier-ignore`, `renovate:`), TOML (`#:schema`), Dockerfile (`syntax=`, `escape=`, `check=`, `hadolint ignore`/`shell`/`global`, `checkov:skip=`), SQL (`migrate:up`/`down` for dbmate, `+goose` directives, sqlc `name: ... :one`/`:many`/`:exec` and the like, `+`-prefixed optimizer hints), Rust (`SAFETY:`, `@generated`), Make (vim/emacs modelines), Kotlin (`noinspection`, `editor-fold`, `language=`, `spotless:off`/`on`, `ktlint-disable`/`enable`), Swift (`swift-tools-version:`, `swiftlint:disable`/`enable`, `swift-format-ignore`, `swiftformat:disable`/`enable`/`options`/`sort`, `periphery:ignore`, `sourcery:`, `MARK:`), and Java (`NOSONAR`, `NOPMD`, `CHECKSTYLE:OFF`/`ON`, `@formatter:off`/`on`, `noinspection`, `$NON-NLS-n$`, `spotless:off`/`on`, `CPD-OFF`/`ON`, `deepcode ignore`, `nosemgrep`, `falls through`). A marker from another toolchain — for example `// noqa` in Go or Rust, or `// eslint-disable-next-line` in Rust — is ordinary prose and counts toward density. In-language markers are directive comments and are never removed by the autofix.

Annotation tags (`@…`, matching `/^@\w/`) are exempt in every language, the same as dividers, URLs, note markers, spacers, and regions — they are a comment-density policy exemption, not a TypeScript-specific one. Assigning `pragma:` to Python (coverage.py's `# pragma: no cover`) is deliberate; `// pragma:` in TypeScript is therefore counted.

## Enforcement scope — comment-density

**comment-density guard** (PreToolUse Write/Edit/MultiEdit) — emits `updatedInput` + `additionalContext`; never emits `permissionDecision` (Claude Code runs its normal permission check on the rewritten input).

**comment-density gate** (Stop, SubagentStop) — emits `decision: "block"` + `reason`; or `continue: true`; auto-trims every language in the Supported languages table before the block decision. 4-attempt bound: gate tracks consecutive blocks per session and agent in `os.tmpdir()/house-rules-comment-density/`. Attempts 1–3: block naming over-limit files. Attempt 4: allow with a stderr warning. A changed set of violating files resets the counter. SubagentStop and Stop have independent counters (keyed by agent_id vs "main").

TypeScript/JavaScript covers `.ts`, `.mts`, `.cts`, `.tsx`, `.jsx`, `.js`, `.mjs`, `.cjs` — one `typescript` language parsed with two grammars (see Grammar variants below).

When the gate auto-trims a file, the next Read/Edit/Write of that file emits a one-time note giving a count of the removed comments. A "file changed since last Read" message on a file you were editing is expected if the gate ran autofix at turn end — it is not another agent; re-read the file before editing and do not re-add the removed comments (a comment that must stay should explain a non-obvious why). On Stop, files being actively edited by still-running background subagents are left alone.

**Go autofix** — removes comments as text; spacing at comment-removal join points (` ,`, ` )`, `{ }`) is repaired natively; string literals are never touched. No gofmt is run. Aligned trailing-comment columns are left to your formatter. Protected Go comments (never removed): `//go:*` pragmas, `// +build`, `//export`, `//line` and `/*line` directives, `//nolint`, `//lint:ignore`/`file-ignore`, `// +marker:` (e.g. kubebuilder), everything before the `package` clause (license, SPDX, `Code generated ... DO NOT EDIT.`), the whole comment group (any mix of `//` and `/* */`) directly above `import "C"` (top-level or grouped import spec), `// Output:`/`// Unordered output:`/`/* Output: */` blocks inside Example funcs, go/doc `MARKER(uid)` notes with continuations, and doc comments on declarations including interface methods and embedded interface elements.

**Supported languages** — all languages house-rules can parse are listed below.

<!-- languages:start -->
| Language | Detected by | Grammar source |
|---|---|---|
| bash | `.sh`, `.bash`; shebang: `bash`, `bsh`, `sh`, `zsh` | vendored from `tree-sitter-bash` |
| yaml | `.yml`, `.yaml` | vendored from `@tree-sitter-grammars/tree-sitter-yaml` |
| typescript | `.ts`, `.mts`, `.cts`, `.tsx`, `.jsx`, `.js`, `.mjs`, `.cjs` | vendored from `tree-sitter-typescript` |
| python | `.py`, `.pyi`; shebang: `python`, `python2`, `python3` | vendored from `tree-sitter-python` |
| dockerfile | `.dockerfile`; basenames: `Dockerfile`, `Containerfile`; prefixes: `Dockerfile.`, `Containerfile.` | built from source by `scripts/build-dockerfile-grammar.sh` |
| go | `.go` | vendored from `tree-sitter-go` |
| rust | `.rs` | vendored from `tree-sitter-rust` |
| sql | `.sql` | built from source by `scripts/build-sql-grammar.sh` |
| make | `.mk`; basenames: `Makefile`, `GNUmakefile`, `makefile` | vendored from `tree-sitter-make` |
| toml | `.toml` | vendored from `@tree-sitter-grammars/tree-sitter-toml` |
| kotlin | `.kt`, `.kts` | vendored from `@tree-sitter-grammars/tree-sitter-kotlin` |
| swift | `.swift` | built from source by `scripts/build-swift-grammar.sh` |
| java | `.java` | vendored from `tree-sitter-java` |

Files in other languages are not measured.
<!-- languages:end -->

**No opt-out**: no config knob or environment variable disables comment-density enforcement in an interactive session. The Stop/SubagentStop gate does not run for SDK-launched sessions (`CLAUDE_CODE_ENTRYPOINT` set to `sdk-py` or `sdk-js`), so embedded agents are not blocked; the edit guard and config guard still run there.

## Adding a language

Adding a language requires three steps, one optional step, and two reference sections below (grammar variants and promoting autofix to stable).

**1. One language adapter in `src/hooks/languages/registry.ts`.**

Add an entry to the `ADAPTERS` object. The adapter must set:

- `id` — a short lowercase identifier (e.g. `"rust"`).
- `detect` — at least one of `extensions`, `basenames`, `basenamePrefixes`, or `shebangInterpreters` (shebang is checked only when the file has no extension).
- `grammar` — the wasm filename under `src/hooks/grammars/` plus either:
  - `vendor: { package, file }` — copy the wasm from the npm package by running `bun scripts/vendor-grammars.ts`; the script writes the wasm and records the provenance in `src/hooks/grammars/SOURCES.json`.
  - `build` — plugin-relative path to a build script (e.g. `"scripts/build-dockerfile-grammar.sh"`); place a `<wasm-stem>.source.json` beside the wasm recording its `sha256` and `bytes`.

**ABI trap**: never use `tree-sitter-wasms` to source wasm files — its scanner grammars crash at runtime (ABI mismatch). Use each grammar's own npm package (e.g. `tree-sitter-rust`, `@tree-sitter-grammars/tree-sitter-toml`).

Optionally add:

- `isCommentNodeType` — a predicate on tree-sitter node type names; omit to accept any type containing `"comment"`.
- `classifyComments` — a classifier that sets `kind`, `directive`, `header`, and `group` on each comment; omit to use the default (shebang → directive, `/**` → doc, adjacent whole-line comments form a group).

**2. One conformance fixture `test/fixtures/languages/<id>.<ext>`.**

The fixture is real-world source content with exactly one line matching the pattern:

```
conformance: comments=N directive=N doc=N groups=N
```

written inside a normal comment of the language (e.g. `# conformance: ...` for Bash). Also include a `source: <provenance path/URL/commit>` line. Count all comments — including the header and source lines — by hand to fill in the numbers. `languageForPath(<fixture-path>, <first-line>)` must return the language id.

The conformance suite (`test/languages/conformance.test.ts`) fails until this fixture exists.

Also add a strip-safety fixture at `test/fixtures/strip-safety/<id>.<ext>` (the format is described in step 6.1). The parity check `parity: language "<id>" has a strip-safety fixture` (in `test/languages/strip-safety.test.ts`) requires one for every registered language, not only for stable ones — the suite fails at registration time if the fixture is absent.

**3. Update the README languages table.**

Add the language's row to the section between `<!-- languages:start -->` and `<!-- languages:end -->` in this file (the check does not rewrite it), then run `bun test test/languages/readme-languages.test.ts` to confirm the table matches the registry. The test names any missing or extra language ids.

Also re-run `bun plugins/house-rules/scripts/gen-rule-readmes.ts` (no flags) to regenerate `rules/comment-density/README.md`. The generated README's language list is derived from the registry (`LANGUAGES`), so `gen-rule-readmes --check` (the `rules-fresh` test) fails if the on-disk README is stale.

**4. (Optional) A rule language hook.**

If a rule needs language-specific behaviour (e.g. a protected-comment list), add a branch inside that rule's code and list the new language in the rule's `languages` array. This is a rule language hook — owned by the rule, not the language adapter.

**5. Grammar variants (multi-grammar languages).**

A language that needs more than one grammar declares `grammarVariants` (each variant has `extensions` + `grammar`) and `defaultGrammarVariant` in its adapter. `grammarVariantForPath` picks the variant from the file extension. For a language with variants, `grammarFor(lang)` with no variant throws — "has grammar variants; bind the file path with parserForPath" — so bind the file path with `parserForPath` (`src/hooks/languages/parse.ts`) instead. `grammarsOf(lang)` lists every grammar, and the vendoring and strip-safety suites iterate it. Example: `typescript` uses `tree-sitter-typescript.wasm` (default `ts`) and `tree-sitter-tsx.wasm` (`jsx`: `.tsx`, `.jsx`, `.js`, `.mjs`, `.cjs`).

**6. Promote a language's autofix from preview to stable.**

1. Add one strip-safety fixture per grammar at `test/fixtures/strip-safety/<id>.<ext>`, with a `strip-safety: removed=N` header. It must contain over-budget comments plus that language's directives.
2. Run `bun test test/languages/strip-safety.test.ts`. All four checks (a parse, b code preserved, c directives/doc kept, d removed count) pass, and no preview todo remains for the language.
3. Classify the language's directives in its adapter (`classifyComments`) or `src/hooks/languages/tool-markers.ts`. Fix the classifier. Do not shape the fixture to fit it.
4. Add a `COMMENT_DENSITY_LANGUAGE_HOOKS` entry in `rules/comment-density/languages.ts` with `stability: "stable"`, plus `removalGrouping` / `repairAfterStrip` if needed.
5. Add a deployed-path e2e `test/deployed/<id>-autofix.by-path.test.ts` that spawns the hook by path (see `js-autofix.by-path.test.ts`).
6. Update the autofix-language text surfaces in `plugins/house-rules/README.md`: the Rules table comment-density row, the Enforcement scope gate paragraph and the TypeScript/JavaScript coverage sentence.
