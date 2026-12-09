# Human-facing prose

Applies to PR bodies, `doc/`, READMEs and commit messages. Write from the reviewer's view of the repo at the PR base, never from the dev journal.

The house-rules `pr-body` rule enforces the sentence, link and heading rules below. It also checks the headings, the file links, the evidence under `## Verification` and the word limits. In a repo that enables it, `gh pr create`, `gh pr edit`, `gh api` PR writes and top-level PR comments are denied until the body passes, behind a wrapper such as `timeout` too. Run `bun <house-rules>/src/cli/main.ts prose <file> --pr` on a draft before you open the PR.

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

A reviewer reads this section instead of the diff for the first pass. Each bullet is one change a reviewer should judge.

- Open with the file link and the diff link, then one sentence on the behaviour change.
- Under the bullet, a fenced block shows the surface that changed, before and after. Pick the view from the table below. Never paste the body of a function.
- Generate the block where a command can print the surface. Run the same command at the merge base and at the head, then keep only the lines that differ. A block written from memory shows what you meant to change, not what changed.
- Order bullets by what deserves review, such as a new contract, a changed default or a risky branch. Fold renames, moved tests and mechanical edits into one last bullet, or leave them out.
- Proof goes in `## Verification`, not here.
- When the change adds, removes or reroutes a relation between parts, open the section with a picture. See Illustrate the change.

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

#### Illustrate the change

A fenced block shows one surface. A picture shows how the changed parts relate, so a reviewer sees the shape before the details. Draw it with the `projections` CLI and put it above the bullets. Attach it like any other image. Images are free under the word limit.

| What changed | Draw it with |
| --- | --- |
| A surface an extractor reads, such as an OpenAPI file, a database schema, routes or CI jobs | `projections compare` |
| Calls or data flow between parts | `scripts/pr-diagram.ts` |
| `projections` 0.4.x is missing | A `mermaid` fence |
| One part, and its relations stayed the same | Nothing. The before and after block is enough |

**From an extractor.** `projections extractor list` names them and `projections extractor view <name>` prints a definition. If the repository has none for this surface, save it as `.projections/<id>.json`, list `.projections/` in `.git/info/exclude`, and run:

```bash
projections compare <base>..<head> -p <id> --definition-revision working-tree --png change.png --scale 2
```

- Use the PR's base commit, `gh pr view <pr> --json baseRefOid`. After a rebase merge, `<merge>^1` holds all but the last commit, so the picture misses most of the PR.
- `No changes` on a real diff means the wrong range or the wrong view. It proves nothing. `go-public-api`, for one, skips `internal/` packages.
- A `note:` that the image cuts content off means a reviewer sees part of the change. Narrow it with `--entity <id>`.
- `--trust` runs the repository's own code. Pass it only for a repository you would build anyway.

**From your own description.** Write the boxes and arrows in one file, then run `bun <newman-mode>/scripts/pr-diagram.ts change.json change.png --base <base>`.

```json
{
  "title": "Pictures in the PR comment",
  "boxes": [
    { "id": "post", "in": "answer", "kind": "function", "label": "Service.post", "change": "modified",
      "lines": { "does": ["put(section)", "pictures() then put(section)"] } },
    { "id": "pictures", "in": "answer", "kind": "function", "label": "pictures(task) map[path]url", "change": "added" }
  ],
  "arrows": [
    { "from": "post", "to": "pictures", "kind": "calls", "change": "added", "at": "internal/answer/service.go:137" }
  ]
}
```

- Every arrow needs `at`, the line that makes the relation. The script refuses a `calls` arrow whose line does not name the target, and prints every line it read. Read that list: for other kinds only you can tell whether the line fits.
- A modified box shows each `lines` entry struck through, then new. An added box shows only its label, so put the signature there.
- Draw the changed parts and only the neighbours they touch, about 10 boxes at most. A larger set collapses into one box that says how many.

**Either way**

- Open the image before you attach it, and open the PR page after.
- Say in words what the picture shows, since colour alone fails some readers.
- Never publish a picture of a private repository outside the PR without the user's yes.
- To install, ask the user first. Download `gh-projections-<os>-<arch>` from the v0.4.0 release of `githubnext/projections`, check it with `gh attestation verify <file> -R githubnext/projections`, and save it as `projections` on the PATH.

**Mermaid fallback.** Write the pseudo-code inside the box. Added is a green box and a thick `==>` arrow, changed is an amber box with `before` and `after` lines, and removed is a dotted `-.->` arrow labelled `gone`.

````markdown
```mermaid
flowchart LR
  summary["summary.go<br/>before: strips pictures<br/>after: keeps the result's own"]:::changed
  store["pictures.go<br/>store(files): commit"]:::added
  summary ==>|"new: picture files"| store

  classDef added fill:#dafbe1,stroke:#1a7f37,color:#1f2328
  classDef changed fill:#fff8c5,stroke:#9a6700,color:#1f2328
```
````

### Verification

A reviewer judges the result here without running anything. Each bullet is one run.

- Say what you did as a user or caller, then what you saw. Name the environment, such as a local stack, a pilot project or nightly.
- Put the evidence under the bullet. That is a screenshot or video, the output in a fence, or a link to a run the reviewer can open. The rule denies a bullet without one. A link to source code is not evidence.
- For a fix, show the failure on the base and the same steps passing on the head. For a UI change, show the before and after pair.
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
