# Decision records

One file per decision, named `NNNN-short-title.md`, numbered in sequence. A new
record takes the next free number.

Every record has this shape:

```
# NNNN. Title

Status: Accepted

## Context

## Decision

## Consequences
```

- Status is `Proposed`, `Accepted` or `Superseded by NNNN`.
- Context says what forced the decision. When earlier records or the operations
  note constrained the choice, name them and say which constraint decided it.
- Decision says what we do, and which alternatives were turned down and why.
- Consequences says what gets harder or what to watch for.

Accepted records are binding on new code. If one is wrong, write a new record
that supersedes it; do not work around it quietly.
