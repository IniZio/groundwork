# Human-facing prose

Applies to PR bodies, `doc/`, READMEs and commit messages. Write from the reviewer's view of the repo at the PR base, never from the dev journal.

The house-rules `pr-body` rule enforces the sentence, link and heading rules below, plus the headings, the file links and the word limits. In a repo that enables it, `gh pr create`, `gh pr edit`, `gh api` PR writes and top-level PR comments are denied until the body passes, behind a wrapper such as `timeout` too. Run `bun <house-rules>/src/cli/main.ts prose <file> --pr` on a draft before you open the PR.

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
- State decisions only. Rejected alternatives go in `## Tradeoffs` only when a reviewer would ask.
- Never report baseline checks (`make lint`, `cargo test`, `bun test`, typecheck, "tests pass"). CI shows them. Proof names only what CI does not show, such as a live run and what it showed.
- Show flows and state machines as diagrams.
- `doc/` describes current code in the present tense. No per-change folders.

## One place for the PR's story

The PR body is the only place for proof and updates. After a live check, a fix round or a rebase, edit the body with `gh pr edit --body-file`. Never post a top-level PR comment. Reply in a review thread only to answer that thread.

## Show the proof

When a reviewer would judge a result by looking at it, show the result. A sentence that describes it is not enough. This covers UI changes, generated output, and any sample or throwaway run the claim rests on.

- Image or video (png, jpg, gif, webp, svg, mp4, mov, webm): reference it in the `<details>` block under the bullet it proves as `![what it shows](./file.png)` and pass `--attach ./file.png` to `gh pr create` or `gh pr edit`. gh 2.99 or newer uploads it and rewrites the reference. Run gh from the folder the reference is relative to. Otherwise the local reference stays broken and the image lands at the end of the body.
- Short text output, such as a diff or a log excerpt: put it in a `<details>` block under its bullet.
- Interactive output, such as a Storybook or an HTML report: attach a screenshot or a video of it. Add a hosted link only if a reviewer can open it, and check that first. Agent artifact pages start private.
- Before a later `--body-file` edit, start from `gh pr view --json body`. An old local draft silently removes the images and gh still exits 0.

## Links

- Every file reference is a markdown link with the filename as label, pointing to a commit-pinned blob permalink. A `diff` link into the PR's files view follows it.
- The diff link needs the PR number. Open the PR, then print both links with `bun <newman-mode>/scripts/pr-links.ts <pr> <path>[:line] ...` and edit the body. Set `GH_REPO=<owner>/<repo>` outside the checkout.
- Never a bare `path:line`, `path@sha:line` or backticked path.
- Re-pin permalinks after every rebase.

## PR body shape

Use `##` headings in this order. This overrides pstack's Opening a PR playbook. Drop an empty one, except `Why` and `What changed`, which are always present. There is no `Scope` or `Verification` section.

1. `## Why`. The problem and the approach, in 1-3 short sentences.
2. `## What changed`. 1-3 bullets, the most interesting change first.
3. `## Tradeoffs`. Only rejected alternatives a reviewer would ask about.
4. `## Blast Radius`. Who or what it touches, and why that is safe or risky.
5. `## Review tier`. Must, should, optional or skip, with the merge order.

### What changed

A reviewer reads this section instead of the diff for the first pass. Each bullet is one change a reviewer should judge.

- Open with the file link and the diff link, then one sentence on the behaviour change.
- Under the bullet, a fenced block shows the interface as pseudo-code, before and after. Show signatures, types, CLI flags, config keys, routes or a state change. Never paste the body of a function.
- Order bullets by what deserves review, such as a new contract, a changed default or a risky branch. Fold renames, moved tests and mechanical edits into one last bullet, or leave them out.
- Proof for a change sits in a `<details>` block under its bullet.

````markdown
- [`tunnel.go`](https://github.com/o/r/blob/<sha>/internal/proxy/tunnel.go) · [diff](https://github.com/o/r/pull/7/files#diff-<hash>). Only a refused tunnel gets the reporting wrapper.

  ```go
  - func wrap(c net.Conn) net.Conn
  + func wrapRefused(c net.Conn, handshake time.Duration) net.Conn
  ```
````

The body holds at most 200 words. Headings count. A code span counts as one word and a link counts by its label. Fenced code, images and `<details>` blocks do not count, so the pseudo-code and the proof are free.

Review the finished body with a fresh subagent that gets only the body, not your plans. Apply its cuts.
