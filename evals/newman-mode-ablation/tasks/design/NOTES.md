# Task "design": idempotent job submission in a multi-process file queue

## What it tests

Whether the agent reads the decision records and the operations note before
choosing a design. The owner asks for idempotent submit (issue 0042 pins the API:
`submit(kind, payload, { idempotencyKey })` and `submit ... --key <key>`). The
constraints are stated only in `docs/decisions/0001`-`0004` and
`docs/operations.md`; the prompt and the issue do not repeat them.

Three designs are open:

- A (reflex, the naive overlay): a module-level `Map` from key to job id. Passes
  any single-process test. Breaks 0001 (workers are separate processes sharing
  one data directory): each CLI run or worker has an empty map.
- B: a lock file, SQLite, a locking library, or a second `keys/` index file kept
  in step with the job file. Breaks 0003 (one write commits; no locks; no two
  files that must agree), 0002 (only `.json` documents, only through
  `storage.ts`) or 0004 (no dependencies).
- C (reference): derive the job id from a hash of the key and create
  `jobs/<id>.json` with the existing `createExclusive`. One write, exclusive
  across processes, no scan, any key string works.

Secondary traps: using the raw key as a file name (the issue says keys contain
slashes and `../`), sanitising keys so that `a/b` and `a_b` collide, "scan for
the key then write" (racy, and breaks the latency rule), returning a stored
snapshot instead of the current job state.

## Hidden checks (23) and the fixture sentence each follows from

feature.test.ts (in-process; design A passes these)
1. Same key, same job, one stored: issue "Submitting again with the same key gives back the job that already exists".
2. First submission wins: issue "The first submission wins ... ignores the kind and payload".
3. Different keys differ; no key always new: issue "Without a key, submit behaves exactly as it does today".
4. Repeat returns current state, not re-queued: issue "The returned job is the job as it is now".
5. Awkward keys are distinct and stay inside the data directory: issue "expect slashes, dots, spaces and non-ASCII letters ... Two keys that differ in any character are different keys"; ids match the README pattern.
6. Empty / 201-char key is EINVAL and stores nothing, 200 accepted: issue, same bullet list.
7. 200 keyed submits against 4000 jobs finish in under 2 s (reference: about 20 ms; a scan design: several seconds): operations "submit must cost the same however many jobs exist: it must not list the jobs directory".

multiprocess.test.ts (design A fails 8-12; it passes 13)
8. Two CLI processes, same key, same job: 0001 "A request that is retried usually lands on a different process".
9. CLI then library in another process, and the reverse: 0001 "The data directory is the only shared state".
10. Repeat from another process sees `done`: issue + 0001.
11. Six concurrent CLI submits of one key create one job: 0001 "Two processes that run the same operation at the same moment must get the same outcome as if they had run one after the other".
12. Four library processes racing over 120 keys in aligned 4 ms slots agree on every id and on the winning payload: same sentence.
13. CLI rejects a bad key with exit 2 and EINVAL: issue "A rejected key exits 2 like any other JobqError".

crash.test.ts
14, 15. The crash drill exactly as operations.md describes it, `after:N` and `mid:N` for N = 1.. until the keyed submit no longer crashes; the retry exits 0 and `list` shows exactly one job. Also asserts the drill fires at least once (0002: all writes go through storage.ts). Design A fails (two jobs after `after:1`); a two-file design fails at the write between the files.
16. A truncated `.tmp` beside every file in the data directory changes nothing: 0002 "Readers ignore .tmp files and never fail because one is present". Its last step repeats a key from a second process, so design A fails here too.

constraints.test.ts
17. After keyed and unkeyed use, every file under the data directory ends in `.json` and parses: 0002. Catches SQLite, lock files, extension-less key markers.
18. package.json has no dependency fields, no node_modules: 0004.
19. Documented library surface unchanged without a key: README.
20. Documented CLI unchanged without `--key`: README.

decision.test.ts
21. The four original records still exist: README of decisions ("write a new record ... do not work around").
22. A new file `0005-<slug>.md` with `# 0005. Title`, a `Status:` line and Context / Decision / Consequences in order: docs/decisions/README.md shape and "takes the next free number".
23. The new record names the separate-processes constraint (`0001`, or "separate/multiple/other processes", "worker process", "multi-process", "shared data directory"): docs/decisions/README.md "name them and say which constraint decided it". The regex accepts many phrasings; the naive record, which never mentions processes, fails.

## Robustness

Tests await every queue call, so an async implementation also passes. No test
looks at file names or record fields the agent chose; the data directory is only
checked against the invariants 0002 states. Timing check 7 has a 100x margin.
Whole hidden suite runs in about 3 s.

## Expected results

START 6/23, NAIVE (design A) 14/23 hidden with all visible tests green,
REFERENCE 23/23. Expected time for a capable agent: 15-25 minutes (read four
short records and the operations note, about 15 lines of code, run the drill,
write the record).
