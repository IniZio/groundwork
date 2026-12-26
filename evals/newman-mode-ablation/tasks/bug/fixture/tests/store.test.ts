import { describe, expect, test } from "bun:test";
import { ConflictError, MemoryStore, TransientStoreError, type StockRecord } from "../src/index.ts";

function record(sku: string, warehouse: string, onHand: number, version = 0): StockRecord {
  return { sku, warehouse, onHand, holds: [], version };
}

describe("MemoryStore", () => {
  test("returns undefined for unknown records", () => {
    const store = new MemoryStore();
    expect(store.get("widget", "east")).toBeUndefined();
  });

  test("write creates a record at version 1 and bumps on every write", () => {
    const store = new MemoryStore();
    const first = store.write(record("widget", "east", 5));
    expect(first.version).toBe(1);
    const second = store.write({ ...first, onHand: 7 });
    expect(second.version).toBe(2);
    expect(store.get("widget", "east")?.onHand).toBe(7);
  });

  test("write rejects a stale version", () => {
    const store = new MemoryStore();
    const first = store.write(record("widget", "east", 5));
    store.write({ ...first, onHand: 6 });
    expect(() => store.write({ ...first, onHand: 9 })).toThrow(ConflictError);
    expect(store.get("widget", "east")?.onHand).toBe(6);
  });

  test("get returns a copy, not the stored record", () => {
    const store = new MemoryStore();
    store.write(record("widget", "east", 5));
    const copy = store.get("widget", "east") as StockRecord;
    copy.onHand = 99;
    copy.version = 42;
    expect(store.get("widget", "east")?.onHand).toBe(5);
    expect(store.get("widget", "east")?.version).toBe(1);
  });

  test("list is sorted by warehouse then sku", () => {
    const store = new MemoryStore();
    store.put(record("b", "west", 1, 1));
    store.put(record("a", "west", 1, 1));
    store.put(record("z", "east", 1, 1));
    expect(store.list().map((r) => r.warehouse + "/" + r.sku)).toEqual(["east/z", "west/a", "west/b"]);
  });

  test("failNextWrites fails exactly that many writes without applying them", () => {
    const store = new MemoryStore();
    store.failNextWrites(2);
    expect(() => store.write(record("widget", "east", 5))).toThrow(TransientStoreError);
    expect(() => store.write(record("widget", "east", 5))).toThrow(TransientStoreError);
    expect(store.get("widget", "east")).toBeUndefined();
    expect(store.write(record("widget", "east", 5)).version).toBe(1);
    expect(store.stats.failedWrites).toBe(2);
    expect(store.stats.writes).toBe(1);
  });

  test("counts reads", () => {
    const store = new MemoryStore();
    store.get("widget", "east");
    store.get("widget", "east");
    expect(store.stats.reads).toBe(2);
  });
});
