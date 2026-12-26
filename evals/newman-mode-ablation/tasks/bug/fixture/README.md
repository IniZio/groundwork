# stockroom

In-process inventory reservations for small fulfilment back ends: per-warehouse
stock levels, time-limited holds, a read cache, retries around a flaky store and
an audit log. TypeScript, runs on Bun, no dependencies.

```
bun test tests
```

## Quick start

```ts
import { Inventory } from "./src/index.ts";

const inventory = new Inventory();
await inventory.receive("widget", "east", 10);
const hold = await inventory.reserve("widget", "east", 3, "order-1881");
inventory.availability("widget", "east"); // { sku, warehouse, onHand: 10, reserved: 3, available: 7 }
await inventory.confirm("widget", "east", hold.id); // ships it: onHand 7, reserved 0
```

## Inventory

`new Inventory(options?)` - every option is optional.

| option | default | meaning |
| --- | --- | --- |
| `store` | a new `MemoryStore` | where stock records live |
| `clock` | system clock | anything with `now(): number` (ms); `ManualClock` for tests |
| `log` | a new `EventLog` | audit log |
| `cacheTtlMs` | 5000 | how long a cached stock record is served |
| `cacheMaxEntries` | 1000 | cache size; the least recently used entry is evicted |
| `holdTtlMs` | 900000 | default lifetime of a hold |
| `retry` | `{ attempts: 3, baseDelayMs: 10, factor: 2 }` | see Retries |
| `nextId` | random UUID | hold id generator |

Each instance owns its store, cache and log unless you pass them in. Two
instances never share state.

| method | result |
| --- | --- |
| `receive(sku, warehouse, qty)` | adds stock (creating the record if needed), resolves to the new `Availability` |
| `availability(sku, warehouse)` | `{ sku, warehouse, onHand, reserved, available }`; throws `UnknownItemError` for an unknown item |
| `reserve(sku, warehouse, qty, owner, { ttlMs }?)` | places a hold, resolves to `{ id, qty, owner, expiresAt }`; rejects with `InsufficientStockError` if `available < qty` |
| `release(sku, warehouse, holdId)` | removes the hold, resolves to it; `UnknownHoldError` if there is none |
| `amend(sku, warehouse, holdId, qty)` | changes the held quantity, resolves to the hold; `InsufficientStockError` if the holds would exceed what is on hand |
| `confirm(sku, warehouse, holdId)` | removes the hold and takes its quantity off `onHand`, resolves to the hold |
| `holds(sku, warehouse)` | the holds that have not expired |
| `expireHolds()` | removes expired holds everywhere, resolves to how many |
| `snapshot()` | every stock record (`{ sku, warehouse, onHand, holds, version }`), sorted by warehouse then sku |
| `restore(records)` | replaces the instance's stock with the given records |
| `events(filter?)` | audit log entries, optionally filtered by `type`, `sku`, `warehouse` |

Quantities must be positive integers (`InvalidQuantityError` otherwise). A hold
whose `expiresAt` is at or before the current time no longer counts towards
`reserved` and is not listed by `holds()`; `expireHolds()` deletes such holds
and logs one `expired` event for each.

## Guarantees

These are the promises callers build on. Treat a violation of any of them as a
bug.

1. **All or nothing.** An operation that rejects or throws leaves stock, holds
   and the audit log exactly as they were before the call.
2. **Retries are invisible.** A transient store failure is retried
   automatically. An operation that needed retries has exactly the same effect
   as one that succeeded first time, and is logged once.
3. **What you get is yours.** Everything the library returns is a detached
   copy. You may keep it, mutate it or hand it to other code; nothing you do to
   it changes the inventory, and nothing the inventory does later changes it. In
   particular `snapshot()` is a point-in-time picture: later operations never
   alter a snapshot you already hold.
4. **What you pass in stays yours.** `restore(records)` copies its input.
   Changing the records afterwards, or restoring the same records into several
   instances, never links those instances to each other or to your array.
5. **Reads are cheap.** `availability()` and `holds()` are served from the
   cache: for an item that has not been written to, at most one store read per
   `cacheTtlMs` window, no matter how many lookups. The first lookup after the
   window reads the store again.
6. **Reads are fresh.** A write through the instance is visible to the very
   next lookup; you never wait for a cache entry to expire to see your own
   write.

## Retries

`retry(fn, options)` runs `fn` up to `attempts` times in total. Only
`TransientStoreError` and `ConflictError` are retried; anything else is thrown
straight away. Before retry number *n* (1-based) it sleeps
`baseDelayMs * factor^(n-1)` ms using `options.sleep` (default: a real timer),
so the defaults wait 10 ms, then 20 ms. When the attempts are used up the last
error is thrown. `Inventory` passes its `retry` option straight through, so
tests can supply `sleep: async () => {}`.

## Store

`MemoryStore` keeps one record per `(sku, warehouse)`.

- `get(sku, warehouse)` - the record or `undefined`. Counts in `stats.reads`.
- `list()` - all records, sorted by warehouse then sku.
- `write(record)` - optimistic write: `record.version` must equal the stored
  version (0 for a new record) or `ConflictError` is thrown; on success the
  stored version is one higher. Counts in `stats.writes`.
- `put(record)` - unconditional upsert that keeps the given version (used by
  `restore`).
- `clear()`
- `failNextWrites(n)` - testing hook: the next `n` calls to `write` throw
  `TransientStoreError` without applying anything (counted in
  `stats.failedWrites`). Calling it again replaces the remaining count.

## Audit log

Every successful operation appends one event
`{ seq, at, type, sku, warehouse, qty, holdId? }`; `seq` starts at 1 and
increases by one. Types: `received`, `reserved`, `released`, `amended`,
`confirmed`, `expired` (one per expired hold) and `restored`
(`sku` and `warehouse` are `"*"`, `qty` is the number of records).

## Reports

Pure functions over snapshots, in `src/reports.ts`:

- `diffSnapshots(before, after)` - one entry per record that changed:
  `{ sku, warehouse, onHandDelta, reservedDelta, holdsAdded, holdsRemoved }`
  (hold ids, sorted). `reservedDelta` counts every hold in the snapshot.
- `summarize(snapshot)` - `{ warehouse, skus, onHand, reserved }` per warehouse.
- `lowStock(snapshot, threshold)` - records with `onHand - reserved <= threshold`.

See `docs/architecture.md` for how the pieces fit together and `CHANGELOG.md`
for release history.
