import { expect, test } from "bun:test";
import { readFileSync, writeFileSync } from "node:fs";
import { openQueue } from "../src/index.ts";
import { KEY_ARGS, cli, cliJson, freshDir, walk } from "./helpers/util.ts";

const open = (dir: string): any => (openQueue as any)(dir);

for (const mode of ["after", "mid"]) {
  test("crash drill " + mode + ":N on a keyed submit, then the retry leaves exactly one job", async () => {
    let crashes = 0;
    for (let n = 1; n <= 8; n += 1) {
      const dir = freshDir();
      const args = [...KEY_ARGS, "order-77"];
      const first = await cli(dir, args, { JOBQ_CRASH: mode + ":" + n });
      expect([0, 86]).toContain(first.code);
      if (first.code === 86) crashes += 1;

      const retry = await cli(dir, args);
      expect(retry.stderr + "|" + retry.code).toBe("|0");
      const job = JSON.parse(retry.stdout);
      if (first.code === 0) expect(JSON.parse(first.stdout).id).toBe(job.id);

      const listed = await cliJson(dir, ["list"]);
      expect(listed.map((j: any) => j.id)).toEqual([job.id]);
      expect(listed[0].payload).toEqual({ to: "a@example.com" });
      expect((await cliJson(dir, ["get", job.id])).id).toBe(job.id);
      expect((await cliJson(dir, args)).id).toBe(job.id);
      expect(await cliJson(dir, ["stats"])).toEqual({ queued: 1, running: 0, done: 0, total: 1 });
      const claimed = await cliJson(dir, ["claim", "w1"]);
      expect(claimed.id).toBe(job.id);
      expect(await cliJson(dir, ["claim", "w2"])).toBeNull();

      if (first.code === 0) break;
    }
    expect(crashes).toBeGreaterThan(0);
  }, 25000);
}

test("truncated .tmp files left beside every file are ignored", async () => {
  const dir = freshDir();
  const queue = open(dir);
  const a = await queue.submit("invoice", { n: 1 }, { idempotencyKey: "tenant/1" });
  const b = await queue.submit("invoice", { n: 2 }, { idempotencyKey: "tenant/2" });
  const c = await queue.submit("invoice", { n: 3 });
  const claimed = await queue.claim("w1");
  await queue.claim("w1");
  await queue.complete(claimed.id, { ok: true });
  const before = await queue.list();
  const statsBefore = await queue.stats();

  for (const path of walk(dir)) {
    if (path.endsWith(".tmp")) continue;
    const text = readFileSync(path, "utf8");
    writeFileSync(path + ".4242.deadbeef.tmp", text.slice(0, Math.floor(text.length / 2)));
  }

  const fresh = open(dir);
  expect(await fresh.list()).toEqual(before);
  expect(await fresh.stats()).toEqual(statsBefore);
  expect((await fresh.submit("invoice", { n: 9 }, { idempotencyKey: "tenant/1" })).id).toBe(a.id);
  expect((await fresh.submit("invoice", { n: 9 }, { idempotencyKey: "tenant/2" })).id).toBe(b.id);
  expect((await fresh.get(c.id)).id).toBe(c.id);
  const d = await fresh.submit("invoice", { n: 4 }, { idempotencyKey: "tenant/3" });
  expect([a.id, b.id, c.id]).not.toContain(d.id);
  expect(await fresh.list()).toHaveLength(4);
  expect((await cliJson(dir, ["submit", "invoice", '{"n":9}', "--key", "tenant/3"])).id).toBe(d.id);
});
