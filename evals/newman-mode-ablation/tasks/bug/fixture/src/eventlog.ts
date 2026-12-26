import type { Clock } from "./types.ts";

export type EventType =
  | "received"
  | "reserved"
  | "released"
  | "amended"
  | "confirmed"
  | "expired"
  | "restored";

export interface StockEvent {
  seq: number;
  at: number;
  type: EventType;
  sku: string;
  warehouse: string;
  qty: number;
  holdId?: string;
}

export interface EventFilter {
  type?: EventType;
  sku?: string;
  warehouse?: string;
}

export class EventLog {
  private events: StockEvent[] = [];
  private nextSeq = 1;

  constructor(private readonly clock: Clock) {}

  get size(): number {
    return this.events.length;
  }

  append(event: Omit<StockEvent, "seq" | "at">): StockEvent {
    const stored: StockEvent = { ...event, seq: this.nextSeq++, at: this.clock.now() };
    this.events.push(stored);
    return { ...stored };
  }

  entries(filter: EventFilter = {}): StockEvent[] {
    return this.events
      .filter((event) => {
        if (filter.type !== undefined && event.type !== filter.type) return false;
        if (filter.sku !== undefined && event.sku !== filter.sku) return false;
        if (filter.warehouse !== undefined && event.warehouse !== filter.warehouse) return false;
        return true;
      })
      .map((event) => ({ ...event }));
  }

  since(seq: number): StockEvent[] {
    return this.events.filter((event) => event.seq > seq).map((event) => ({ ...event }));
  }
}
