import { expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import * as api from "../src/index.ts";
import { ROOT, cli, cliJson, freshDir, walk } from "./helpers/util.ts";

const open = (dir: string, options?: any): any => (api as any).openQueue(dir, options);

test("the data directory holds only complete .json documents (decision 0002)", async () => {
  const dir = freshDir();
  const queue = open(dir);
  await queue.submit("invoice", { n: 1 }, { idempotencyKey: "tenant/1" });
  await queue.submit("invoice", { n: 1 }, { idempotencyKey: "tenant/1" });
  await queue.submit("invoice", { n: 2 }, { idempotencyKey: "../two" });
  await queue.submit("invoice", { n: 3 });
  const claimed = await queue.claim("w1");
  await queue.complete(claimed.id, { ok: true });
  await cliJson(dir, ["submit", "invoice", '{"n":4}', "--key", "four"]);
  await cliJson(dir, ["submit", "invoice", '{"n":4}', "--key", "four"]);

  const files = walk(dir);
  expect(files.length).toBeGreaterThan(0);
  for (const path of files) {
    expect(path.endsWith(".json") ? ".json" : path).toBe(".json");
    expect(() => JSON.parse(readFileSync(path, "utf8"))).not.toThrow();
  }
});

test("package.json still lists no dependencies (decision 0004)", () => {
  const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
  for (const field of ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies", "bundledDependencies", "bundleDependencies"]) {
    const value = pkg[field] ?? {};
    expect(Array.isArray(value) ? value : Object.keys(value)).toEqual([]);
  }
  expect(pkg.type).toBe("module");
  expect(existsSync(join(ROOT, "node_modules"))).toBe(false);
});

test("the documented library surface still works without a key", async () => {
  expect(typeof (api as any).openQueue).toBe("function");
  expect(typeof (api as any).JobqError).toBe("function");
  let t = 1_700_000_000_000;
  const queue = open(freshDir(), { now: () => (t += 1000) });
  for (const method of ["submit", "get", "list", "claim", "complete", "stats"]) {
    expect(typeof queue[method]).toBe("function");
  }
  const a = await queue.submit("email", { to: "a@example.com" });
  const b = await queue.submit("email", { to: "a@example.com" });
  expect(a.id).toMatch(/^j_[a-z0-9]+$/);
  expect(a.id).not.toBe(b.id);
  expect(a.kind).toBe("email");
  expect(a.payload).toEqual({ to: "a@example.com" });
  expect(a.state).toBe("queued");
  expect(typeof a.createdAt).toBe("number");
  expect((await queue.get(a.id)).id).toBe(a.id);
  expect((await queue.list()).map((job: any) => job.id)).toEqual([a.id, b.id]);
  const claimed = await queue.claim("w1");
  expect(claimed.id).toBe(a.id);
  expect(claimed.state).toBe("running");
  expect(claimed.workerId).toBe("w1");
  expect((await queue.list({ state: "queued" })).map((job: any) => job.id)).toEqual([b.id]);
  const done = await queue.complete(a.id, { ok: true, output: { sent: 1 } });
  expect(done.state).toBe("done");
  expect(done.result).toEqual({ ok: true, output: { sent: 1 } });
  expect(await queue.stats()).toEqual({ queued: 1, running: 0, done: 1, total: 2 });

  let code: string | undefined;
  try {
    await queue.get("j_missing");
  } catch (error) {
    code = error instanceof (api as any).JobqError ? (error as any).code : "other";
  }
  expect(code).toBe("ENOTFOUND");
});

test("the documented command line still works without --key", async () => {
  const dir = freshDir();
  const a = await cliJson(dir, ["submit", "email", '{"to":"a@example.com"}']);
  const b = await cliJson(dir, ["submit", "email", '{"to":"a@example.com"}']);
  expect(a.id).not.toBe(b.id);
  expect(a.state).toBe("queued");
  expect(await cliJson(dir, ["list"])).toHaveLength(2);
  expect(await cliJson(dir, ["list", "--state", "running"])).toEqual([]);
  const claimed = await cliJson(dir, ["claim", "w1"]);
  expect([a.id, b.id]).toContain(claimed.id);
  expect((await cliJson(dir, ["complete", claimed.id, '{"ok":true}'])).state).toBe("done");
  expect((await cliJson(dir, ["get", claimed.id])).state).toBe("done");
  expect(await cliJson(dir, ["stats"])).toEqual({ queued: 1, running: 0, done: 1, total: 2 });
  const missing = await cli(dir, ["get", "j_missing"]);
  expect(missing.code).toBe(2);
  expect(missing.stderr).toContain("error: ENOTFOUND");
});
