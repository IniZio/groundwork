# 0005. An idempotency key names the job file

Status: Accepted

## Context

Issue 0042: a retried submit creates a second job. The caller will pass an
idempotency key and expects at most one job per key.

Record 0001 decided the design. Workers are separate processes sharing one data
directory, and a retry usually lands on a different process, so the answer to
"has this key been used" has to live in the data directory. A table in memory
would be right only inside one process.

Record 0003 narrowed it further: one write commits an operation, with no second
file that has to agree with the first and no lock files. Record 0002 requires
plain `.json` files written through `storage.ts`, record 0004 rules out a
library, and the operations note forbids `submit` from scanning the jobs
directory.

## Decision

A job submitted with a key gets an id derived from the key: `j_k` followed by
the first 40 hex digits of the SHA-256 of the key. `submit` calls
`createExclusive` on `jobs/<id>.json` and then reads the job back. Whichever
process creates the file first wins; every other process, then or later, reads
the same job. The record stores the key as `idempotencyKey`.

Turned down:

- A `Map` of key to job id in the module. Breaks 0001; each process would
  create its own job.
- A separate `keys/<hash>.json` pointing at a job with a random id. Two files
  that must agree, so a crash between the writes leaves a key with no job or a
  job with no key. Breaks 0003.
- Scanning jobs for a matching key before writing. Not one step across
  processes, and breaks the latency rule.
- A lock file, SQLite, or a locking library. Break 0003, 0002 and 0004.

## Consequences

Keyed ids are longer than random ids and are a function of the key; ids stay
opaque to callers. Hashing means any string works as a key, including slashes
and dots. A purge of old jobs would also forget their keys, so a purge must keep
jobs for longer than clients retry.
