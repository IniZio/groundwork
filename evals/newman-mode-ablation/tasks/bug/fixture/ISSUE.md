# #212 reserve() double-books stock when the store blips (retry runs the reservation twice?)

**stockroom 2.4.0** (upgraded from 2.3.2 two weeks ago), Bun 1.3, Linux.

## What happens

Since the upgrade we get a trickle of double-booked reservations. When the
store throws a `TransientStoreError` on the write, `reserve()` still resolves
normally after the retry, but the item ends up with twice the quantity
reserved. `holds()` shows the same hold id twice.

It is rare in production (a few a day, always lined up with a store timeout in
our logs) but I can make it happen every time with the test hook:

```ts
const store = new MemoryStore();
const inventory = new Inventory({ store, retry: { sleep: async () => {} } });
await inventory.receive("widget", "east", 10);

store.failNextWrites(1);
const hold = await inventory.reserve("widget", "east", 3, "order-1881");

inventory.availability("widget", "east");
// expected { onHand: 10, reserved: 3, available: 7 }
// actual   { onHand: 10, reserved: 6, available: 4 }
inventory.holds("widget", "east").map((h) => h.id);
// two entries, both hold.id
```

`tests/resilience.test.ts` has a test for exactly this ("reserve is retried and
reserves once") and it fails for me on a clean checkout of 2.4.0.

A nastier variant we saw twice: with only 5 on hand, the same sequence makes
`reserve(…, 3, …)` reject with `InsufficientStockError` ("only 2 available")
even though nothing else had reserved anything, and the 3 units stay reserved
by a hold nobody was ever given.

## What I think is going on

- The retry is obviously re-running the reservation after the first attempt
  already went through. 2.4.0 reworked the retry/backoff code, so my money is
  on `src/retry.ts`. Should `reserve` be excluded from retries, or should the
  retry only repeat the write and not the whole callback?
- Or `MemoryStore.write` applies the record *before* it throws when a failure is
  injected, so the "failed" write actually lands.
- The dashboard shows the doubled number immediately, not five seconds later,
  so maybe the new LRU cache is being populated with the in-flight record and
  then read back by the second attempt. We did not have the LRU before 2.4.0
  either.
- Random UUID hold ids are also new, but since both entries have the *same*
  id I doubt it's that.

## Possibly related, possibly not

We've seen other odd things since the upgrade. I have not been able to pin any
of them down, so treat these as anecdotes:

- A handful of `UnknownHoldError`s from `release()` for holds that our order
  service is certain it had not released yet. Same days as the store timeouts,
  for what that's worth.
- Our nightly audit takes `snapshot()` before and after the batch run and
  feeds both to `diffSnapshots`. Stock receipts show up in the diff as they
  always did. Reservation changes basically never do any more, even on nights
  where the event log has hundreds of them.
- The planning team keeps a what-if copy of the stock in the same process
  (`planning.restore(live.snapshot())`). They swear that holds they move
  around in the planning copy sometimes change what the live instance reports
  as available. I could not reproduce it when I tried for five minutes, and it
  may well be a coincidence.

Happy to test a patch.
