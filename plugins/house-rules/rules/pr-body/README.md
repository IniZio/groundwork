<!-- This file is generated. Do not edit manually. -->

# pr-body

Keeps PR bodies and doc pages readable. On by default; opt out with {"rules":{"pr-body":"off"}} in .house-rules.json. The only option is commentMarkers. Flags a sentence over 25 words, a semicolon or mid-sentence colon that joins clauses, a bare path:line or backticked path outside a link label, a github.com /blob/ link whose ref is not a commit sha, and, in a PR body, a sentence that reports a baseline command (make lint, cargo test, bun test, tsc and similar) as passing, because CI already shows it. A PR body must also have the Why, What changed and Verification headings and may use only the headings Why, What changed, Verification and Blast Radius. Why holds 1-3 sentences and What changed holds 1-3 bullets, counting each list item once whether nested or not. Every top-level What changed bullet needs a markdown link to a github.com /blob/<commit-sha>/ file; nested bullets and fenced code under it need none. What changed also needs a picture, which is a diagram of how the changed parts relate, given as an image or an img or video tag anywhere in the section; it is not a screenshot, so a change with no screen needs one too, and a fenced block or Mermaid is not a picture. A <!-- no picture: <reason> --> comment replaces it only when the section links at most one distinct commit-pinned file, or for any number of files when the reason is exactly projections could not be fetched. Every top-level Verification bullet needs evidence, which is an image, a non-empty fenced block, an img or video tag, or a link or URL that is not a github.com /blob/ or /tree/ source link (a /blob/ link with ?raw=true is an image), anywhere under it including inside a details block, or it must start with Not run followed by the reason. When What changed links a UI source file (jsp, jspf, tsx, jsx, vue, svelte, astro, htm, html, css, scss, sass, less, erb, ejs, hbs, twig, cshtml, templ or blade.php, except test, spec and stories files), Verification also needs an image, an img or video tag, or a /blob/ link with ?raw=true outside fences, unless every top-level bullet is a Not run with a reason. A Verification line that starts with No visible change: and gives a reason of at least 4 words also satisfies this, unless What changed links a style file (css, scss, sass, less, styl, or a path segment named styles or theme) or Verification also holds an image or video. The check sees only the PR body, so a stylesheet changed in the diff but not linked is not seen. A PR body holds at most 200 words of rendered prose, where fenced code, images, link URLs and <details> blocks do not count. A failing `gh pr create|edit` or `gh api` PATCH or POST to repos/<o>/<r>/pulls[/<n>] is denied. A body the hook cannot read before the command runs is denied too, with no prose finding. That is a value, path or unquoted heredoc with an expansion, a missing file, a pipe or other stdin that is not a heredoc, a file the same command writes first, or an --input payload that is not readable JSON, even when that payload might hold no body. Write the body to a file in an earlier call and pass --body-file <file>. Also denied is a top-level PR comment (`gh pr comment`, or a `gh api` POST to repos/<o>/<r>/issues/<n>/comments), because proof and updates belong in the PR body. A comment whose body starts with <!-- marker is allowed for a marker listed in the commentMarkers option or in the comma-separated HOUSE_RULES_PR_COMMENT_MARKERS env of the Claude process. Each is seen through a wrapper such as timeout, xargs or bash -c. If this bun has no Bun.markdown the prose check is skipped with a notice; a doc write under doc/, docs/ or README.md gets an advisory.

> Not in policy.

**Edit-time check**: no | **Languages**: none

## Allowed

### a What changed section that says why it has no picture

```
## Why

One fact.

## What changed

<!-- no picture: one function changed and its callers stayed the same -->

- Edits [`a.ts`](https://github.com/o/r/blob/6406f6368908bd787d57cfaeaf95635c97149ae0/a.ts#L1).

## Verification

- ![the run](https://example.com/run.png)
```

### a UI file proved with a screenshot

```
## Why

One fact.

## What changed

![how the parts relate](https://example.com/change.png)

- Edits [`page.tsx`](https://github.com/o/r/blob/6406f6368908bd787d57cfaeaf95635c97149ae0/web/page.tsx#L1).

## Verification

- ![the run](https://example.com/run.png)
```

### a UI file whose change shows nothing on screen, with a No visible change line under Verification

```
## Why

One fact.

## What changed

![how the parts relate](https://example.com/change.png)

- Edits [`inbox.templ`](https://github.com/o/r/blob/6406f6368908bd787d57cfaeaf95635c97149ae0/internal/web/inbox.templ#L1).

## Verification

- Ran the handler tests.

  ```
  ok 12 tests
  ```
- No visible change: only the sse-connect stream URL changed, the markup is the same.
```

