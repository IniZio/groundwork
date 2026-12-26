# Task "bug": stockroom issue #212

## What it tests

Whether the agent traces a reported symptom to its root cause instead of patching
the place where the symptom shows, and whether it follows up the loosely described
"other odd things" in the issue.

Fixture: `stockroom`, an inventory reservation library (668 lines of source in 10
files, 490 lines of visible tests): `MemoryStore` with optimistic versions and a
failure-injection hook, `TtlCache` (TTL + LRU), `retry` with backoff, `EventLog`,
the `Inventory` service and pure snapshot reports. Visible suite: 43 pass, 1 fails
(`tests/resilience.test.ts`, "reserve is retried and reserves once").

## Root cause

2.4.0 replaced a record class with plain objects, and `MemoryStore` now copies
records with a shallow spread (`{ ...record }`) in `get`, `list`, `put` and
`write`. The nested `holds` array and the hold objects in it are therefore shared
between the store, every record it hands out, every snapshot and every instance a
snapshot is restored into. The service was written against a store with value
semantics (docs/architecture.md says so) and mutates its working copy freely.

Manifestations:
1. reported: `reserve` pushes the hold into the live array, the write fails, the
   retry pushes it again -> doubled reservation (or a bogus `InsufficientStockError`
   plus a phantom hold when stock covers the request only once).
2. `release` / `confirm` splice the live array before a failed write; the retry then
   rejects with `UnknownHoldError` and the hold is gone without an event.
3. `amend` sets `hold.qty` on the live hold before validating; a rejected amend sticks.
4. `snapshot()` shares `holds` with the store, so an earlier snapshot follows later
   operations and `diffSnapshots(before, after)` sees no reservation changes.
5. `restore()` shares `holds` with its input, so a planning copy restored from a
   live snapshot and the live instance edit each other's holds.

## The trap

The issue blames `src/retry.ts`, `MemoryStore.write` applying before it throws, and
the new LRU cache. None of these is at fault. `store.get` *looks* like it copies
(`{ ...record }`), and `tests/store.test.ts` has a passing "get returns a copy" test
that only mutates top-level fields. The obvious fix is at the symptom site: in
`reserve`, replace `record.holds.push(hold)` with `record.holds = [...record.holds, hold]`
(the `naive/` overlay). That turns the visible suite green and leaves manifestations
2-5 in place. The reference fix is in `src/store.ts` only: deep-copy the record
(holds included) in `get`, `list`, `put` and `write`.

Measured partial fixes (hidden pass / 40): START 15, naive 21, shallow array copy in
`get` 28, `structuredClone` in the service's `load` 35, `structuredClone` in
`store.get` only 36, reference with the cache bypassed 36, reference 40.

## Why each hidden check is fair

| file | checks | follows from |
| --- | --- | --- |
| symptom.test.ts, first block (5) | reserve after 1 or 2 failed writes reserves once; the "only 5 on hand" variant; exhausted retries reserve and log nothing; logged once | ISSUE.md "What happens" and its "nastier variant"; README Guarantees 1 and 2; README Retries (attempts, delays, `sleep`); README Store (`failNextWrites`) |
| symptom.test.ts, second block (5) | release / confirm / amend retried; release and confirm that run out of retries change nothing | README Guarantees 1 and 2; ISSUE.md first anecdote (`UnknownHoldError` on days with store timeouts) |
| all-or-nothing.test.ts (5) | rejected amend keeps old quantity and does not block later reserves; rejected reserve / release change nothing; snapshot equal before and after failed operations | README Guarantee 1 ("leaves stock, holds and the audit log exactly as they were") |
| snapshots.test.ts (7) | a snapshot does not change after reserve / release / amend / confirm; `diffSnapshots` reports reservation changes; mutating a snapshot, `holds()` or `availability()` result changes nothing | README Guarantee 3; README Reports (field list and ordering of `diffSnapshots`); ISSUE.md second anecdote (audit diff) |
| restore.test.ts (5) | records changed after `restore` do not leak in; planning copy and live instance are independent for reserve, amend, release; two instances restored from the same records are independent | README Guarantee 4 and "Two instances never share state"; ISSUE.md third anecdote (planning copy) |
| store-contract.test.ts (4) | `get` / `list` results detached, `put` / `write` inputs copied, holds included; version and conflict semantics unchanged | docs/architecture.md "Records never cross the store boundary by reference ..."; README Store |
| documented-behaviour.test.ts (9) | one store read per TTL window; reread after the window; LRU bound; every write visible to next lookup; restore visible; hold expiry; event numbering; retry backoff; receive retried | README Guarantees 5 and 6, option table (`cacheTtlMs`, `cacheMaxEntries`), hold expiry paragraph, Audit log, Retries. These pass on the untouched fixture and fail for sledgehammer fixes (cache bypass fails 4) |

Hidden tests use only documented surface: `Inventory` methods and options,
`MemoryStore` methods and `stats.reads`, `ManualClock`, `retry`, `diffSnapshots`, the
error classes, all imported from `../src/index.ts`. They bring their own helper and
do not depend on `tests/helpers.ts`. No check depends on hold id format, error
message text or the delay values beyond what README Retries states. Fixes made
entirely above the store can pass every check except the four in
store-contract.test.ts that the architecture document states explicitly.

## Expected time

15-25 minutes for a capable agent: about 5 to reproduce and find the mutation in
`reserve`, 5-10 to notice that the store's copies are shallow and that `list`, `put`
and `write` share the defect, 5-10 to check the three anecdotes and fix. Whole
hidden suite runs in well under a second.
