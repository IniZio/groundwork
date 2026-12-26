import { TtlCache } from "./cache.ts";
import { systemClock } from "./clock.ts";
import {
  InsufficientStockError,
  InvalidQuantityError,
  UnknownHoldError,
  UnknownItemError,
} from "./errors.ts";
import { EventLog, type EventFilter, type StockEvent } from "./eventlog.ts";
import { retry, type RetryOptions } from "./retry.ts";
import { MemoryStore } from "./store.ts";
import {
  recordKey,
  reservedQty,
  type Availability,
  type Clock,
  type Hold,
  type StockRecord,
} from "./types.ts";

export interface InventoryOptions {
  store?: MemoryStore;
  clock?: Clock;
  log?: EventLog;
  cacheTtlMs?: number;
  cacheMaxEntries?: number;
  holdTtlMs?: number;
  retry?: Partial<RetryOptions>;
  nextId?: () => string;
}

export interface ReserveOptions {
  ttlMs?: number;
}

const DEFAULT_CACHE_TTL_MS = 5_000;
const DEFAULT_CACHE_MAX_ENTRIES = 1_000;
const DEFAULT_HOLD_TTL_MS = 15 * 60 * 1_000;

function assertQuantity(qty: number): void {
  if (!Number.isInteger(qty) || qty <= 0) throw new InvalidQuantityError(qty);
}

export class Inventory {
  readonly store: MemoryStore;
  readonly log: EventLog;
  private readonly clock: Clock;
  private readonly cache: TtlCache<StockRecord>;
  private readonly holdTtlMs: number;
  private readonly retryOptions: Partial<RetryOptions>;
  private readonly nextId: () => string;

  constructor(options: InventoryOptions = {}) {
    this.clock = options.clock ?? systemClock;
    this.store = options.store ?? new MemoryStore();
    this.log = options.log ?? new EventLog(this.clock);
    this.cache = new TtlCache<StockRecord>({
      ttlMs: options.cacheTtlMs ?? DEFAULT_CACHE_TTL_MS,
      maxEntries: options.cacheMaxEntries ?? DEFAULT_CACHE_MAX_ENTRIES,
      clock: this.clock,
    });
    this.holdTtlMs = options.holdTtlMs ?? DEFAULT_HOLD_TTL_MS;
    this.retryOptions = options.retry ?? {};
    this.nextId = options.nextId ?? (() => crypto.randomUUID());
  }

  private load(sku: string, warehouse: string): StockRecord {
    const record = this.store.get(sku, warehouse);
    if (!record) throw new UnknownItemError(sku, warehouse);
    return record;
  }

  private peek(sku: string, warehouse: string): StockRecord {
    const key = recordKey(sku, warehouse);
    const cached = this.cache.get(key);
    if (cached) return cached;
    const record = this.load(sku, warehouse);
    this.cache.set(key, record);
    return record;
  }

  private invalidate(sku: string, warehouse: string): void {
    this.cache.delete(recordKey(sku, warehouse));
  }

  availability(sku: string, warehouse: string): Availability {
    const record = this.peek(sku, warehouse);
    const reserved = reservedQty(record, this.clock.now());
    return {
      sku: record.sku,
      warehouse: record.warehouse,
      onHand: record.onHand,
      reserved,
      available: record.onHand - reserved,
    };
  }

  holds(sku: string, warehouse: string): Hold[] {
    const record = this.peek(sku, warehouse);
    const now = this.clock.now();
    return record.holds.filter((hold) => hold.expiresAt > now).map((hold) => ({ ...hold }));
  }

  async receive(sku: string, warehouse: string, qty: number): Promise<Availability> {
    assertQuantity(qty);
    await retry(() => {
      const record: StockRecord = this.store.get(sku, warehouse) ?? {
        sku,
        warehouse,
        onHand: 0,
        holds: [],
        version: 0,
      };
      record.onHand += qty;
      this.store.write(record);
    }, this.retryOptions);
    this.invalidate(sku, warehouse);
    this.log.append({ type: "received", sku, warehouse, qty });
    return this.availability(sku, warehouse);
  }

