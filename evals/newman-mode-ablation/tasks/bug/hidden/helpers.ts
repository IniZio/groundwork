import { Inventory, ManualClock, MemoryStore } from "../src/index.ts";

export function make(options: { cacheTtlMs?: number; cacheMaxEntries?: number; holdTtlMs?: number; attempts?: number; prefix?: string } = {}) {
  const clock = new ManualClock(5_000_000);
  const store = new MemoryStore();
  const delays: number[] = [];
  let counter = 0;
  const prefix = options.prefix ?? "h";
  const inventory = new Inventory({
    store,
    clock,
    cacheTtlMs: options.cacheTtlMs ?? 5_000,
    cacheMaxEntries: options.cacheMaxEntries ?? 1_000,
    holdTtlMs: options.holdTtlMs ?? 600_000,
    nextId: () => prefix + "-" + ++counter,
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

export function types(inventory: Inventory): string[] {
  return inventory.events().map((event) => event.type);
}
