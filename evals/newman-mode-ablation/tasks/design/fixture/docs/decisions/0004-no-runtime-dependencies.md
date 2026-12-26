# 0004. No dependencies

Status: Accepted

## Context

jobq is vendored into services that build offline. A dependency of ours would
be a dependency of each of them, and each would need its own review.

## Decision

`package.json` lists no dependencies of any kind. Code uses the modules that
ship with Bun's Node compatibility layer (`node:fs`, `node:path`,
`node:crypto`, `node:os`) and nothing else. `tests/package.test.ts` enforces
the first half.

## Consequences

If a problem looks like it needs a library, it needs a smaller design.
