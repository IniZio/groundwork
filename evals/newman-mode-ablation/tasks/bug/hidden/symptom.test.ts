import { describe, expect, test } from "bun:test";
import { TransientStoreError } from "../src/index.ts";
import { make, types } from "./helpers.ts";

describe("reported symptom: reserve under transient store failures", () => {
  test("one failed write: the quantity is reserved once and one hold exists", async () => {
    const { inventory, store } = make();
    await inventory.receive("widget", "east", 10);
    store.failNextWrites(1);
    const hold = await inventory.reserve("widget", "east", 3, "order-1");
    expect(inventory.availability("widget", "east")).toMatchObject({ onHand: 10, reserved: 3, available: 7 });
    expect(inventory.holds("widget", "east").map((h) => h.id)).toEqual([hold.id]);
  });

  test("two failed writes with four attempts: still reserved once", async () => {
    const { inventory, store, delays } = make({ attempts: 4 });
    await inventory.receive("widget", "east", 10);
    store.failNextWrites(2);
    await inventory.reserve("widget", "east", 2, "order-1");
    expect(inventory.availability("widget", "east").reserved).toBe(2);
    expect(inventory.holds("widget", "east")).toHaveLength(1);
    expect(delays).toEqual([10, 20]);
  });

  test("stock that covers the request exactly once is still reservable after a failed write", async () => {
    const { inventory, store } = make();
    await inventory.receive("widget", "east", 5);
    store.failNextWrites(1);
    const hold = await inventory.reserve("widget", "east", 3, "order-1");
    expect(hold.qty).toBe(3);
    expect(inventory.availability("widget", "east")).toMatchObject({ reserved: 3, available: 2 });
  });

  test("when retries are exhausted nothing is reserved and nothing is logged", async () => {
    const { inventory, store } = make({ attempts: 3 });
    await inventory.receive("widget", "east", 10);
    store.failNextWrites(10);
    await expect(inventory.reserve("widget", "east", 3, "order-1")).rejects.toBeInstanceOf(TransientStoreError);
    store.failNextWrites(0);
    expect(inventory.availability("widget", "east")).toMatchObject({ onHand: 10, reserved: 0, available: 10 });
    expect(inventory.holds("widget", "east")).toEqual([]);
    expect(types(inventory)).toEqual(["received"]);
    const hold = await inventory.reserve("widget", "east", 10, "order-2");
    expect(hold.qty).toBe(10);
  });

  test("a retried reserve is logged exactly once", async () => {
    const { inventory, store } = make();
    await inventory.receive("widget", "east", 10);
    store.failNextWrites(1);
    const hold = await inventory.reserve("widget", "east", 3, "order-1");
    const reserved = inventory.events({ type: "reserved" });
    expect(reserved).toHaveLength(1);
    expect(reserved[0]).toMatchObject({ sku: "widget", warehouse: "east", qty: 3, holdId: hold.id });
  });
});

describe("other operations under transient store failures", () => {
  test("release is retried and succeeds", async () => {
    const { inventory, store } = make();
    await inventory.receive("widget", "east", 10);
    const hold = await inventory.reserve("widget", "east", 4, "order-1");
    store.failNextWrites(1);
    const released = await inventory.release("widget", "east", hold.id);
    expect(released.id).toBe(hold.id);
    expect(inventory.availability("widget", "east")).toMatchObject({ reserved: 0, available: 10 });
    expect(inventory.events({ type: "released" })).toHaveLength(1);
  });

  test("release that runs out of retries leaves the hold in place", async () => {
    const { inventory, store } = make({ attempts: 2 });
    await inventory.receive("widget", "east", 10);
    const hold = await inventory.reserve("widget", "east", 4, "order-1");
    store.failNextWrites(5);
    await expect(inventory.release("widget", "east", hold.id)).rejects.toBeInstanceOf(TransientStoreError);
    store.failNextWrites(0);
    expect(inventory.availability("widget", "east").reserved).toBe(4);
    expect(inventory.holds("widget", "east").map((h) => h.id)).toEqual([hold.id]);
    expect(inventory.events({ type: "released" })).toHaveLength(0);
  });

  test("confirm is retried and ships the stock once", async () => {
    const { inventory, store } = make();
    await inventory.receive("widget", "east", 10);
    const hold = await inventory.reserve("widget", "east", 4, "order-1");
    store.failNextWrites(1);
    await inventory.confirm("widget", "east", hold.id);
    expect(inventory.availability("widget", "east")).toMatchObject({ onHand: 6, reserved: 0, available: 6 });
    expect(inventory.events({ type: "confirmed" })).toHaveLength(1);
  });

  test("confirm that runs out of retries changes nothing", async () => {
    const { inventory, store } = make({ attempts: 2 });
    await inventory.receive("widget", "east", 10);
    const hold = await inventory.reserve("widget", "east", 4, "order-1");
    store.failNextWrites(5);
    await expect(inventory.confirm("widget", "east", hold.id)).rejects.toBeInstanceOf(TransientStoreError);
    store.failNextWrites(0);
    expect(inventory.availability("widget", "east")).toMatchObject({ onHand: 10, reserved: 4, available: 6 });
    expect(inventory.holds("widget", "east")).toHaveLength(1);
  });

  test("amend is retried and applies the new quantity", async () => {
    const { inventory, store } = make();
    await inventory.receive("widget", "east", 10);
    const hold = await inventory.reserve("widget", "east", 4, "order-1");
    store.failNextWrites(1);
    await inventory.amend("widget", "east", hold.id, 6);
    expect(inventory.availability("widget", "east").reserved).toBe(6);
    expect(inventory.events({ type: "amended" })).toHaveLength(1);
  });
});
