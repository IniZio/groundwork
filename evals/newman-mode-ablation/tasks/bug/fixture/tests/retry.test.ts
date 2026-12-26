import { describe, expect, test } from "bun:test";
import { ConflictError, InvalidQuantityError, TransientStoreError, backoffDelay, retry } from "../src/index.ts";

describe("retry", () => {
  test("returns the first successful result", async () => {
    const result = await retry(() => 7, { sleep: async () => {} });
    expect(result).toBe(7);
  });

  test("retries transient errors with exponential backoff", async () => {
    const delays: number[] = [];
    let calls = 0;
    const result = await retry(
      () => {
        calls++;
        if (calls < 3) throw new TransientStoreError("blip");
        return "ok";
      },
      { attempts: 4, baseDelayMs: 10, sleep: async (ms) => void delays.push(ms) },
    );
    expect(result).toBe("ok");
    expect(calls).toBe(3);
    expect(delays).toEqual([10, 20]);
  });

  test("retries version conflicts", async () => {
    let calls = 0;
    await retry(
      () => {
        calls++;
        if (calls === 1) throw new ConflictError("east/widget", 1, 2);
      },
      { sleep: async () => {} },
    );
    expect(calls).toBe(2);
  });

  test("gives up after the configured number of attempts", async () => {
    let calls = 0;
    const attempt = retry(
      () => {
        calls++;
        throw new TransientStoreError("down");
      },
      { attempts: 3, sleep: async () => {} },
    );
    await expect(attempt).rejects.toBeInstanceOf(TransientStoreError);
    expect(calls).toBe(3);
  });

  test("does not retry other errors", async () => {
    let calls = 0;
    const attempt = retry(
      () => {
        calls++;
        throw new InvalidQuantityError(0);
      },
      { sleep: async () => {} },
    );
    await expect(attempt).rejects.toBeInstanceOf(InvalidQuantityError);
    expect(calls).toBe(1);
  });

  test("backoffDelay grows by the factor", () => {
    expect(backoffDelay(1, 10, 2)).toBe(10);
    expect(backoffDelay(3, 10, 2)).toBe(40);
    expect(backoffDelay(2, 5, 3)).toBe(15);
  });
});
