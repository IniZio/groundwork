import { expect, test } from "bun:test";
import { cli, freshDir } from "./helpers.ts";

test("submit, list, claim, complete, stats", async () => {
  const dir = freshDir();
  const submitted = await cli(dir, ["submit", "email", '{"to":"a@example.com"}']);
  expect(submitted.code).toBe(0);
  const job = JSON.parse(submitted.stdout);
  expect(job.state).toBe("queued");

  const listed = JSON.parse((await cli(dir, ["list"])).stdout);
  expect(listed.map((j: { id: string }) => j.id)).toEqual([job.id]);

  const claimed = JSON.parse((await cli(dir, ["claim", "w1"])).stdout);
  expect(claimed.id).toBe(job.id);
  expect(JSON.parse((await cli(dir, ["claim", "w2"])).stdout)).toBeNull();

  const done = JSON.parse((await cli(dir, ["complete", job.id, '{"ok":true}'])).stdout);
  expect(done.state).toBe("done");

  expect(JSON.parse((await cli(dir, ["stats"])).stdout)).toEqual({ queued: 0, running: 0, done: 1, total: 1 });
});

test("a JobqError exits 2 and names the code", async () => {
  const dir = freshDir();
  const missing = await cli(dir, ["get", "j_missing"]);
  expect(missing.code).toBe(2);
  expect(missing.stderr).toContain("error: ENOTFOUND");
  const bad = await cli(dir, ["submit", "email", "not json"]);
  expect(bad.code).toBe(2);
  expect(bad.stderr).toContain("error: EINVAL");
});