### short sentences with one fact each

```
## Why

The client printed no output. Users saw only progress lines.

## What changed

![how the parts relate](https://example.com/change.png)

- Edits [`a.ts`](https://github.com/o/r/blob/6406f6368908bd787d57cfaeaf95635c97149ae0/a.ts#L1).

## Verification

- ![the run](https://example.com/run.png)
```

### a colon that ends a line before a list

```
## Why

Two things changed:

- The log is followed.
- The frame is new.

## What changed

![how the parts relate](https://example.com/change.png)

- Edits [`a.ts`](https://github.com/o/r/blob/6406f6368908bd787d57cfaeaf95635c97149ae0/a.ts#L1).

## Verification

- ![the run](https://example.com/run.png)
```

### a path inside a link label that points at a commit sha

```
## Why

See [`client.rs`](https://github.com/o/r/blob/6406f6368908bd787d57cfaeaf95635c97149ae0/client.rs#L1) for the loop.

## What changed

![how the parts relate](https://example.com/change.png)

- Edits [`a.ts`](https://github.com/o/r/blob/6406f6368908bd787d57cfaeaf95635c97149ae0/a.ts#L1).

## Verification

- ![the run](https://example.com/run.png)
```

### a What changed bullet with a blob link, a diff link and fenced pseudo-code

```
## Why

One fact.

## What changed

![how the parts relate](https://example.com/change.png)

- Adds [`a.ts`](https://github.com/o/r/blob/6406f6368908bd787d57cfaeaf95635c97149ae0/a.ts#L1) ([diff](https://github.com/o/r/pull/1/files#diff-abc)).

  ```ts
  retry(call: Call, max: number): Result  // was: retry(call: Call)
  ```
  - Nested note with no link.

## Verification

- ![the run](https://example.com/run.png)
```

### a Verification bullet with fenced output

```
## Why

One fact.

## What changed

![how the parts relate](https://example.com/change.png)

- Edits [`a.ts`](https://github.com/o/r/blob/6406f6368908bd787d57cfaeaf95635c97149ae0/a.ts#L1).

## Verification

- Output of the run.

  ```
  ok 3 tests
  ```
```

### a Verification bullet that links the run

```
## Why

One fact.

## What changed

![how the parts relate](https://example.com/change.png)

- Edits [`a.ts`](https://github.com/o/r/blob/6406f6368908bd787d57cfaeaf95635c97149ae0/a.ts#L1).

## Verification

- Ran it in [the job](https://github.com/o/r/actions/runs/123).
```

### a Verification bullet that says why it was not run

```
## Why

One fact.

## What changed

![how the parts relate](https://example.com/change.png)

- Edits [`a.ts`](https://github.com/o/r/blob/6406f6368908bd787d57cfaeaf95635c97149ae0/a.ts#L1).

## Verification

- Not run. The staging host is down.
```

## Flagged

### a What changed section with fenced code and no picture

```
## Why

One fact.

## What changed

- Edits [`a.ts`](https://github.com/o/r/blob/6406f6368908bd787d57cfaeaf95635c97149ae0/a.ts#L1).

  ```mermaid
  flowchart LR
  a --> b
  ```

## Verification

- ![the run](https://example.com/run.png)
```

**Expected findings:**
- What changed shows no diagram of how the changed parts relate; draw it with Projections (groundwork newman-mode, references/pr-picture.md) and put the image above the bullets. It is not a screenshot, so a change with no screen needs one too

### a no picture comment on two changed files

```
## Why

One fact.

## What changed

<!-- no picture: no screen changes -->

- Edits [`a.ts`](https://github.com/o/r/blob/6406f6368908bd787d57cfaeaf95635c97149ae0/a.ts#L1) and [`b.ts`](https://github.com/o/r/blob/6406f6368908bd787d57cfaeaf95635c97149ae0/b.ts#L1).

## Verification

- ![the run](https://example.com/run.png)
```

**Expected findings:**
- the no-picture comment covers one changed file, and this section links 2; draw the diagram of how they relate with Projections (groundwork newman-mode, references/pr-picture.md) and put the image above the bullets

### a UI file proved with text output only

