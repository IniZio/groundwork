import { describe, expect, test } from "bun:test";
import { ManualClock, TtlCache } from "../src/index.ts";

describe("TtlCache", () => {
  test("returns what was stored until the ttl passes", () => {
    const clock = new ManualClock();
    const cache = new TtlCache<number>({ ttlMs: 100, maxEntries: 10, clock });
    cache.set("a", 1);
    clock.advance(99);
    expect(cache.get("a")).toBe(1);
    clock.advance(1);
    expect(cache.get("a")).toBeUndefined();
    expect(cache.size).toBe(0);
  });

  test("evicts the least recently used entry", () => {
    const clock = new ManualClock();
    const cache = new TtlCache<number>({ ttlMs: 100, maxEntries: 2, clock });
    cache.set("a", 1);
    cache.set("b", 2);
    expect(cache.get("a")).toBe(1);
    cache.set("c", 3);
    expect(cache.get("b")).toBeUndefined();
    expect(cache.get("a")).toBe(1);
    expect(cache.get("c")).toBe(3);
    expect(cache.stats.evictions).toBe(1);
  });

  test("delete and clear drop entries", () => {
    const clock = new ManualClock();
    const cache = new TtlCache<number>({ ttlMs: 100, maxEntries: 10, clock });
    cache.set("a", 1);
    cache.set("b", 2);
    expect(cache.delete("a")).toBe(true);
    expect(cache.get("a")).toBeUndefined();
    cache.clear();
    expect(cache.size).toBe(0);
  });

  test("tracks hits and misses", () => {
    const clock = new ManualClock();
    const cache = new TtlCache<number>({ ttlMs: 100, maxEntries: 10, clock });
    cache.get("a");
    cache.set("a", 1);
    cache.get("a");
    cache.get("a");
    expect(cache.stats.hits).toBe(2);
    expect(cache.stats.misses).toBe(1);
  });
});
