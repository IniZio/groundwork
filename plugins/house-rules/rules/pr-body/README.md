<!-- This file is generated. Do not edit manually. -->

# pr-body

Keeps PR bodies and doc pages readable. On by default; opt out with {"rules":{"pr-body":"off"}} in .house-rules.json. The only option is commentMarkers. Flags a sentence over 25 words, a semicolon or mid-sentence colon that joins clauses, a bare path:line or backticked path outside a link label, a github.com /blob/ link whose ref is not a commit sha, and, in a PR body, a sentence that reports a baseline command (make lint, cargo test, bun test, tsc and similar) as passing, because CI already shows it. A PR body must also have the Why and What changed headings and may use only the headings Why, What changed, Tradeoffs, Blast Radius and Review tier. Why holds 1-3 sentences and What changed holds 1-3 bullets, counting each list item once whether nested or not. Every top-level What changed bullet needs a markdown link to a github.com /blob/<commit-sha>/ file; nested bullets and fenced code under it need none. A PR body holds at most 200 words of rendered prose, where fenced code, images, link URLs and <details> blocks do not count. A failing `gh pr create|edit` or `gh api` PATCH or POST to repos/<o>/<r>/pulls[/<n>] is denied, and so is a top-level PR comment (`gh pr comment`, or a `gh api` POST to repos/<o>/<r>/issues/<n>/comments), because proof and updates belong in the PR body. A comment whose body starts with <!-- marker is allowed for a marker listed in the commentMarkers option or in the comma-separated HOUSE_RULES_PR_COMMENT_MARKERS env of the Claude process. Each is seen through a wrapper such as timeout, xargs or bash -c. If this bun has no Bun.markdown the prose check is skipped with a notice; a doc write under doc/, docs/ or README.md gets an advisory.

> Not in policy.

**Edit-time check**: no | **Languages**: none

## Allowed

### short sentences with one fact each

```
## Why

The client printed no output. Users saw only progress lines.

## What changed

- Edits [`a.ts`](https://github.com/o/r/blob/6406f6368908bd787d57cfaeaf95635c97149ae0/a.ts#L1).
```

### a colon that ends a line before a list

```
## Why

Two things changed:

- The log is followed.
- The frame is new.

## What changed

- Edits [`a.ts`](https://github.com/o/r/blob/6406f6368908bd787d57cfaeaf95635c97149ae0/a.ts#L1).
```

### a path inside a link label that points at a commit sha

```
## Why

See [`client.rs`](https://github.com/o/r/blob/6406f6368908bd787d57cfaeaf95635c97149ae0/client.rs#L1) for the loop.

## What changed

- Edits [`a.ts`](https://github.com/o/r/blob/6406f6368908bd787d57cfaeaf95635c97149ae0/a.ts#L1).
```

### a What changed bullet with a blob link, a diff link and fenced pseudo-code

```
## Why

One fact.

## What changed

- Adds [`a.ts`](https://github.com/o/r/blob/6406f6368908bd787d57cfaeaf95635c97149ae0/a.ts#L1) ([diff](https://github.com/o/r/pull/1/files#diff-abc)).

  ```ts
  retry(call: Call, max: number): Result  // was: retry(call: Call)
  ```
  - Nested note with no link.
```

## Flagged

### a Scope heading

```
## Why

One fact.

## What changed

- Edits [`a.ts`](https://github.com/o/r/blob/6406f6368908bd787d57cfaeaf95635c97149ae0/a.ts#L1).

## Scope

One file.
```

**Expected findings:**
- heading is not allowed; use one of Why, What changed, Tradeoffs, Blast Radius, Review tier

### a Verification heading

```
## Why

One fact.

## What changed

- Edits [`a.ts`](https://github.com/o/r/blob/6406f6368908bd787d57cfaeaf95635c97149ae0/a.ts#L1).

## Verification

Ran once.
```

**Expected findings:**
- heading is not allowed; use one of Why, What changed, Tradeoffs, Blast Radius, Review tier

### a What changed bullet without a commit-pinned file link

```
## Why

One fact.

## What changed

- Edits the client.
```

**Expected findings:**
- What changed bullet has no commit-pinned file link; add [`file`](https://github.com/<owner>/<repo>/blob/<sha>/<file>)

### a semicolon joins two clauses

```
## Why

The log is followed; the frame is new.

## What changed

- Edits [`a.ts`](https://github.com/o/r/blob/6406f6368908bd787d57cfaeaf95635c97149ae0/a.ts#L1).
```

**Expected findings:**
- a semicolon joins clauses; split it into two sentences

### a colon joins clauses mid-sentence

```
## Why

One test changed: the registry counts 26 kinds.

## What changed

- Edits [`a.ts`](https://github.com/o/r/blob/6406f6368908bd787d57cfaeaf95635c97149ae0/a.ts#L1).
```

**Expected findings:**
- a colon joins clauses mid-sentence; split it into two sentences

### a blob link pinned to a branch name

```
## Why

See [the loop](https://github.com/o/r/blob/main/client.rs).

## What changed

- Edits [`a.ts`](https://github.com/o/r/blob/6406f6368908bd787d57cfaeaf95635c97149ae0/a.ts#L1).
```

**Expected findings:**
- blob link ref "main" is not a commit sha (7-40 hex digits)

### a PR body without the required What changed heading

```
## Why

The client printed no output.
```

**Expected findings:**
- PR body has no "## What changed" heading

### a Why section over 3 sentences

```
## Why

One fact. Two facts. Three facts. Four facts.

## What changed

- Edits [`a.ts`](https://github.com/o/r/blob/6406f6368908bd787d57cfaeaf95635c97149ae0/a.ts#L1).
```

**Expected findings:**
- section has 4 sentences; the limit is 1-3

### a What changed section over 3 bullets

```
## Why

One fact.

## What changed

- One [a](https://github.com/o/r/blob/6406f6368908bd787d57cfaeaf95635c97149ae0/a.ts).
- Two [a](https://github.com/o/r/blob/6406f6368908bd787d57cfaeaf95635c97149ae0/a.ts).
- Three [a](https://github.com/o/r/blob/6406f6368908bd787d57cfaeaf95635c97149ae0/a.ts).
- Four [a](https://github.com/o/r/blob/6406f6368908bd787d57cfaeaf95635c97149ae0/a.ts).
```

**Expected findings:**
- section has 4 bullets; the limit is 1-3

### a PR body over 200 words

```
## Why

One fact.

## What changed

- Edits [`a.ts`](https://github.com/o/r/blob/6406f6368908bd787d57cfaeaf95635c97149ae0/a.ts#L1).

## Tradeoffs

Twenty words sit in this one sentence so the body grows past the limit without breaking the sentence limit at all. Twenty words sit in this one sentence so the body grows past the limit without breaking the sentence limit at all. Twenty words sit in this one sentence so the body grows past the limit without breaking the sentence limit at all. Twenty words sit in this one sentence so the body grows past the limit without breaking the sentence limit at all. Twenty words sit in this one sentence so the body grows past the limit without breaking the sentence limit at all. Twenty words sit in this one sentence so the body grows past the limit without breaking the sentence limit at all. Twenty words sit in this one sentence so the body grows past the limit without breaking the sentence limit at all. Twenty words sit in this one sentence so the body grows past the limit without breaking the sentence limit at all. Twenty words sit in this one sentence so the body grows past the limit without breaking the sentence limit at all. Twenty words sit in this one sentence so the body grows past the limit without breaking the sentence limit at all.
```

**Expected findings:**
- body has 218 words; the limit is 200
