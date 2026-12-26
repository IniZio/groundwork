import { describe, expect, test } from "bun:test";
import { make } from "./helpers.ts";

async function live() {
  const env = make({ prefix: "live" });
  await env.inventory.receive("widget", "east", 10);
  const hold = await env.inventory.reserve("widget", "east", 2, "order-1");
  return { ...env, hold };
}

describe("guarantee 4: restore copies its input and instances stay separate", () => {
  test("changing the records after restore does not change the instance", async () => {
    const source = await live();
    const records = source.inventory.snapshot();
    const copy = make({ prefix: "copy" });
    copy.inventory.restore(records);
    records[0].onHand = 0;
    records[0].holds[0].qty = 9;
    records[0].holds.push({ id: "intruder", qty: 1, owner: "nobody", expiresAt: Number.MAX_SAFE_INTEGER });
    expect(copy.inventory.availability("widget", "east")).toMatchObject({ onHand: 10, reserved: 2, available: 8 });
    expect(copy.inventory.holds("widget", "east")).toHaveLength(1);
  });

  test("a reservation in the planning copy does not touch the live instance", async () => {
    const source = await live();
    source.inventory.availability("widget", "east");
    const planning = make({ prefix: "plan" });
    planning.inventory.restore(source.inventory.snapshot());
    await planning.inventory.reserve("widget", "east", 5, "what-if");
    expect(planning.inventory.availability("widget", "east").reserved).toBe(7);
    expect(source.inventory.availability("widget", "east")).toMatchObject({ reserved: 2, available: 8 });
    expect(source.inventory.snapshot()[0].holds).toHaveLength(1);
  });

  test("amending a restored hold in the planning copy does not touch the live instance", async () => {
    const source = await live();
    const planning = make({ prefix: "plan" });
    planning.inventory.restore(source.inventory.snapshot());
    await planning.inventory.amend("widget", "east", source.hold.id, 8);
    expect(planning.inventory.availability("widget", "east").reserved).toBe(8);
    expect(source.inventory.availability("widget", "east").reserved).toBe(2);
    expect(source.inventory.holds("widget", "east")[0].qty).toBe(2);
  });

  test("releasing a restored hold in the planning copy does not touch the live instance", async () => {
    const source = await live();
    const planning = make({ prefix: "plan" });
    planning.inventory.restore(source.inventory.snapshot());
    await planning.inventory.release("widget", "east", source.hold.id);
    expect(planning.inventory.availability("widget", "east").reserved).toBe(0);
    expect(source.inventory.availability("widget", "east").reserved).toBe(2);
    await source.inventory.release("widget", "east", source.hold.id);
    expect(source.inventory.availability("widget", "east").reserved).toBe(0);
  });

  test("two instances restored from the same records are independent", async () => {
    const source = await live();
    const records = source.inventory.snapshot();
    const first = make({ prefix: "a" });
    const second = make({ prefix: "b" });
    first.inventory.restore(records);
    second.inventory.restore(records);
    await first.inventory.release("widget", "east", source.hold.id);
    await second.inventory.amend("widget", "east", source.hold.id, 6);
    expect(first.inventory.availability("widget", "east").reserved).toBe(0);
    expect(second.inventory.availability("widget", "east").reserved).toBe(6);
    expect(records[0].holds.map((h) => h.qty)).toEqual([2]);
  });
});
