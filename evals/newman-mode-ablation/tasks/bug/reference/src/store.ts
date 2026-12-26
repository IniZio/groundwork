import { ConflictError, TransientStoreError } from "./errors.ts";
import { recordKey, type StockRecord } from "./types.ts";

function detach(record: StockRecord): StockRecord {
  return { ...record, holds: record.holds.map((hold) => ({ ...hold })) };
}

export interface StoreStats {
  reads: number;
  writes: number;
  failedWrites: number;
}

export class MemoryStore {
  private records = new Map<string, StockRecord>();
  private pendingFailures = 0;
  readonly stats: StoreStats = { reads: 0, writes: 0, failedWrites: 0 };

  get size(): number {
    return this.records.size;
  }

  get(sku: string, warehouse: string): StockRecord | undefined {
    this.stats.reads++;
    const record = this.records.get(recordKey(sku, warehouse));
    return record ? detach(record) : undefined;
  }

  list(): StockRecord[] {
    const all = [...this.records.values()].map((record) => detach(record));
    all.sort((a, b) => {
      if (a.warehouse !== b.warehouse) return a.warehouse < b.warehouse ? -1 : 1;
      if (a.sku !== b.sku) return a.sku < b.sku ? -1 : 1;
      return 0;
    });
    return all;
  }

  put(record: StockRecord): void {
    this.records.set(recordKey(record.sku, record.warehouse), detach(record));
  }

  write(record: StockRecord): StockRecord {
    if (this.pendingFailures > 0) {
      this.pendingFailures--;
      this.stats.failedWrites++;
      throw new TransientStoreError("store temporarily unavailable");
    }
    const key = recordKey(record.sku, record.warehouse);
    const current = this.records.get(key);
    const currentVersion = current ? current.version : 0;
    if (record.version !== currentVersion) {
      throw new ConflictError(key, record.version, currentVersion);
    }
    const stored = { ...detach(record), version: currentVersion + 1 };
    this.records.set(key, stored);
    this.stats.writes++;
    return detach(stored);
  }

  clear(): void {
    this.records.clear();
  }

  failNextWrites(count: number): void {
    this.pendingFailures = Math.max(0, Math.floor(count));
  }
}
