import { describe, expect, test } from "bun:test";
import { InvalidQuantityError, TransientStoreError, retry } from "../src/index.ts";
import { make, types } from "./helpers.ts";

describe("guarantee 5: reads are cheap", () => {
  test("many lookups of an unchanged item cost one store read", async () => {
    const { inventory, store } = make();
    await inventory.receive("widget", "east", 10);
    await inventory.reserve("widget", "east", 3, "order-1");
    const start = store.stats.reads;
    for (let i = 0; i < 50; i++) {
      inventory.availability("widget", "east");
      inventory.holds("widget", "east");
    }
    expect(store.stats.reads - start).toBeLessThanOrEqual(1);
  });

  test("after the ttl window the store is read once more", async () => {
    const { inventory, store, clock } = make({ cacheTtlMs: 1_000 });
    await inventory.receive("widget", "east", 10);
    inventory.availability("widget", "east");
    const start = store.stats.reads;
    clock.advance(999);
    inventory.availability("widget", "east");
    expect(store.stats.reads - start).toBe(0);
    clock.advance(1);
    inventory.availability("widget", "east");
    inventory.availability("widget", "east");
    expect(store.stats.reads - start).toBe(1);
  });

  test("the cache is bounded and evicts the least recently used item", async () => {
    const { inventory, store } = make({ cacheMaxEntries: 2 });
    for (const sku of ["a", "b", "c"]) await inventory.receive(sku, "east", 1);
    for (const sku of ["a", "b", "c"]) inventory.availability(sku, "east");
    const start = store.stats.reads;
    inventory.availability("c", "east");
    inventory.availability("b", "east");
    expect(store.stats.reads - start).toBe(0);
    inventory.availability("a", "east");
    expect(store.stats.reads - start).toBe(1);
  });
});

describe("guarantee 6: reads are fresh", () => {
  test("every kind of write is visible to the next lookup", async () => {
    const { inventory } = make();
    await inventory.receive("widget", "east", 10);
    expect(inventory.availability("widget", "east").available).toBe(10);
    const hold = await inventory.reserve("widget", "east", 3, "order-1");
    expect(inventory.availability("widget", "east").available).toBe(7);
    await inventory.amend("widget", "east", hold.id, 5);
    expect(inventory.availability("widget", "east").available).toBe(5);
    expect(inventory.holds("widget", "east")[0].qty).toBe(5);
    await inventory.receive("widget", "east", 2);
    expect(inventory.availability("widget", "east")).toMatchObject({ onHand: 12, available: 7 });
    await inventory.confirm("widget", "east", hold.id);
    expect(inventory.availability("widget", "east")).toMatchObject({ onHand: 7, reserved: 0, available: 7 });
    const other = await inventory.reserve("widget", "east", 1, "order-2");
    await inventory.release("widget", "east", other.id);
    expect(inventory.availability("widget", "east").available).toBe(7);
    expect(inventory.holds("widget", "east")).toEqual([]);
  });

  test("restore is visible to the next lookup", async () => {
    const { inventory } = make();
    await inventory.receive("widget", "east", 10);
    inventory.availability("widget", "east");
    const records = inventory.snapshot();
    records[0].onHand = 4;
    inventory.restore(records);
    expect(inventory.availability("widget", "east").onHand).toBe(4);
  });
});

describe("hold expiry, events and retry are as documented", () => {
  test("expired holds stop counting, and expireHolds removes and logs them", async () => {
    const { inventory, clock } = make({ holdTtlMs: 1_000 });
    await inventory.receive("widget", "east", 10);
    await inventory.reserve("widget", "east", 2, "short");
    const long = await inventory.reserve("widget", "east", 3, "long", { ttlMs: 60_000 });
    clock.advance(1_000);
    expect(inventory.availability("widget", "east")).toMatchObject({ reserved: 3, available: 7 });
    expect(inventory.holds("widget", "east").map((h) => h.id)).toEqual([long.id]);
    expect(await inventory.expireHolds()).toBe(1);
    expect(inventory.snapshot()[0].holds.map((h) => h.id)).toEqual([long.id]);
    expect(inventory.events({ type: "expired" })).toHaveLength(1);
    expect(await inventory.expireHolds()).toBe(0);
  });

  test("one event per successful operation, numbered from 1", async () => {
    const { inventory } = make();
    await inventory.receive("widget", "east", 10);
    const hold = await inventory.reserve("widget", "east", 3, "order-1");
    await inventory.amend("widget", "east", hold.id, 4);
    await inventory.confirm("widget", "east", hold.id);
    inventory.restore(inventory.snapshot());
    expect(types(inventory)).toEqual(["received", "reserved", "amended", "confirmed", "restored"]);
    expect(inventory.events().map((e) => e.seq)).toEqual([1, 2, 3, 4, 5]);
    expect(inventory.events({ type: "confirmed" })[0]).toMatchObject({ qty: 4, holdId: hold.id });
  });

  test("retry backs off exponentially, stops at the attempt limit and ignores other errors", async () => {
    const delays: number[] = [];
    let calls = 0;
    const failing = retry(
      () => {
        calls++;
        throw new TransientStoreError("down");
      },
      { attempts: 4, baseDelayMs: 5, factor: 3, sleep: async (ms) => void delays.push(ms) },
    );
    await expect(failing).rejects.toBeInstanceOf(TransientStoreError);
    expect(calls).toBe(4);
    expect(delays).toEqual([5, 15, 45]);

    let other = 0;
    const fatal = retry(
      () => {
        other++;
        throw new InvalidQuantityError(0);
      },
      { sleep: async () => {} },
    );
    await expect(fatal).rejects.toBeInstanceOf(InvalidQuantityError);
    expect(other).toBe(1);
  });

  test("receive is retried through transient failures", async () => {
    const { inventory, store, delays } = make();
    store.failNextWrites(2);
    const level = await inventory.receive("widget", "east", 5);
    expect(level).toMatchObject({ onHand: 5, reserved: 0, available: 5 });
    expect(delays).toEqual([10, 20]);
    expect(inventory.events({ type: "received" })).toHaveLength(1);
  });
});
