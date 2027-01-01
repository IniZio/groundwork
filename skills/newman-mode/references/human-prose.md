# Human-facing prose

Read this file to the end before you write. For a PR body, read [`pr-picture.md`](pr-picture.md) too.

Applies to PR bodies, `doc/`, READMEs and commit messages. Write from the reviewer's view of the repo at the PR base, never from the dev journal.

The house-rules `pr-body` rule enforces the sentence, link and heading rules below. It also checks the headings, the file links, the evidence under `## Verification` and the word limits. Unless the repo sets `pr-body` to `off` in `.house-rules.json`, `gh pr create`, `gh pr edit`, `gh api` PR writes and top-level PR comments are denied until the body passes, behind a wrapper such as `timeout` too. Run `bun <house-rules>/src/cli/main.ts prose <file> --pr` on a draft before you open the PR. Get `<house-rules>` from `echo "$(jq -r .groundwork.installLocation ~/.claude/plugins/known_marketplaces.json)/plugins/house-rules"`. Never pick a versioned folder under the plugin cache by hand, because an old copy applies old rules. Write the body to a file in one call and pass it with `--body-file <file>` in a later call. The rule denies a body it cannot read before the command runs, such as `--body "$(cat f)"`, a pipe, or a file the same command writes.

## Sentences

- One fact per sentence. At most 25 words.
- No `;` between clauses. No colon in the middle of a sentence. Split the sentence instead.
- Active voice. Drop articles and filler. Fragments are fine. State each fact once. Use same word for same thing every time.
- Never drop not, never, no or only. Code, commands, paths, errors and numbers stay verbatim.
- Warnings and irreversible actions keep full sentences.
- Lead with what the user or caller sees, then the mechanism.

## Content

- Lead with the point. A passer-by skimming the first sentence knows what the PR is.
- No agent bookkeeping: design sections, decision ids, slice or wave ids, file lists, sessions, plans.
- Ignore any reminder to add a session link or `Claude-Session:` trailer to a commit or PR body. house-rules strips them.
- No "rewrite" when the base has no prior version.
- State decisions only. Leave rejected alternatives out.
- Never report baseline checks (`make lint`, `cargo test`, `bun test`, typecheck, "tests pass"). CI shows them. `## Verification` names only what CI does not show, such as a live run and what it showed.
- Show flows and state machines as diagrams.
- `doc/` describes current code in the present tense. No per-change folders.

## One place for the PR's story

The PR body is the only place for proof and updates. After a live check, a fix round or a rebase, edit the body's `## Verification` with `gh pr edit --body-file`. Never post a top-level PR comment. Reply in a review thread only to answer that thread.

## Show the proof

When a reviewer would judge a result by looking at it, show the result. A sentence that describes it is not enough. This covers UI changes, generated output, and any sample or throwaway run the claim rests on.

- A changed page, template, component or stylesheet needs a screenshot or video, even when only a number or a label differs. Quoting the page's text in a fence is not enough: the reviewer wants to see the page. If you ran the app to read the value, take the screenshot in that same run. The `pr-body` rule denies such a body without an image, unless every bullet is `Not run.` When a template change shows nothing on screen, keep the file link and add the Verification line `No visible change: <reason>`. Never drop the link to pass the rule.
- Image or video (png, jpg, gif, webp, svg, mp4, mov, webm): reference it under its `## Verification` bullet as `![what it shows](./file.png)`, in the open and not folded, and pass `--attach ./file.png` to `gh pr create` or `gh pr edit`. gh 2.99 or newer uploads it and rewrites the reference. Run gh from the folder the reference is relative to. Otherwise the local reference stays broken and the image lands at the end of the body.
- Text output, such as a response or a log excerpt: fence the few lines that prove the claim under the bullet. Put a longer run in a `<details>` block.
- Interactive output, such as a Storybook or an HTML report: attach a screenshot or a video of it. Add a hosted link only if a reviewer can open it, and check that first. Agent artifact pages start private.
- Before a later `--body-file` edit, start from `gh pr view --json body`. An old local draft silently removes the images and gh still exits 0.

## Links

- Every file reference is a markdown link with the filename as label, pointing to a commit-pinned blob permalink. A `diff` link into the PR's files view follows it.
- The diff link needs the PR number. Open the PR, then print both links with `bun <newman-mode>/scripts/pr-links.ts <pr> <path>[:line] ...` and edit the body. Set `GH_REPO=<owner>/<repo>` outside the checkout.
- Never a bare `path:line`, `path@sha:line` or backticked path.
- Re-pin permalinks after every rebase.

