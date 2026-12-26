import { describe, expect, test } from "bun:test";
import { ConflictError, MemoryStore, type StockRecord } from "../src/index.ts";

function seeded(): MemoryStore {
  const store = new MemoryStore();
  store.put({
    sku: "widget",
    warehouse: "east",
    onHand: 10,
    version: 1,
    holds: [{ id: "h1", qty: 2, owner: "order-1", expiresAt: 10 }],
  });
  return store;
}

function stored(store: MemoryStore): StockRecord {
  return store.get("widget", "east") as StockRecord;
}

describe("store boundary (docs/architecture.md): records never cross by reference", () => {
  test("what get hands out is detached, holds included", () => {
    const store = seeded();
    const record = stored(store);
    record.onHand = 0;
    record.holds[0].qty = 9;
    record.holds.push({ id: "h2", qty: 1, owner: "x", expiresAt: 10 });
    expect(stored(store)).toEqual({
      sku: "widget",
      warehouse: "east",
      onHand: 10,
      version: 1,
      holds: [{ id: "h1", qty: 2, owner: "order-1", expiresAt: 10 }],
    });
  });

  test("what list hands out is detached, holds included", () => {
    const store = seeded();
    const [record] = store.list();
    record.holds[0].qty = 9;
    record.holds.length = 0;
    expect(stored(store).holds).toEqual([{ id: "h1", qty: 2, owner: "order-1", expiresAt: 10 }]);
    expect(store.list()[0].holds).toHaveLength(1);
  });

  test("what put and write take in is copied", () => {
    const store = new MemoryStore();
    const input: StockRecord = {
      sku: "widget",
      warehouse: "east",
      onHand: 10,
      version: 1,
      holds: [{ id: "h1", qty: 2, owner: "order-1", expiresAt: 10 }],
    };
    store.put(input);
    input.holds[0].qty = 9;
    input.holds.push({ id: "h2", qty: 1, owner: "x", expiresAt: 10 });
    expect(stored(store).holds).toEqual([{ id: "h1", qty: 2, owner: "order-1", expiresAt: 10 }]);

    const working = stored(store);
    working.holds.push({ id: "h3", qty: 3, owner: "y", expiresAt: 10 });
    store.write(working);
    working.holds[1].qty = 99;
    working.holds.pop();
    expect(stored(store).holds.map((h) => [h.id, h.qty])).toEqual([
      ["h1", 2],
      ["h3", 3],
    ]);
  });

  test("documented write semantics are unchanged", () => {
    const store = seeded();
    const first = stored(store);
    const written = store.write({ ...first, onHand: 11 });
    expect(written.version).toBe(2);
    expect(() => store.write({ ...first, onHand: 12 })).toThrow(ConflictError);
    expect(stored(store).onHand).toBe(11);
    expect(store.list().map((r) => r.sku)).toEqual(["widget"]);
  });
});
