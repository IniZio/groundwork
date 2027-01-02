import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const SCRIPT = resolve(import.meta.dir, "../../skills/newman-mode/scripts/host-slot.sh");

type Proc = ReturnType<typeof Bun.spawn>;

let dir: string;
let work: string;
let spawned: Proc[] = [];

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "host-slot-test-"));
  work = mkdtempSync(join(tmpdir(), "host-slot-work-"));
  spawned = [];
});

afterEach(() => {
  for (const p of spawned) if (p.exitCode === null) p.kill("SIGKILL");
  rmSync(dir, { recursive: true, force: true });
  rmSync(work, { recursive: true, force: true });
});

function cleanEnv(extra: Record<string, string>) {
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (v !== undefined && !k.startsWith("HOST_SLOT") && !k.startsWith("MOOR_")) env[k] = v;
  }
  return { ...env, ...extra };
}

function run(args: string[], extra: Record<string, string>): Proc {
  const p = Bun.spawn([SCRIPT, ...args], { env: cleanEnv(extra), stdout: "pipe", stderr: "pipe" });
  spawned.push(p);
  return p;
}

const slotEnv = (slots: number) => ({ HOST_SLOT_DIR: dir, HOST_SLOTS: String(slots) });
const mark = (name: string) => join(work, name);
const stamp = (name: string) => `date +%s%N > ${mark(name)}`;
const readNs = (name: string) => BigInt(readFileSync(mark(name), "utf8").trim());

async function until(cond: () => boolean, ms = 8000): Promise<void> {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) throw new Error("timed out waiting for condition");
    await Bun.sleep(25);
  }
}

const holderLine = () => {
  const f = join(dir, "slot-1");
  return existsSync(f) ? readFileSync(f, "utf8") : "";
};

describe("host-slot.sh", () => {
  test("a second invocation starts its command only after the first exits, and says it waits once", async () => {
    const first = run(["sh", "-c", `${stamp("start1")}; sleep 1.5; ${stamp("end1")}`], slotEnv(1));
    await until(() => existsSync(mark("start1")));
    const second = run(["sh", "-c", stamp("start2")], slotEnv(1));
    await Bun.sleep(700);
    expect(existsSync(mark("start2"))).toBe(false);

    expect(await first.exited).toBe(0);
    expect(await second.exited).toBe(0);
    expect(readNs("start2")).toBeGreaterThanOrEqual(readNs("end1"));

    const err = await new Response(second.stderr as ReadableStream).text();
    expect(err.split("\n").filter((l) => l.includes("waiting for a free slot"))).toHaveLength(1);
    expect(err).toContain("got slot");
  }, 20000);

  test("with two slots two invocations run at the same time", async () => {
    const a = run(["sh", "-c", `${stamp("startA")}; sleep 1; ${stamp("endA")}`], slotEnv(2));
    const b = run(["sh", "-c", `${stamp("startB")}; sleep 1; ${stamp("endB")}`], slotEnv(2));
    expect(await a.exited).toBe(0);
    expect(await b.exited).toBe(0);
    expect(readNs("startB")).toBeLessThan(readNs("endA"));
    expect(readNs("startA")).toBeLessThan(readNs("endB"));
  }, 20000);

  test("the command's exit code is the script's exit code", async () => {
    const p = run(["sh", "-c", "exit 7"], slotEnv(1));
    expect(await p.exited).toBe(7);
  });

  test("a nested invocation inside a held slot runs at once", async () => {
    const p = run(["sh", "-c", `"$0" sh -c '${stamp("inner")}'`, SCRIPT], slotEnv(1));
    const timer = setTimeout(() => p.kill("SIGKILL"), 5000);
    const code = await p.exited;
    clearTimeout(timer);
    expect(code).toBe(0);
    expect(existsSync(mark("inner"))).toBe(true);
  }, 10000);

  test("a nested invocation runs at once when a Makefile overwrote HOST_SLOT", async () => {
    const p = run(["sh", "-c", `HOST_SLOT=/some/Makefile/value "$0" sh -c '${stamp("inner")}'`, SCRIPT], slotEnv(1));
    const timer = setTimeout(() => p.kill("SIGKILL"), 5000);
    const code = await p.exited;
    clearTimeout(timer);
    expect(code).toBe(0);
    expect(existsSync(mark("inner"))).toBe(true);
  }, 10000);

  test("--held exits 0 inside a held slot and non-zero outside", async () => {
    const inside = run(["sh", "-c", `"$0" --held`, SCRIPT], slotEnv(1));
    expect(await inside.exited).toBe(0);

    const outside = run(["--held"], slotEnv(1));
    expect(await outside.exited).not.toBe(0);

    const forged = run(["--held"], { ...slotEnv(1), HOST_SLOT: join(dir, "slot-1") });
    expect(await forged.exited).not.toBe(0);
  });

  test("the command sees the held slot in HOST_SLOT and MOOR_HOST_SLOT", async () => {
    const p = run(["sh", "-c", `printf '%s %s' "$HOST_SLOT" "$MOOR_HOST_SLOT" > ${mark("env")}`], slotEnv(1));
    expect(await p.exited).toBe(0);
    const slot = join(dir, "slot-1");
    expect(readFileSync(mark("env"), "utf8")).toBe(`${slot} ${slot}`);
  });

  test("the slot is free again after the holder is killed with SIGKILL", async () => {
    const holder = run(["sleep", "30"], slotEnv(1));
    await until(() => holderLine().includes("pid "));
    holder.kill("SIGKILL");
    await holder.exited;

    const t0 = Date.now();
    const next = run(["true"], slotEnv(1));
    expect(await next.exited).toBe(0);
    expect(Date.now() - t0).toBeLessThan(3000);
  }, 15000);

  test("no arguments exits 2 with a usage line", async () => {
    const p = run([], slotEnv(1));
    expect(await p.exited).toBe(2);
    expect(await new Response(p.stderr as ReadableStream).text()).toContain("usage:");
  });

  test("a caller using only MOOR_ variables queues against a HOST_ caller on the same directory", async () => {
    const moor = run(["sh", "-c", `${stamp("startM")}; sleep 1.5; ${stamp("endM")}`], {
      MOOR_SLOT_DIR: dir,
      MOOR_HOST_SLOTS: "1",
    });
    await until(() => existsSync(mark("startM")));
    const host = run(["sh", "-c", stamp("startH")], slotEnv(1));
    await Bun.sleep(700);
    expect(existsSync(mark("startH"))).toBe(false);
    expect(await moor.exited).toBe(0);
    expect(await host.exited).toBe(0);
    expect(readNs("startH")).toBeGreaterThanOrEqual(readNs("endM"));
  }, 20000);

  test("the command runs at nice 19 unless HOST_SLOT_NICE or MOOR_HOST_NICE is 0", async () => {
    const niceOf = async (extra: Record<string, string>) => {
      const p = run(["nice"], { ...slotEnv(1), ...extra });
      await p.exited;
      return (await new Response(p.stdout as ReadableStream).text()).trim();
    };
    expect(await niceOf({})).toBe("19");
    const base = Bun.spawnSync(["nice"], { env: cleanEnv({}) }).stdout.toString().trim();
    expect(await niceOf({ HOST_SLOT_NICE: "0" })).toBe(base);
    expect(await niceOf({ MOOR_HOST_NICE: "0" })).toBe(base);
  });

  test("the script is executable", () => {
    expect(statSync(SCRIPT).mode & 0o111).not.toBe(0);
  });
});
