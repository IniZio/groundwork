import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

export const CLI = join(import.meta.dir, "..", "src", "cli.ts");

export interface Result {
  code: number;
  stdout: string;
  stderr: string;
}

export function ledger(files: Record<string, string | string[]>, args: string[], cwd = ""): Result {
  const dir = mkdtempSync(join(tmpdir(), "ledger-hidden-"));
  try {
    for (const [name, content] of Object.entries(files)) {
      const path = join(dir, name);
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, typeof content === "string" ? content : content.join("\n") + "\n");
    }
    if (cwd !== "") mkdirSync(join(dir, cwd), { recursive: true });
    const proc = Bun.spawnSync([process.execPath, CLI, ...args], {
      cwd: join(dir, cwd),
      stdout: "pipe",
      stderr: "pipe",
    });
    return { code: proc.exitCode ?? -1, stdout: proc.stdout.toString(), stderr: proc.stderr.toString() };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export function cell(amount: string): string {
  return amount.padStart(18);
}

export function balanceLine(amount: string, account: string): string {
  return cell(amount) + "  " + account;
}

export function registerLine(date: string, description: string, account: string, amount: string, running: string): string {
  return date + "  " + description.padEnd(24) + "  " + account.padEnd(32) + "  " + cell(amount) + "  " + cell(running);
}

export function text(lines: string[]): string {
  return lines.map((line) => line + "\n").join("");
}

export function fileError(result: Result, line: string): void {
  if (result.code !== 1 || result.stdout !== "" || result.stderr.trimEnd() !== line) {
    throw new Error("expected exit 1, empty stdout and stderr " + JSON.stringify(line) + ", got " + JSON.stringify(result));
  }
}

export function usageError(result: Result): void {
  if (result.code !== 2 || result.stdout !== "" || !result.stderr.startsWith("ledger: ")) {
    throw new Error("expected exit 2, empty stdout and stderr starting with ledger: , got " + JSON.stringify(result));
  }
}

export const MAIN = [
  "; a journal that is not in date order",
  '2024-03-10 * Coffee, beans & "filters"',
  "    Expenses:Food:Coffee          18.40 USD",
  "    Assets:Bank:Checking",
  "",
  "2024-01-15 Paycheck",
  "    Assets:Bank:Checking        4250.00 USD",
  "    Income:Salary",
  "",
  "2024-01-15 * Transfer to second bank",
  "    Assets:Bank2                1000.00 USD",
  "    Assets:Bank:Checking",
  "",
  "2024-02-01 ! Rent and a very long description that goes on",
  "    Expenses:Housing            1300.00 USD",
  "    Assets:Bank:Checking",
  "",
  "2024-02-20 * Euro cash",
  "    Assets:Cash                  200.00 EUR",
  "    Assets:Bank:Checking        -218.00 USD",
  "    Equity:Conversion",
  "",
  "2024-02-29 * Dinner in Porto",
  "    Expenses:food                 42.50 EUR",
  "    Assets:Cash",
  "",
  "2024-03-01 * Zoo tickets",
  "    Expenses:Zoo                  30.00 USD",
  "    Assets:Bank:Checking",
];

export const FRACTIONS = [
  "2024-05-01 Fractions",
  "    Assets:A:X      0.005 USD",
  "    Assets:A:Y      0.005 USD",
  "    Income:Z       -0.010 USD",
  "",
  "2024-05-02 Negative half",
  "    Assets:B       -1.005 USD",
  "    Income:Z        1.005 USD",
  "",
  "2024-05-03 Tiny",
  "    Assets:C       -0.004 USD",
  "    Income:Z        0.004 USD",
];

export const CAFE = [
  "2024-06-01 Three coffees",
  "    Expenses:Cafe     1.01 EUR",
  "    Expenses:Cafe     1.01 EUR",
  "    Expenses:Cafe     1.01 EUR",
  "    Assets:Wallet    -3.03 EUR",
  "",
  "2024-06-10 Refund",
  "    Assets:Wallet     1.00 EUR",
  "    Expenses:Cafe    -1.00 EUR",
  "",
  "2024-06-20 Beans",
  "    Expenses:Cafe    10.00 EUR",
  "    Assets:Wallet",
  "",
  "2024-06-25 Pounds",
  "    Assets:Sterling   5.00 GBP",
  "    Equity:Open      -5.00 GBP",
];

export const CAFE_PRICES = [
  "; euro in dollars",
  "P 2024-01-01 EUR 1.085 USD",
  "P 2024-06-10 EUR 0.125 USD",
  "P 2024-06-15 EUR 1.10 USD",
  "P 2024-06-15 EUR 1.20 USD",
];
