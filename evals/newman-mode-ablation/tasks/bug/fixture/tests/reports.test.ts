import { describe, expect, test } from "bun:test";
import { diffSnapshots, lowStock, summarize, type StockRecord } from "../src/index.ts";

function rec(sku: string, warehouse: string, onHand: number, holds: Array<[string, number]> = []): StockRecord {
  return {
    sku,
    warehouse,
    onHand,
    version: 1,
    holds: holds.map(([id, qty]) => ({ id, qty, owner: "someone", expiresAt: 0 })),
  };
}

describe("reports", () => {
  test("diffSnapshots reports on-hand and reservation changes", () => {
    const before = [rec("widget", "east", 5, [["h1", 2]]), rec("gadget", "west", 3)];
    const after = [rec("widget", "east", 4, [["h2", 3]]), rec("gadget", "west", 3)];
    expect(diffSnapshots(before, after)).toEqual([
      {
        sku: "widget",
        warehouse: "east",
        onHandDelta: -1,
        reservedDelta: 1,
        holdsAdded: ["h2"],
        holdsRemoved: ["h1"],
      },
    ]);
  });

  test("diffSnapshots handles records that appear or disappear", () => {
    const changes = diffSnapshots([rec("old", "east", 2)], [rec("new", "east", 7, [["h1", 1]])]);
    expect(changes.map((c) => [c.sku, c.onHandDelta, c.reservedDelta])).toEqual([
      ["new", 7, 1],
      ["old", -2, 0],
    ]);
  });

  test("identical snapshots produce no changes", () => {
    const snapshot = [rec("widget", "east", 5, [["h1", 2]])];
    expect(diffSnapshots(snapshot, [rec("widget", "east", 5, [["h1", 2]])])).toEqual([]);
  });

  test("summarize totals per warehouse", () => {
    const snapshot = [rec("a", "east", 5, [["h1", 2]]), rec("b", "east", 1), rec("a", "west", 4)];
    expect(summarize(snapshot)).toEqual([
      { warehouse: "east", skus: 2, onHand: 6, reserved: 2 },
      { warehouse: "west", skus: 1, onHand: 4, reserved: 0 },
    ]);
  });

  test("lowStock lists items at or under the threshold", () => {
    const snapshot = [rec("a", "east", 5, [["h1", 4]]), rec("b", "east", 9)];
    expect(lowStock(snapshot, 1).map((r) => r.sku)).toEqual(["a"]);
  });
});