```
## Why

One fact.

## What changed

![how the parts relate](https://example.com/change.png)

- Edits [`page.tsx`](https://github.com/o/r/blob/6406f6368908bd787d57cfaeaf95635c97149ae0/web/page.tsx#L1).

## Verification

- Output of the run.

  ```
  before 1.23
  after  1.234
  ```
```

**Expected findings:**
- What changed links the UI file web/page.tsx and Verification does not show the screen; attach a before and after screenshot or a video with gh --attach, because text output or a run link is not enough. If nothing on screen changed, add a Verification line "No visible change: <reason>" with a reason of at least 4 words.

### a No visible change line beside a linked stylesheet

```
## Why

One fact.

## What changed

![how the parts relate](https://example.com/change.png)

- Edits [`app.css`](https://github.com/o/r/blob/6406f6368908bd787d57cfaeaf95635c97149ae0/web/app.css#L1).

## Verification

- Ran the handler tests.

  ```
  ok 12 tests
  ```
- No visible change: only the sse-connect stream URL changed, the markup is the same.
```

**Expected findings:**
- What changed links the UI file web/app.css and Verification does not show the screen; attach a before and after screenshot or a video with gh --attach, because text output or a run link is not enough. If nothing on screen changed, add a Verification line "No visible change: <reason>" with a reason of at least 4 words. That line is refused here because What changed links the style file web/app.css, and a style change is visible.

### a No visible change line beside a screenshot

```
## Why

One fact.

## What changed

![how the parts relate](https://example.com/change.png)

- Edits [`inbox.templ`](https://github.com/o/r/blob/6406f6368908bd787d57cfaeaf95635c97149ae0/internal/web/inbox.templ#L1).

## Verification

- Ran the handler tests.

  ```
  ok 12 tests
  ```
- The page after the change. ![after](https://example.com/after.png)
- No visible change: only the sse-connect stream URL changed, the markup is the same.
```

**Expected findings:**
- What changed links the UI file internal/web/inbox.templ and Verification holds both an image or video and a "No visible change" line. A body cannot show the screen and claim there is nothing to show. Remove one of the two.

### a No visible change line with a reason of one word

```
## Why

One fact.

## What changed

![how the parts relate](https://example.com/change.png)

- Edits [`inbox.templ`](https://github.com/o/r/blob/6406f6368908bd787d57cfaeaf95635c97149ae0/internal/web/inbox.templ#L1).

## Verification

- Ran the handler tests.

  ```
  ok 12 tests
  ```
- No visible change: n/a
```

**Expected findings:**
- Verification bullet shows no evidence; add an image, a fenced output or a link to the run, or start it with "Not run." and say why
- What changed links the UI file internal/web/inbox.templ and Verification does not show the screen; attach a before and after screenshot or a video with gh --attach, because text output or a run link is not enough. If nothing on screen changed, add a Verification line "No visible change: <reason>" with a reason of at least 4 words.

### a Scope heading

```
## Why

One fact.

## What changed

![how the parts relate](https://example.com/change.png)

- Edits [`a.ts`](https://github.com/o/r/blob/6406f6368908bd787d57cfaeaf95635c97149ae0/a.ts#L1).

## Verification

- ![the run](https://example.com/run.png)

## Scope

One file.
```

**Expected findings:**
- heading is not allowed; use one of Why, What changed, Verification, Blast Radius

### a Review tier heading

```
## Why

One fact.

## What changed

![how the parts relate](https://example.com/change.png)

- Edits [`a.ts`](https://github.com/o/r/blob/6406f6368908bd787d57cfaeaf95635c97149ae0/a.ts#L1).

## Verification

- ![the run](https://example.com/run.png)

## Review tier

Proven by one real run.
```

**Expected findings:**
- heading is not allowed; use one of Why, What changed, Verification, Blast Radius

### a Verification bullet that only claims a result

```
## Why

One fact.

## What changed

![how the parts relate](https://example.com/change.png)

- Edits [`a.ts`](https://github.com/o/r/blob/6406f6368908bd787d57cfaeaf95635c97149ae0/a.ts#L1).

## Verification

- Ran it once and it worked.
```

**Expected findings:**
- Verification bullet shows no evidence; add an image, a fenced output or a link to the run, or start it with "Not run." and say why

### a PR body without the required Verification heading

```
## Why

One fact.

## What changed

![how the parts relate](https://example.com/change.png)

- Edits [`a.ts`](https://github.com/o/r/blob/6406f6368908bd787d57cfaeaf95635c97149ae0/a.ts#L1).
```

**Expected findings:**
- PR body has no "## Verification" heading