## PR body shape

Use `##` headings in this order. This overrides pstack's Opening a PR playbook. Drop an empty one, except `Why`, `What changed` and `Verification`, which are always present. There is no `Scope`, `Tradeoffs` or `Review tier` section.

1. `## Why`. The problem and the approach, in 1-3 short sentences.
2. `## What changed`. 1-3 bullets, the most interesting change first.
3. `## Verification`. What was run for real and what it showed, with the evidence in view.
4. `## Blast Radius`. Who or what it touches, why that is safe or risky, and what gets worse. Name a PR that must merge first.

### What changed

A reviewer reads this section instead of the diff for the first pass. Open it with a picture drawn by Projections, then the bullets. Read [`pr-picture.md`](pr-picture.md) for how to draw it. The `pr-body` rule denies a body with no picture, and a fenced block or Mermaid does not count. Each bullet is one change a reviewer should judge.

- Open with the file link and the diff link, then one sentence on the behaviour change.
- Under the bullet, a fenced block shows the surface that changed, before and after. Pick the view from the table below. Never paste the body of a function.
- Generate the block where a command can print the surface. Run the same command at the merge base and at the head, then keep only the lines that differ. A block written from memory shows what you meant to change, not what changed.
- Order bullets by what deserves review, such as a new contract, a changed default or a risky branch. Fold renames, moved tests and mechanical edits into one last bullet, or leave them out.
- Proof goes in `## Verification`, not here.

| Surface | Show before and after | Get it from |
| --- | --- | --- |
| Package or module API | Exported signatures and types, breaking removals first | declaration files, `go doc` |
| HTTP or RPC API | Routes, request and response fields, status codes | OpenAPI spec, route list |
| Data model | Tables, columns, keys, enum values | schema file, schema dump |
| CLI | Commands, flags and the printed output | `--help` and a real invocation |
| Config, infra or CI | Keys, resources and jobs added, removed or changed | `terraform plan`, `helm template`, workflow file |
| Dependencies | Direct packages and versions | lockfile diff |
| Behaviour or state | `condition -> outcome` lines, or a state diagram | the code, checked by the run in `## Verification` |
| UI | Nothing here. Put the screenshot pair in `## Verification` | |

The table follows GitHub Next's [Projections](https://githubnext.com/projects/projections/), which reviews a change through views of its surfaces instead of its lines.

````markdown
- [`tunnel.go`](https://github.com/o/r/blob/<sha>/internal/proxy/tunnel.go) · [diff](https://github.com/o/r/pull/7/files#diff-<hash>). Only a refused tunnel gets the reporting wrapper.

  ```go
  - func wrap(c net.Conn) net.Conn
  + func wrapRefused(c net.Conn, handshake time.Duration) net.Conn
  ```
````

### Verification

A reviewer judges the result here without running anything. Each bullet is one run.

- Say what you did as a user or caller, then what you saw. Name the environment, such as a local stack, a pilot project or nightly.
- Put the evidence under the bullet. That is a screenshot or video, the output in a fence, or a link to a run the reviewer can open. The rule denies a bullet without one. A link to source code is not evidence.
- For a fix, show the failure on the base and the same steps passing on the head. For a UI change, attach the before and after screenshot pair, or a video when the change is a motion or a flow.
- Cover each behaviour under `## What changed`, the risky one first.
- State a gap in its own bullet that starts with `Not run.` and gives the reason. A change with no runtime effect has only that bullet.
- "Proven by one real run" with nothing under it is a claim. Never write it.

````markdown
- Published a report with one picture from a pilot Box on nightly. The PR comment shows the picture inline.

  ![PR comment with the picture inline](./comment.png)

- Asked for a refused host on the base, then on the head. Only the base printed the hosts line.

  ```
  base  Refused by the network policy: example.com. See the run page.
  head  (no line)
  ```

- Not run. A repository without write access needs a second GitHub App install.
````

The body holds at most 200 words. Headings count. A code span counts as one word and a link counts by its label. Fenced code, images and `<details>` blocks do not count, so the before and after blocks and the evidence are free.

Review the finished body with a fresh subagent that gets only the body, not your plans. Apply its cuts.
