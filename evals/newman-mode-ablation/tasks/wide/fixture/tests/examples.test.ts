import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const examples = join(import.meta.dir, "..", "docs", "examples");
const cli = join(import.meta.dir, "..", "src", "cli.ts");

function ledger(args: string[]) {
  const proc = Bun.spawnSync([process.execPath, cli, ...args], { cwd: examples, stdout: "pipe", stderr: "pipe" });
  return { code: proc.exitCode, stdout: proc.stdout.toString(), stderr: proc.stderr.toString() };
}

function expected(name: string): string {
  return readFileSync(join(examples, "expected", name), "utf8");
}

test("balance", () => {
  const result = ledger(["-f", "household.journal", "balance"]);
  expect(result.stdout).toBe(expected("balance.txt"));
  expect(result.code).toBe(0);
});

test("register with two account arguments", () => {
  const result = ledger(["-f", "household.journal", "register", "Expenses:Food", "Assets:Cash"]);
  expect(result.stdout).toBe(expected("register.txt"));
  expect(result.code).toBe(0);
});

test("balance converted to USD as JSON", () => {
  const result = ledger(["-f", "household.journal", "--prices", "prices.db", "-X", "USD", "balance", "Assets", "--format", "json"]);
  expect(result.code).toBe(0);
  expect(JSON.parse(result.stdout)).toEqual(JSON.parse(expected("balance-usd.json")));
});

test("stats as CSV", () => {
  const result = ledger(["-f", "household.journal", "stats", "--format", "csv"]);
  expect(result.stdout).toBe(expected("stats.csv"));
  expect(result.code).toBe(0);
});

test("flat balance for one month, options after the command", () => {
  const result = ledger(["balance", "--flat", "Expenses", "-p", "2024-02", "-f", "household.journal"]);
  expect(result.stdout).toBe(expected("balance-flat-february.txt"));
  expect(result.code).toBe(0);
});

test("a journal with a bad amount", () => {
  const result = ledger(["-f", "broken.journal", "balance"]);
  expect(result.code).toBe(1);
  expect(result.stdout).toBe("");
  expect(result.stderr).toBe(expected("broken.stderr.txt"));
});
