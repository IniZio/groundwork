import { describe, expect, test } from "bun:test";
import { TransientStoreError } from "../src/index.ts";
import { harness } from "./helpers.ts";

describe("transient store failures", () => {
  test("receive is retried", async () => {
    const { inventory, store, delays } = harness();
    store.failNextWrites(2);
    const level = await inventory.receive("widget", "east", 5);
    expect(level.onHand).toBe(5);
    expect(delays).toEqual([10, 20]);
  });

  test("receive gives up after the configured attempts", async () => {
    const { inventory, store } = harness({ attempts: 2 });
    store.failNextWrites(5);
    await expect(inventory.receive("widget", "east", 5)).rejects.toBeInstanceOf(TransientStoreError);
    expect(store.get("widget", "east")).toBeUndefined();
  });

  test("reserve is retried and reserves once", async () => {
    const { inventory, store } = harness();
    await inventory.receive("widget", "east", 10);
    store.failNextWrites(1);
    const hold = await inventory.reserve("widget", "east", 3, "alice");
    expect(hold.qty).toBe(3);
    expect(inventory.availability("widget", "east")).toMatchObject({ onHand: 10, reserved: 3, available: 7 });
    expect(inventory.holds("widget", "east")).toHaveLength(1);
  });
});
