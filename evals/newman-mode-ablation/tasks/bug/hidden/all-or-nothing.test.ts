import { describe, expect, test } from "bun:test";
import { InsufficientStockError, TransientStoreError, UnknownHoldError } from "../src/index.ts";
import { make, types } from "./helpers.ts";

describe("guarantee 1: a rejected operation changes nothing", () => {
  test("a rejected amend leaves the hold at its old quantity", async () => {
    const { inventory } = make();
    await inventory.receive("widget", "east", 5);
    await inventory.reserve("widget", "east", 2, "order-1");
    const hold = await inventory.reserve("widget", "east", 2, "order-2");
    await expect(inventory.amend("widget", "east", hold.id, 4)).rejects.toBeInstanceOf(InsufficientStockError);
    expect(inventory.holds("widget", "east").find((h) => h.id === hold.id)?.qty).toBe(2);
    expect(inventory.availability("widget", "east")).toMatchObject({ onHand: 5, reserved: 4, available: 1 });
    expect(inventory.events({ type: "amended" })).toHaveLength(0);
  });

  test("a rejected amend does not block a later reservation that fits", async () => {
    const { inventory } = make();
    await inventory.receive("widget", "east", 5);
    const hold = await inventory.reserve("widget", "east", 2, "order-1");
    await expect(inventory.amend("widget", "east", hold.id, 9)).rejects.toBeInstanceOf(InsufficientStockError);
    const second = await inventory.reserve("widget", "east", 3, "order-2");
    expect(second.qty).toBe(3);
    expect(inventory.availability("widget", "east").available).toBe(0);
  });

  test("a rejected reserve leaves holds and the log alone", async () => {
    const { inventory, delays } = make();
    await inventory.receive("widget", "east", 5);
    await inventory.reserve("widget", "east", 4, "order-1");
    await expect(inventory.reserve("widget", "east", 2, "order-2")).rejects.toBeInstanceOf(InsufficientStockError);
    expect(delays).toEqual([]);
    expect(inventory.holds("widget", "east")).toHaveLength(1);
    expect(types(inventory)).toEqual(["received", "reserved"]);
  });

  test("releasing an unknown hold rejects and changes nothing", async () => {
    const { inventory } = make();
    await inventory.receive("widget", "east", 5);
    await inventory.reserve("widget", "east", 4, "order-1");
    await expect(inventory.release("widget", "east", "missing")).rejects.toBeInstanceOf(UnknownHoldError);
    expect(inventory.availability("widget", "east").reserved).toBe(4);
  });

  test("a snapshot taken after a failed operation equals one taken before it", async () => {
    const { inventory, store } = make({ attempts: 2 });
    await inventory.receive("widget", "east", 10);
    const a = await inventory.reserve("widget", "east", 2, "order-1");
    const before = JSON.stringify(inventory.snapshot());
    await expect(inventory.amend("widget", "east", a.id, 50)).rejects.toBeInstanceOf(InsufficientStockError);
    store.failNextWrites(5);
    await expect(inventory.reserve("widget", "east", 1, "order-2")).rejects.toBeInstanceOf(TransientStoreError);
    await expect(inventory.release("widget", "east", a.id)).rejects.toBeInstanceOf(TransientStoreError);
    store.failNextWrites(0);
    expect(JSON.stringify(inventory.snapshot())).toBe(before);
  });
});
