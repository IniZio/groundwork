import { recordKey, reservedQty, type StockRecord } from "./types.ts";

export interface SnapshotChange {
  sku: string;
  warehouse: string;
  onHandDelta: number;
  reservedDelta: number;
  holdsAdded: string[];
  holdsRemoved: string[];
}

export interface WarehouseSummary {
  warehouse: string;
  skus: number;
  onHand: number;
  reserved: number;
}

const EMPTY = { onHand: 0, holds: [] as StockRecord["holds"] };

function index(snapshot: StockRecord[]): Map<string, StockRecord> {
  const map = new Map<string, StockRecord>();
  for (const record of snapshot) map.set(recordKey(record.sku, record.warehouse), record);
  return map;
}

export function diffSnapshots(before: StockRecord[], after: StockRecord[]): SnapshotChange[] {
  const old = index(before);
  const next = index(after);
  const keys = [...new Set([...old.keys(), ...next.keys()])].sort();
  const changes: SnapshotChange[] = [];
  for (const key of keys) {
    const a = old.get(key);
    const b = next.get(key);
    const identity = (b ?? a) as StockRecord;
    const left = a ?? { ...identity, ...EMPTY };
    const right = b ?? { ...identity, ...EMPTY };
    const leftIds = new Set(left.holds.map((hold) => hold.id));
    const rightIds = new Set(right.holds.map((hold) => hold.id));
    const change: SnapshotChange = {
      sku: identity.sku,
      warehouse: identity.warehouse,
      onHandDelta: right.onHand - left.onHand,
      reservedDelta: reservedQty(right) - reservedQty(left),
      holdsAdded: [...rightIds].filter((id) => !leftIds.has(id)).sort(),
      holdsRemoved: [...leftIds].filter((id) => !rightIds.has(id)).sort(),
    };
    if (
      change.onHandDelta !== 0 ||
      change.reservedDelta !== 0 ||
      change.holdsAdded.length > 0 ||
      change.holdsRemoved.length > 0
    ) {
      changes.push(change);
    }
  }
  return changes;
}

export function summarize(snapshot: StockRecord[]): WarehouseSummary[] {
  const byWarehouse = new Map<string, WarehouseSummary>();
  for (const record of snapshot) {
    let summary = byWarehouse.get(record.warehouse);
    if (!summary) {
      summary = { warehouse: record.warehouse, skus: 0, onHand: 0, reserved: 0 };
      byWarehouse.set(record.warehouse, summary);
    }
    summary.skus++;
    summary.onHand += record.onHand;
    summary.reserved += reservedQty(record);
  }
  return [...byWarehouse.values()].sort((a, b) => (a.warehouse < b.warehouse ? -1 : 1));
}

export function lowStock(snapshot: StockRecord[], threshold: number): StockRecord[] {
  return snapshot.filter((record) => record.onHand - reservedQty(record) <= threshold);
}
