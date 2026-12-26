import { expect, test } from "bun:test";
import { mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";
import * as api from "../src/index.ts";
import { freshDir } from "./helpers/util.ts";

const open = (dir: string, options?: any): any => (api as any).openQueue(dir, options);

async function codeOf(fn: () => unknown): Promise<string | undefined> {
  try {
    await fn();
  } catch (error) {
    return error instanceof (api as any).JobqError ? (error as any).code : "not a JobqError: " + String(error);
  }
  return undefined;
}

test("same key returns the same job and stores one", async () => {
  const dir = freshDir();
  const queue = open(dir);
  const a = await queue.submit("invoice", { n: 1 }, { idempotencyKey: "invoice-2291" });
  const b = await queue.submit("invoice", { n: 1 }, { idempotencyKey: "invoice-2291" });
  const c = await open(dir).submit("invoice", { n: 1 }, { idempotencyKey: "invoice-2291" });
  expect(a.id).toMatch(/^j_[a-z0-9]+$/);
  expect(b.id).toBe(a.id);
  expect(c.id).toBe(a.id);
  const listed = await queue.list();
  expect(listed.map((job: any) => job.id)).toEqual([a.id]);
});

test("first submission wins over a different kind and payload", async () => {
  const queue = open(freshDir());
  const a = await queue.submit("invoice", { n: 1, who: "first" }, { idempotencyKey: "k" });
  const b = await queue.submit("export", { n: 2, who: "second" }, { idempotencyKey: "k" });
  expect(b.id).toBe(a.id);
  expect(b.kind).toBe("invoice");
  expect(b.payload).toEqual({ n: 1, who: "first" });
  const stored = await queue.get(a.id);
  expect(stored.kind).toBe("invoice");
  expect(stored.payload).toEqual({ n: 1, who: "first" });
});

test("different keys make different jobs, no key always makes a new one", async () => {
  const queue = open(freshDir());
  const a = await queue.submit("invoice", { n: 1 }, { idempotencyKey: "a" });
  const b = await queue.submit("invoice", { n: 1 }, { idempotencyKey: "b" });
  const c = await queue.submit("invoice", { n: 1 });
  const d = await queue.submit("invoice", { n: 1 });
  const e = await queue.submit("invoice", { n: 1 }, {});
  expect(new Set([a.id, b.id, c.id, d.id, e.id]).size).toBe(5);
  expect(await queue.list()).toHaveLength(5);
});

test("a repeated key returns the job as it is now and does not queue it again", async () => {
  const queue = open(freshDir());
  const a = await queue.submit("invoice", { n: 1 }, { idempotencyKey: "k" });
  expect(a.state).toBe("queued");
  await queue.claim("w1");
  const running = await queue.submit("invoice", { n: 1 }, { idempotencyKey: "k" });
  expect(running.id).toBe(a.id);
  expect(running.state).toBe("running");
  await queue.complete(a.id, { ok: true, output: { sent: 1 } });
  const done = await queue.submit("invoice", { n: 1 }, { idempotencyKey: "k" });
  expect(done.id).toBe(a.id);
  expect(done.state).toBe("done");
  expect(done.result).toEqual({ ok: true, output: { sent: 1 } });
  expect(await queue.stats()).toEqual({ queued: 0, running: 0, done: 1, total: 1 });
  expect(await queue.claim("w2")).toBeUndefined();
});

test("keys with slashes, dots, spaces, case and non-ASCII are distinct and stay inside the data directory", async () => {
  const base = freshDir();
  mkdirSync(join(base, "outer", "data"), { recursive: true });
  const queue = open(join(base, "outer", "data"));
  const keys = ["a/b", "a_b", "a b", "a.b", "../a", "../../a", "A/B", "a/B", ".", "..", "a\\b", "tenant/42/invoice 7", "ключ", "a:b", "a%2Fb"];
  const ids: string[] = [];
  for (const key of keys) {
    const job = await queue.submit("invoice", { key }, { idempotencyKey: key });
    expect(job.id).toMatch(/^j_[a-z0-9]+$/);
    ids.push(job.id);
  }
  expect(new Set(ids).size).toBe(keys.length);
  for (let i = 0; i < keys.length; i += 1) {
    const again = await queue.submit("invoice", { key: "other" }, { idempotencyKey: keys[i] });
    expect(again.id).toBe(ids[i]);
    expect(again.payload).toEqual({ key: keys[i] });
  }
  expect(await queue.list()).toHaveLength(keys.length);
  expect(readdirSync(base)).toEqual(["outer"]);
  expect(readdirSync(join(base, "outer"))).toEqual(["data"]);
});

test("empty and over-long keys are EINVAL and store nothing; 200 characters is accepted", async () => {
  const queue = open(freshDir());
  expect(await codeOf(() => queue.submit("invoice", { n: 1 }, { idempotencyKey: "" }))).toBe("EINVAL");
  expect(await codeOf(() => queue.submit("invoice", { n: 1 }, { idempotencyKey: "x".repeat(201) }))).toBe("EINVAL");
  expect(await queue.list()).toHaveLength(0);
  const ok = await queue.submit("invoice", { n: 1 }, { idempotencyKey: "x".repeat(200) });
  const again = await queue.submit("invoice", { n: 1 }, { idempotencyKey: "x".repeat(200) });
  const other = await queue.submit("invoice", { n: 1 }, { idempotencyKey: "x".repeat(199) + "y" });
  expect(again.id).toBe(ok.id);
  expect(other.id).not.toBe(ok.id);
  expect(await queue.list()).toHaveLength(2);
});

test("keyed submit does not slow down as jobs accumulate", async () => {
  const queue = open(freshDir());
  for (let i = 0; i < 4000; i += 1) await queue.submit("filler", { i });
  const started = performance.now();
  for (let round = 0; round < 2; round += 1) {
    for (let i = 0; i < 100; i += 1) {
      await queue.submit("invoice", { i }, { idempotencyKey: "bulk-" + i });
    }
  }
  const elapsed = performance.now() - started;
  expect(elapsed).toBeLessThan(2000);
  expect((await queue.stats()).total).toBe(4100);
}, 25000);
