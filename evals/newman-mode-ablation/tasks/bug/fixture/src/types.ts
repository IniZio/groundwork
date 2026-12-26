export interface Hold {
  id: string;
  qty: number;
  owner: string;
  expiresAt: number;
}

export interface StockRecord {
  sku: string;
  warehouse: string;
  onHand: number;
  holds: Hold[];
  version: number;
}

export interface Availability {
  sku: string;
  warehouse: string;
  onHand: number;
  reserved: number;
  available: number;
}

export interface Clock {
  now(): number;
}

export function recordKey(sku: string, warehouse: string): string {
  return warehouse + "/" + sku;
}

export function reservedQty(record: StockRecord, now?: number): number {
  let total = 0;
  for (const hold of record.holds) {
    if (now === undefined || hold.expiresAt > now) total += hold.qty;
  }
  return total;
}
