import { expect, test } from "bun:test";
import { JobqError, openQueue } from "../src/index.ts";
import { freshDir } from "./helpers.ts";

test("the same key returns the same job", () => {
  const queue = openQueue(freshDir());
  const a = queue.submit("invoice", { n: 1 }, { idempotencyKey: "invoice-1" });
  const b = queue.submit("invoice", { n: 2 }, { idempotencyKey: "invoice-1" });
  expect(b.id).toBe(a.id);
  expect(b.payload).toEqual({ n: 1 });
  expect(queue.list()).toHaveLength(1);
});

test("different keys and no key create new jobs", () => {
  const queue = openQueue(freshDir());
  queue.submit("invoice", { n: 1 }, { idempotencyKey: "a" });
  queue.submit("invoice", { n: 1 }, { idempotencyKey: "b" });
  queue.submit("invoice", { n: 1 });
  queue.submit("invoice", { n: 1 });
  expect(queue.list()).toHaveLength(4);
});

test("a bad key is EINVAL", () => {
  const queue = openQueue(freshDir());
  expect(() => queue.submit("invoice", {}, { idempotencyKey: "" })).toThrow(JobqError);
  expect(() => queue.submit("invoice", {}, { idempotencyKey: "x".repeat(201) })).toThrow(JobqError);
  expect(queue.list()).toHaveLength(0);
});

test("a second process sees the key", async () => {
  const { cli } = await import("./helpers.ts");
  const dir = freshDir();
  const a = JSON.parse((await cli(dir, ["submit", "invoice", '{"n":1}', "--key", "t/1 x"])).stdout);
  const b = JSON.parse((await cli(dir, ["submit", "invoice", '{"n":2}', "--key", "t/1 x"])).stdout);
  expect(b.id).toBe(a.id);
  expect(openQueue(dir).submit("invoice", {}, { idempotencyKey: "t/1 x" }).id).toBe(a.id);
  expect(openQueue(dir).list()).toHaveLength(1);
});