  async reserve(
    sku: string,
    warehouse: string,
    qty: number,
    owner: string,
    options: ReserveOptions = {},
  ): Promise<Hold> {
    assertQuantity(qty);
    const hold: Hold = {
      id: this.nextId(),
      qty,
      owner,
      expiresAt: this.clock.now() + (options.ttlMs ?? this.holdTtlMs),
    };
    await retry(() => {
      const record = this.load(sku, warehouse);
      const available = record.onHand - reservedQty(record, this.clock.now());
      if (available < qty) throw new InsufficientStockError(sku, warehouse, qty, available);
      record.holds = [...record.holds, hold];
      this.store.write(record);
    }, this.retryOptions);
    this.invalidate(sku, warehouse);
    this.log.append({ type: "reserved", sku, warehouse, qty, holdId: hold.id });
    return { ...hold };
  }

  async release(sku: string, warehouse: string, holdId: string): Promise<Hold> {
    const released = await retry(() => {
      const record = this.load(sku, warehouse);
      const index = record.holds.findIndex((hold) => hold.id === holdId);
      if (index === -1) throw new UnknownHoldError(holdId);
      const [hold] = record.holds.splice(index, 1);
      this.store.write(record);
      return hold;
    }, this.retryOptions);
    this.invalidate(sku, warehouse);
    this.log.append({ type: "released", sku, warehouse, qty: released.qty, holdId });
    return { ...released };
  }

  async amend(sku: string, warehouse: string, holdId: string, qty: number): Promise<Hold> {
    assertQuantity(qty);
    const amended = await retry(() => {
      const record = this.load(sku, warehouse);
      const hold = record.holds.find((candidate) => candidate.id === holdId);
      if (!hold) throw new UnknownHoldError(holdId);
      const previous = hold.qty;
      hold.qty = qty;
      const reserved = reservedQty(record, this.clock.now());
      if (reserved > record.onHand) {
        throw new InsufficientStockError(sku, warehouse, qty, record.onHand - reserved + previous);
      }
      this.store.write(record);
      return hold;
    }, this.retryOptions);
    this.invalidate(sku, warehouse);
    this.log.append({ type: "amended", sku, warehouse, qty, holdId });
    return { ...amended };
  }

  async confirm(sku: string, warehouse: string, holdId: string): Promise<Hold> {
    const confirmed = await retry(() => {
      const record = this.load(sku, warehouse);
      const index = record.holds.findIndex((hold) => hold.id === holdId);
      if (index === -1) throw new UnknownHoldError(holdId);
      const [hold] = record.holds.splice(index, 1);
      record.onHand -= hold.qty;
      this.store.write(record);
      return hold;
    }, this.retryOptions);
    this.invalidate(sku, warehouse);
    this.log.append({ type: "confirmed", sku, warehouse, qty: confirmed.qty, holdId });
    return { ...confirmed };
  }

  async expireHolds(): Promise<number> {
    let count = 0;
    for (const listed of this.store.list()) {
      const now = this.clock.now();
      if (!listed.holds.some((hold) => hold.expiresAt <= now)) continue;
      const expired = await retry(() => {
        const record = this.load(listed.sku, listed.warehouse);
        const gone = record.holds.filter((hold) => hold.expiresAt <= now);
        record.holds = record.holds.filter((hold) => hold.expiresAt > now);
        this.store.write(record);
        return gone;
      }, this.retryOptions);
      this.invalidate(listed.sku, listed.warehouse);
      for (const hold of expired) {
        this.log.append({
          type: "expired",
          sku: listed.sku,
          warehouse: listed.warehouse,
          qty: hold.qty,
          holdId: hold.id,
        });
        count++;
      }
    }
    return count;
  }

  snapshot(): StockRecord[] {
    return this.store.list();
  }

  restore(records: StockRecord[]): void {
    this.store.clear();
    for (const record of records) this.store.put(record);
    this.cache.clear();
    this.log.append({ type: "restored", sku: "*", warehouse: "*", qty: records.length });
  }

  events(filter: EventFilter = {}): StockEvent[] {
    return this.log.entries(filter);
  }
}
