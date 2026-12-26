import { Inventory, ManualClock, MemoryStore } from "../src/index.ts";

export interface Harness {
  inventory: Inventory;
  store: MemoryStore;
  clock: ManualClock;
  delays: number[];
}

export function harness(options: { cacheTtlMs?: number; holdTtlMs?: number; attempts?: number } = {}): Harness {
  const clock = new ManualClock(1_000_000);
  const store = new MemoryStore();
  const delays: number[] = [];
  let counter = 0;
  const inventory = new Inventory({
    store,
    clock,
    cacheTtlMs: options.cacheTtlMs ?? 5_000,
    holdTtlMs: options.holdTtlMs ?? 60_000,
    nextId: () => "hold-" + ++counter,
    retry: {
      attempts: options.attempts ?? 3,
      baseDelayMs: 10,
      sleep: async (ms: number) => {
        delays.push(ms);
      },
    },
  });
  return { inventory, store, clock, delays };
}
