import { describe, expect, test } from "bun:test";
import { readFileSync, writeFileSync } from "node:fs";
import { LinkStore, StoreVersionError } from "../src/store";
import { tmpStorePath } from "./helpers";

const record = (slug: string) => ({
  slug,
  target: "https://example.com/" + slug,
  createdAt: "2026-01-01T00:00:00.000Z",
  hits: 0,
  expiresAt: null,
});

describe("LinkStore", () => {
  test("starts empty when the file does not exist", () => {
    const store = LinkStore.open(tmpStorePath());
    expect(store.count()).toBe(0);
    expect(store.all()).toEqual([]);
  });

  test("persists inserts across a reopen", () => {
    const path = tmpStorePath();
    LinkStore.open(path).insert(record("abc"));
    const reopened = LinkStore.open(path);
    expect(reopened.has("abc")).toBe(true);
    expect(reopened.get("abc")).toEqual(record("abc"));
  });

  test("removes links", () => {
    const path = tmpStorePath();
    const store = LinkStore.open(path);
    store.insert(record("abc"));
    expect(store.remove("abc")).toBe(true);
    expect(store.remove("abc")).toBe(false);
    expect(LinkStore.open(path).count()).toBe(0);
  });

  test("counts hits and persists them", () => {
    const path = tmpStorePath();
    const store = LinkStore.open(path);
    store.insert(record("abc"));
    store.recordHit("abc");
    store.recordHit("abc");
    expect(LinkStore.open(path).get("abc")?.hits).toBe(2);
  });

  test("writes a versioned file keyed by slug", () => {
    const path = tmpStorePath();
    LinkStore.open(path).insert(record("abc"));
    expect(JSON.parse(readFileSync(path, "utf8"))).toEqual({ version: 2, links: { abc: record("abc") } });
  });

  test("lists by creation time, then slug", () => {
    const store = LinkStore.open(tmpStorePath());
    store.insert({ ...record("zzz"), createdAt: "2026-01-01T00:00:00.000Z" });
    store.insert({ ...record("bbb"), createdAt: "2026-02-01T00:00:00.000Z" });
    store.insert({ ...record("aaa"), createdAt: "2026-02-01T00:00:00.000Z" });
    expect(store.all().map((link) => link.slug)).toEqual(["zzz", "aaa", "bbb"]);
  });

  test("refuses a version 1 file", () => {
    const path = tmpStorePath();
    writeFileSync(path, JSON.stringify([{ slug: "abc", target: "https://example.com/abc", createdAt: "2026-01-01T00:00:00.000Z", hits: 3 }]));
    expect(() => LinkStore.open(path)).toThrow(StoreVersionError);
  });

  test("refuses a file it cannot read", () => {
    const path = tmpStorePath();
    writeFileSync(path, "{ not json");
    expect(() => LinkStore.open(path)).toThrow();
    writeFileSync(path, JSON.stringify({ unexpected: true }));
    expect(() => LinkStore.open(path)).toThrow(StoreVersionError);
  });
});
