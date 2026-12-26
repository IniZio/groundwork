import { describe, expect, test } from "bun:test";
import {
  InsufficientStockError,
  InvalidQuantityError,
  UnknownHoldError,
  UnknownItemError,
} from "../src/index.ts";
import { harness } from "./helpers.ts";

describe("Inventory basics", () => {
  test("receive creates stock and accumulates", async () => {
    const { inventory } = harness();
    await inventory.receive("widget", "east", 5);
    const level = await inventory.receive("widget", "east", 3);
    expect(level).toEqual({ sku: "widget", warehouse: "east", onHand: 8, reserved: 0, available: 8 });
  });

  test("availability of an unknown item throws", () => {
    const { inventory } = harness();
    expect(() => inventory.availability("nope", "east")).toThrow(UnknownItemError);
  });

  test("warehouses are independent", async () => {
    const { inventory } = harness();
    await inventory.receive("widget", "east", 5);
    await inventory.receive("widget", "west", 2);
    await inventory.reserve("widget", "east", 4, "alice");
    expect(inventory.availability("widget", "east").available).toBe(1);
    expect(inventory.availability("widget", "west").available).toBe(2);
  });

  test("rejects non-positive and fractional quantities", async () => {
    const { inventory } = harness();
    await inventory.receive("widget", "east", 5);
    await expect(inventory.reserve("widget", "east", 0, "alice")).rejects.toBeInstanceOf(InvalidQuantityError);
    await expect(inventory.reserve("widget", "east", 1.5, "alice")).rejects.toBeInstanceOf(InvalidQuantityError);
    await expect(inventory.receive("widget", "east", -1)).rejects.toBeInstanceOf(InvalidQuantityError);
  });
});

describe("holds", () => {
  test("reserve places a hold and reduces availability", async () => {
    const { inventory, clock } = harness();
    await inventory.receive("widget", "east", 10);
    const hold = await inventory.reserve("widget", "east", 4, "alice");
    expect(hold).toEqual({ id: "hold-1", qty: 4, owner: "alice", expiresAt: clock.now() + 60_000 });
    expect(inventory.availability("widget", "east")).toMatchObject({ onHand: 10, reserved: 4, available: 6 });
    expect(inventory.holds("widget", "east")).toEqual([hold]);
  });

  test("reserve beyond availability is rejected", async () => {
    const { inventory } = harness();
    await inventory.receive("widget", "east", 5);
    await inventory.reserve("widget", "east", 4, "alice");
    await expect(inventory.reserve("widget", "east", 2, "bob")).rejects.toBeInstanceOf(InsufficientStockError);
    expect(inventory.availability("widget", "east").reserved).toBe(4);
  });

  test("release frees the stock", async () => {
    const { inventory } = harness();
    await inventory.receive("widget", "east", 5);
    const hold = await inventory.reserve("widget", "east", 4, "alice");
    await inventory.release("widget", "east", hold.id);
    expect(inventory.availability("widget", "east").available).toBe(5);
    await expect(inventory.release("widget", "east", hold.id)).rejects.toBeInstanceOf(UnknownHoldError);
  });

  test("amend changes the held quantity", async () => {
    const { inventory } = harness();
    await inventory.receive("widget", "east", 5);
    const hold = await inventory.reserve("widget", "east", 2, "alice");
    const amended = await inventory.amend("widget", "east", hold.id, 5);
    expect(amended.qty).toBe(5);
    expect(inventory.availability("widget", "east").available).toBe(0);
  });

  test("amend beyond what is on hand is rejected", async () => {
    const { inventory } = harness();
    await inventory.receive("widget", "east", 5);
    await inventory.reserve("widget", "east", 2, "alice");
    const hold = await inventory.reserve("widget", "east", 2, "bob");
    await expect(inventory.amend("widget", "east", hold.id, 4)).rejects.toBeInstanceOf(InsufficientStockError);
  });

  test("confirm ships the held stock", async () => {
    const { inventory } = harness();
    await inventory.receive("widget", "east", 5);
    const hold = await inventory.reserve("widget", "east", 2, "alice");
    await inventory.confirm("widget", "east", hold.id);
    expect(inventory.availability("widget", "east")).toMatchObject({ onHand: 3, reserved: 0, available: 3 });
  });

  test("expired holds stop counting and can be swept", async () => {
    const { inventory, clock } = harness({ holdTtlMs: 1_000 });
    await inventory.receive("widget", "east", 5);
    await inventory.reserve("widget", "east", 2, "alice");
    await inventory.reserve("widget", "east", 1, "bob", { ttlMs: 10_000 });
    clock.advance(1_000);
    expect(inventory.availability("widget", "east").reserved).toBe(1);
    expect(await inventory.expireHolds()).toBe(1);
    expect(inventory.holds("widget", "east").map((h) => h.owner)).toEqual(["bob"]);
    expect(inventory.events({ type: "expired" })).toHaveLength(1);
  });
});

describe("caching", () => {
  test("repeated availability lookups read the store once", async () => {
    const { inventory, store } = harness();
    await inventory.receive("widget", "east", 5);
    inventory.availability("widget", "east");
    const before = store.stats.reads;
    for (let i = 0; i < 20; i++) inventory.availability("widget", "east");
    expect(store.stats.reads).toBe(before);
  });

  test("a write is visible to the next lookup", async () => {
    const { inventory } = harness();
    await inventory.receive("widget", "east", 5);
    expect(inventory.availability("widget", "east").available).toBe(5);
    await inventory.reserve("widget", "east", 2, "alice");
    expect(inventory.availability("widget", "east").available).toBe(3);
  });
});

describe("events", () => {
  test("every successful operation is logged once, in order", async () => {
    const { inventory } = harness();
    await inventory.receive("widget", "east", 5);
    const hold = await inventory.reserve("widget", "east", 2, "alice");
    await inventory.amend("widget", "east", hold.id, 3);
    await inventory.release("widget", "east", hold.id);
    expect(inventory.events().map((e) => e.type)).toEqual(["received", "reserved", "amended", "released"]);
    expect(inventory.events().map((e) => e.seq)).toEqual([1, 2, 3, 4]);
  });
});

describe("snapshot and restore", () => {
  test("a snapshot can be restored into another instance", async () => {
    const source = harness();
    await source.inventory.receive("widget", "east", 5);
    await source.inventory.receive("gadget", "west", 9);
    await source.inventory.reserve("widget", "east", 2, "alice");

    const target = harness();
    target.inventory.restore(source.inventory.snapshot());
    expect(target.inventory.availability("widget", "east")).toMatchObject({ onHand: 5, reserved: 2 });
    expect(target.inventory.availability("gadget", "west").available).toBe(9);
    expect(target.inventory.events({ type: "restored" })).toHaveLength(1);
  });

  test("restore replaces what was there", async () => {
    const { inventory } = harness();
    await inventory.receive("widget", "east", 5);
    inventory.restore([]);
    expect(() => inventory.availability("widget", "east")).toThrow(UnknownItemError);
  });
});
