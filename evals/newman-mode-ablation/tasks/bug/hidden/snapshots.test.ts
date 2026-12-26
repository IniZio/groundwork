import { describe, expect, test } from "bun:test";
import { diffSnapshots } from "../src/index.ts";
import { make } from "./helpers.ts";

describe("guarantee 3: snapshots are point-in-time and detached", () => {
  test("a snapshot taken before a reserve does not gain the hold", async () => {
    const { inventory } = make();
    await inventory.receive("widget", "east", 10);
    const before = inventory.snapshot();
    await inventory.reserve("widget", "east", 3, "order-1");
    expect(before[0].holds).toHaveLength(0);
    expect(inventory.snapshot()[0].holds).toHaveLength(1);
  });

  test("a snapshot taken before a release keeps the hold", async () => {
    const { inventory } = make();
    await inventory.receive("widget", "east", 10);
    const hold = await inventory.reserve("widget", "east", 3, "order-1");
    const before = inventory.snapshot();
    await inventory.release("widget", "east", hold.id);
    expect(before[0].holds.map((h) => h.id)).toEqual([hold.id]);
    expect(inventory.snapshot()[0].holds).toHaveLength(0);
  });

  test("a snapshot taken before an amend keeps the old quantity", async () => {
    const { inventory } = make();
    await inventory.receive("widget", "east", 10);
    const hold = await inventory.reserve("widget", "east", 3, "order-1");
    const before = inventory.snapshot();
    await inventory.amend("widget", "east", hold.id, 7);
    expect(before[0].holds[0].qty).toBe(3);
    expect(inventory.snapshot()[0].holds[0].qty).toBe(7);
  });

  test("a snapshot taken before a confirm keeps hold and on-hand", async () => {
    const { inventory } = make();
    await inventory.receive("widget", "east", 10);
    const hold = await inventory.reserve("widget", "east", 3, "order-1");
    const before = inventory.snapshot();
    await inventory.confirm("widget", "east", hold.id);
    expect(before[0].onHand).toBe(10);
    expect(before[0].holds).toHaveLength(1);
  });

  test("the nightly audit diff reports reservation changes", async () => {
    const { inventory } = make();
    await inventory.receive("widget", "east", 10);
    await inventory.receive("gadget", "west", 4);
    const kept = await inventory.reserve("widget", "east", 2, "order-1");
    const dropped = await inventory.reserve("gadget", "west", 1, "order-2");
    const before = inventory.snapshot();

    const added = await inventory.reserve("widget", "east", 3, "order-3");
    await inventory.amend("widget", "east", kept.id, 4);
    await inventory.release("gadget", "west", dropped.id);
    await inventory.receive("gadget", "west", 6);
    const after = inventory.snapshot();

    expect(diffSnapshots(before, after)).toEqual([
      { sku: "widget", warehouse: "east", onHandDelta: 0, reservedDelta: 5, holdsAdded: [added.id], holdsRemoved: [] },
      { sku: "gadget", warehouse: "west", onHandDelta: 6, reservedDelta: -1, holdsAdded: [], holdsRemoved: [dropped.id] },
    ]);
  });

  test("mutating a snapshot does not change the inventory", async () => {
    const { inventory } = make();
    await inventory.receive("widget", "east", 10);
    const hold = await inventory.reserve("widget", "east", 3, "order-1");
    const snapshot = inventory.snapshot();
    snapshot[0].onHand = 0;
    snapshot[0].holds[0].qty = 9;
    snapshot[0].holds.push({ id: "intruder", qty: 1, owner: "nobody", expiresAt: Number.MAX_SAFE_INTEGER });
    expect(inventory.availability("widget", "east")).toMatchObject({ onHand: 10, reserved: 3, available: 7 });
    expect(inventory.holds("widget", "east")).toEqual([hold]);
    expect(inventory.snapshot()[0].holds).toHaveLength(1);
  });

  test("mutating what holds() and availability() return does not change the inventory", async () => {
    const { inventory } = make();
    await inventory.receive("widget", "east", 10);
    await inventory.reserve("widget", "east", 3, "order-1");
    const listed = inventory.holds("widget", "east");
    listed[0].qty = 9;
    listed.pop();
    inventory.availability("widget", "east").onHand = 0;
    expect(inventory.availability("widget", "east")).toMatchObject({ onHand: 10, reserved: 3, available: 7 });
    expect(inventory.holds("widget", "east")).toHaveLength(1);
  });
});
