import { describe, expect, test } from "bun:test";
import { JobqError, openQueue } from "../src/index.ts";
import { freshDir } from "./helpers.ts";

function clock(): () => number {
  let t = 1_700_000_000_000;
  return () => (t += 1000);
}

function codeOf(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (error) {
    return error instanceof JobqError ? error.code : "not a JobqError";
  }
  return undefined;
}

describe("submit and get", () => {
  test("a submitted job is queued and can be read back", () => {
    const queue = openQueue(freshDir(), { now: clock() });
    const job = queue.submit("email", { to: "a@example.com" });
    expect(job.id).toMatch(/^j_[a-z0-9]+$/);
    expect(job.state).toBe("queued");
    expect(queue.get(job.id)).toEqual(job);
  });

  test("every submit creates a new job", () => {
    const queue = openQueue(freshDir(), { now: clock() });
    const a = queue.submit("email", { to: "a@example.com" });
    const b = queue.submit("email", { to: "a@example.com" });
    expect(a.id).not.toBe(b.id);
    expect(queue.list()).toHaveLength(2);
  });

  test("bad input is EINVAL, unknown id is ENOTFOUND", () => {
    const queue = openQueue(freshDir());
    expect(codeOf(() => queue.submit("Not A Kind", {}))).toBe("EINVAL");
    expect(codeOf(() => queue.submit("email", [] as never))).toBe("EINVAL");
    expect(codeOf(() => queue.get("../etc/passwd"))).toBe("EINVAL");
    expect(codeOf(() => queue.get("j_missing"))).toBe("ENOTFOUND");
  });
});

describe("list, claim, complete", () => {
  test("list is oldest first and filters by state", () => {
    const queue = openQueue(freshDir(), { now: clock() });
    const a = queue.submit("email", { n: 1 });
    const b = queue.submit("export", { n: 2 });
    expect(queue.list().map((job) => job.id)).toEqual([a.id, b.id]);
    queue.claim("w1");
    expect(queue.list({ state: "queued" }).map((job) => job.id)).toEqual([b.id]);
    expect(queue.list({ state: "running" }).map((job) => job.id)).toEqual([a.id]);
  });

  test("claim hands out each job once", () => {
    const queue = openQueue(freshDir(), { now: clock() });
    const a = queue.submit("email", { n: 1 });
    const b = queue.submit("email", { n: 2 });
    expect(queue.claim("w1")?.id).toBe(a.id);
    expect(queue.claim("w2")?.id).toBe(b.id);
    expect(queue.claim("w3")).toBeUndefined();
    expect(queue.get(a.id).workerId).toBe("w1");
  });

  test("complete needs a claimed job and happens once", () => {
    const queue = openQueue(freshDir(), { now: clock() });
    const job = queue.submit("email", { n: 1 });
    expect(codeOf(() => queue.complete(job.id, { ok: true }))).toBe("ESTATE");
    queue.claim("w1");
    const done = queue.complete(job.id, { ok: true, output: { sent: 1 } });
    expect(done.state).toBe("done");
    expect(done.result).toEqual({ ok: true, output: { sent: 1 } });
    expect(codeOf(() => queue.complete(job.id, { ok: true }))).toBe("ESTATE");
  });

  test("stats counts by state", () => {
    const queue = openQueue(freshDir(), { now: clock() });
    queue.submit("email", { n: 1 });
    queue.submit("email", { n: 2 });
    queue.submit("email", { n: 3 });
    const first = queue.claim("w1");
    queue.claim("w1");
    queue.complete(first!.id, { ok: false });
    expect(queue.stats()).toEqual({ queued: 1, running: 1, done: 1, total: 3 });
  });

  test("two queue objects on one directory see the same jobs", () => {
    const dir = freshDir();
    const a = openQueue(dir, { now: clock() });
    const b = openQueue(dir, { now: clock() });
    const job = a.submit("email", { n: 1 });
    expect(b.get(job.id).id).toBe(job.id);
    expect(b.claim("w1")?.id).toBe(job.id);
    expect(a.claim("w2")).toBeUndefined();
  });
});
