import { describe, expect, test } from "bun:test";
import { EventLog, ManualClock } from "../src/index.ts";

describe("EventLog", () => {
  test("numbers events from 1 and stamps them with the clock", () => {
    const clock = new ManualClock(500);
    const log = new EventLog(clock);
    log.append({ type: "received", sku: "widget", warehouse: "east", qty: 5 });
    clock.advance(10);
    const second = log.append({ type: "reserved", sku: "widget", warehouse: "east", qty: 2, holdId: "h1" });
    expect(second.seq).toBe(2);
    expect(second.at).toBe(510);
    expect(log.entries().map((e) => e.seq)).toEqual([1, 2]);
  });

  test("filters by type, sku and warehouse", () => {
    const log = new EventLog(new ManualClock());
    log.append({ type: "received", sku: "widget", warehouse: "east", qty: 5 });
    log.append({ type: "received", sku: "gadget", warehouse: "west", qty: 5 });
    log.append({ type: "reserved", sku: "widget", warehouse: "east", qty: 1, holdId: "h1" });
    expect(log.entries({ type: "received" })).toHaveLength(2);
    expect(log.entries({ sku: "widget" })).toHaveLength(2);
    expect(log.entries({ warehouse: "west", type: "received" })).toHaveLength(1);
    expect(log.since(2)).toHaveLength(1);
  });

  test("entries are copies", () => {
    const log = new EventLog(new ManualClock());
    log.append({ type: "received", sku: "widget", warehouse: "east", qty: 5 });
    log.entries()[0].qty = 99;
    expect(log.entries()[0].qty).toBe(5);
  });
});
