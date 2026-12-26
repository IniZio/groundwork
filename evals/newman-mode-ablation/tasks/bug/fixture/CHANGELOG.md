# Changelog

## 2.4.0

- retry: backoff reworked. Delay is now `baseDelayMs * factor^(n-1)` with a
  configurable `factor`; `ConflictError` is retried as well as
  `TransientStoreError`.
- cache: bounded by `cacheMaxEntries` with least-recently-used eviction; hit,
  miss and eviction counters.
- store: dropped the `StockRecordModel` class and its `clone()` method; records
  are plain objects now. Reads are about 30% faster in our benchmark.
- service: hold ids default to random UUIDs instead of a per-process counter.
- reports: `diffSnapshots` lists added and removed hold ids.

## 2.3.2

- service: `expireHolds()` logs one event per expired hold.

## 2.3.0

- service: `amend()`.
- service: `snapshot()` / `restore()`.

## 2.2.0

- store: optimistic versioning (`ConflictError`).
