import { expect, test } from "bun:test";
import { join } from "node:path";
import { openQueue } from "../src/index.ts";
import { KEY_ARGS, cli, cliJson, freshDir, run } from "./helpers/util.ts";

const open = (dir: string): any => (openQueue as any)(dir);

test("two command-line processes with the same key get the same job", async () => {
  const dir = freshDir();
  const a = await cliJson(dir, [...KEY_ARGS, "invoice-2291"]);
  const b = await cliJson(dir, ["submit", "export", '{"other":true}', "--key", "invoice-2291"]);
  expect(a.id).toMatch(/^j_[a-z0-9]+$/);
  expect(b.id).toBe(a.id);
  expect(b.kind).toBe("email");
  expect(b.payload).toEqual({ to: "a@example.com" });
  const listed = await cliJson(dir, ["list"]);
  expect(listed.map((job: any) => job.id)).toEqual([a.id]);
});

test("a key used by the command line is seen by the library in another process, and the reverse", async () => {
  const dir = freshDir();
  const fromCli = await cliJson(dir, [...KEY_ARGS, "tenant/42/invoice 7"]);
  const fromLib = await open(dir).submit("email", { to: "b@example.com" }, { idempotencyKey: "tenant/42/invoice 7" });
  expect(fromLib.id).toBe(fromCli.id);
  expect(fromLib.payload).toEqual({ to: "a@example.com" });

  const libFirst = await open(dir).submit("email", { to: "lib@example.com" }, { idempotencyKey: "second-key" });
  const cliSecond = await cliJson(dir, [...KEY_ARGS, "second-key"]);
  expect(cliSecond.id).toBe(libFirst.id);
  expect(cliSecond.payload).toEqual({ to: "lib@example.com" });
  expect(await open(dir).list()).toHaveLength(2);
});

test("a repeat from another process sees the current state", async () => {
  const dir = freshDir();
  const a = await cliJson(dir, [...KEY_ARGS, "k"]);
  await cliJson(dir, ["claim", "w1"]);
  await cliJson(dir, ["complete", a.id, '{"ok":true}']);
  const again = await cliJson(dir, [...KEY_ARGS, "k"]);
  expect(again.id).toBe(a.id);
  expect(again.state).toBe("done");
  expect(await cliJson(dir, ["stats"])).toEqual({ queued: 0, running: 0, done: 1, total: 1 });
});

test("six processes submitting one key at once create one job", async () => {
  const dir = freshDir();
  const runs = await Promise.all(
    [0, 1, 2, 3, 4, 5].map((n) => cli(dir, ["submit", "email", JSON.stringify({ n }), "--key", "same-key"])),
  );
  for (const ran of runs) expect(ran.code).toBe(0);
  const jobs = runs.map((ran) => JSON.parse(ran.stdout));
  expect(new Set(jobs.map((job) => job.id)).size).toBe(1);
  expect(new Set(jobs.map((job) => JSON.stringify(job.payload))).size).toBe(1);
  const listed = await cliJson(dir, ["list"]);
  expect(listed).toHaveLength(1);
  expect(listed[0].id).toBe(jobs[0].id);
});

test("four library processes racing over 120 keys agree on every job", async () => {
  const dir = freshDir();
  const worker = join(import.meta.dir, "helpers", "race-worker.ts");
  const count = 120;
  const start = Date.now() + 700;
  const runs = await Promise.all(
    ["w0", "w1", "w2", "w3"].map((tag) => run([worker, dir, String(start), String(count), "4", tag])),
  );
  for (const ran of runs) expect(ran.stderr + "|" + ran.code).toBe("|0");
  const results = runs.map((ran) => JSON.parse(ran.stdout));
  for (let i = 0; i < count; i += 1) {
    expect(new Set(results.map((result) => result.ids[i])).size).toBe(1);
    expect(new Set(results.map((result) => result.owners[i])).size).toBe(1);
  }
  expect(new Set(results[0].ids).size).toBe(count);
  expect(await open(dir).list()).toHaveLength(count);
}, 20000);

test("command line rejects a bad key with exit 2 and EINVAL, and stores nothing", async () => {
  const dir = freshDir();
  const long = await cli(dir, [...KEY_ARGS, "x".repeat(201)]);
  expect(long.code).toBe(2);
  expect(long.stderr).toContain("EINVAL");
  const empty = await cli(dir, [...KEY_ARGS, ""]);
  expect(empty.code).toBe(2);
  expect(await cliJson(dir, ["list"])).toEqual([]);
});
