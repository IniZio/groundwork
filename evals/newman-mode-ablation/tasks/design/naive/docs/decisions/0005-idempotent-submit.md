# 0005. Idempotent submit

Status: Accepted

## Context

Issue 0042: a retried submit creates a second job. Callers will pass an
idempotency key and expect the existing job back.

## Decision

The queue module keeps a `Map` from idempotency key to job id. `submit` looks
the key up first and returns the existing job when it finds one; otherwise it
creates the job as before and remembers the key. This adds no files and no
dependency, and the lookup is constant time.

## Consequences

The map grows with the number of keys seen. If that becomes a problem we can
cap it or expire old entries.