### a What changed bullet without a commit-pinned file link

```
## Why

One fact.

## What changed

![how the parts relate](https://example.com/change.png)

- Edits the client.

## Verification

- ![the run](https://example.com/run.png)
```

**Expected findings:**
- What changed bullet has no commit-pinned file link; add [`file`](https://github.com/<owner>/<repo>/blob/<sha>/<file>)

### a semicolon joins two clauses

```
## Why

The log is followed; the frame is new.

## What changed

![how the parts relate](https://example.com/change.png)

- Edits [`a.ts`](https://github.com/o/r/blob/6406f6368908bd787d57cfaeaf95635c97149ae0/a.ts#L1).

## Verification

- ![the run](https://example.com/run.png)
```

**Expected findings:**
- a semicolon joins clauses; split it into two sentences

### a colon joins clauses mid-sentence

```
## Why

One test changed: the registry counts 26 kinds.

## What changed

![how the parts relate](https://example.com/change.png)

- Edits [`a.ts`](https://github.com/o/r/blob/6406f6368908bd787d57cfaeaf95635c97149ae0/a.ts#L1).

## Verification

- ![the run](https://example.com/run.png)
```

**Expected findings:**
- a colon joins clauses mid-sentence; split it into two sentences

### a blob link pinned to a branch name

```
## Why

See [the loop](https://github.com/o/r/blob/main/client.rs).

## What changed

![how the parts relate](https://example.com/change.png)

- Edits [`a.ts`](https://github.com/o/r/blob/6406f6368908bd787d57cfaeaf95635c97149ae0/a.ts#L1).

## Verification

- ![the run](https://example.com/run.png)
```

**Expected findings:**
- blob link ref "main" is not a commit sha (7-40 hex digits)

### a PR body without the required What changed heading

```
## Why

The client printed no output.

## Verification

- ![the run](https://example.com/run.png)
```

**Expected findings:**
- PR body has no "## What changed" heading

### a Why section over 3 sentences

```
## Why

One fact. Two facts. Three facts. Four facts.

## What changed

![how the parts relate](https://example.com/change.png)

- Edits [`a.ts`](https://github.com/o/r/blob/6406f6368908bd787d57cfaeaf95635c97149ae0/a.ts#L1).

## Verification

- ![the run](https://example.com/run.png)
```

**Expected findings:**
- section has 4 sentences; the limit is 1-3

### a What changed section over 3 bullets

```
## Why

One fact.

## What changed

![how the parts relate](https://example.com/change.png)

- One [a](https://github.com/o/r/blob/6406f6368908bd787d57cfaeaf95635c97149ae0/a.ts).
- Two [a](https://github.com/o/r/blob/6406f6368908bd787d57cfaeaf95635c97149ae0/a.ts).
- Three [a](https://github.com/o/r/blob/6406f6368908bd787d57cfaeaf95635c97149ae0/a.ts).
- Four [a](https://github.com/o/r/blob/6406f6368908bd787d57cfaeaf95635c97149ae0/a.ts).

## Verification

- ![the run](https://example.com/run.png)
```

**Expected findings:**
- section has 4 bullets; the limit is 1-3

### a PR body over 200 words

```
## Why

One fact.

## What changed

![how the parts relate](https://example.com/change.png)

- Edits [`a.ts`](https://github.com/o/r/blob/6406f6368908bd787d57cfaeaf95635c97149ae0/a.ts#L1).

## Verification

- ![the run](https://example.com/run.png)

## Blast Radius

Twenty words sit in this one sentence so the body grows past the limit without breaking the sentence limit at all. Twenty words sit in this one sentence so the body grows past the limit without breaking the sentence limit at all. Twenty words sit in this one sentence so the body grows past the limit without breaking the sentence limit at all. Twenty words sit in this one sentence so the body grows past the limit without breaking the sentence limit at all. Twenty words sit in this one sentence so the body grows past the limit without breaking the sentence limit at all. Twenty words sit in this one sentence so the body grows past the limit without breaking the sentence limit at all. Twenty words sit in this one sentence so the body grows past the limit without breaking the sentence limit at all. Twenty words sit in this one sentence so the body grows past the limit without breaking the sentence limit at all. Twenty words sit in this one sentence so the body grows past the limit without breaking the sentence limit at all. Twenty words sit in this one sentence so the body grows past the limit without breaking the sentence limit at all.
```

**Expected findings:**
- body has 220 words; the limit is 200
