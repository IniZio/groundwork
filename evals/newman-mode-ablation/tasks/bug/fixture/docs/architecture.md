# Architecture

```
            Inventory (src/service.ts)
           /     |        \          \
     TtlCache   retry    EventLog    reports (pure, snapshot in / data out)
           \     |
           MemoryStore (src/store.ts)
```

## Layers

**Store.** `MemoryStore` is the only owner of stock records. It stands in for
the database we run against in production and deliberately mimics one: a
version column for optimistic concurrency, a hook to simulate outages, and
value semantics. Records never cross the store boundary by reference: whatever
`get`, `list` and `write` hand out is a detached copy, and whatever `put` and
`write` take in is copied before it is kept, exactly as if it had been
serialised to a database row and back. The layers above depend on this and do
not copy defensively.

**Cache.** `TtlCache` is a plain TTL + LRU map. The inventory caches the record
it got from the store under `warehouse/sku` and computes `Availability` and
`holds()` views from it on every call, so hold expiry is always evaluated
against the current clock. The cache is never written through: mutations read
the store directly and drop the cache entry once the write has succeeded.

**Retry.** Every mutation is a read-modify-write closure run under `retry`.
Because the closure starts from a fresh read on each attempt, running it again
after a failed write is safe by construction: the previous attempt's working
copy is simply discarded.

**Event log.** Appended to only after the write has succeeded, so the log never
contains an operation that did not happen.

**Reports.** Work on snapshots only and never touch the store.

## Read path

`availability()` / `holds()` -> cache hit, or one `store.get` -> cache.

## Write path

`store.get` -> change the working copy -> validate -> `store.write` (version
check) -> invalidate cache -> append event. Validation failures and exhausted
retries leave the store untouched because nothing was written.
