import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { balanceLine, cell, fileError, ledger, MAIN, text } from "./helpers";

const files = { "main.journal": MAIN };
const incomeCsv = text(["account,commodity,amount", "Income:Salary,USD,-4250.00"]);

test("options may come before, after and between the other arguments", () => {
  const a = ledger(files, ["balance", "Income", "--flat", "-F", "csv", "-f", "main.journal"]);
  const b = ledger(files, ["--flat", "-f", "main.journal", "-F", "csv", "balance", "Income"]);
  const c = ledger(files, ["-F", "csv", "balance", "--file", "main.journal", "Income", "--flat"]);
  expect(a.stdout).toBe(incomeCsv);
  expect(b.stdout).toBe(incomeCsv);
  expect(c.stdout).toBe(incomeCsv);
});

test("long options accept --name=value", () => {
  const result = ledger(files, ["balance", "--file=main.journal", "--format=csv", "--flat", "Income", "--begin=2024-01-01", "--end=2024-02-01"]);
  expect(result.stdout).toBe(incomeCsv);
});

test("the last occurrence of an option wins", () => {
  const result = ledger(files, ["-F", "json", "balance", "-f", "nope.journal", "-f", "main.journal", "Income", "--flat", "-F", "csv"]);
  expect(result.stdout).toBe(incomeCsv);
});

test("register accepts and ignores --flat and --depth", () => {
  const result = ledger(files, ["-f", "main.journal", "register", "Income", "--flat", "--depth", "1", "-F", "csv"]);
  expect(result.stdout).toBe(text(["date,description,account,commodity,amount,running", "2024-01-15,Paycheck,Income:Salary,USD,-4250.00,-4250.00"]));
});

test("--help prints usage on stdout and exits 0", () => {
  const result = ledger({}, ["--help"]);
  expect(result.code).toBe(0);
  expect(result.stdout.startsWith("Usage: ledger")).toBe(true);
  for (const command of ["balance", "register", "stats"]) expect(result.stdout).toContain(command);
});

test("--version prints the package version", () => {
  const pkg = JSON.parse(readFileSync(join(import.meta.dir, "..", "package.json"), "utf8"));
  const result = ledger({}, ["--version"]);
  expect(result.code).toBe(0);
  expect(result.stdout).toBe("ledger " + pkg.version + "\n");
});

test(".ledgerrc in the current directory supplies defaults and the command line overrides them", () => {
  const withRc = { ...files, ".ledgerrc": ["# defaults", "", "  file   =   main.journal  ", "format = csv"] };
  expect(ledger(withRc, ["balance", "--flat", "Income"]).stdout).toBe(incomeCsv);
  const overridden = ledger(withRc, ["balance", "--flat", "Income", "--format", "text"]);
  expect(overridden.stdout).toBe(text([balanceLine("-4,250.00 USD", "Income:Salary"), "------------------", cell("-4,250.00 USD")]));
});

test("paths in a config file are relative to the config file's directory", () => {
  const tree = {
    "conf/my.conf": ["file = books/main.journal", "prices = books/p.db", "exchange = USD", "format = csv"],
    "conf/books/main.journal": MAIN,
    "conf/books/p.db": ["P 2024-01-01 EUR 1.09 USD"],
  };
  const result = ledger(tree, ["--config", "conf/my.conf", "balance", "--flat", "Assets:Cash", "Expenses:food"]);
  expect(result.stdout).toBe(text(["account,commodity,amount", "Assets:Cash,USD,171.67", "Expenses:food,USD,46.33"]));
  expect(result.code).toBe(0);
});

test("--config is used instead of .ledgerrc, and a path on the command line is relative to the current directory", () => {
  const tree = {
    "work/.ledgerrc": ["format = json"],
    "work/main.journal": MAIN,
    "conf/my.conf": ["format = csv", "file = does-not-exist.journal"],
  };
  const result = ledger(tree, ["--config", "../conf/my.conf", "-f", "main.journal", "balance", "--flat", "Income"], "work");
  expect(result.stdout).toBe(incomeCsv);
});

test("precision from the config is used for printing and for conversion", () => {
  const tree = {
    ".ledgerrc": ["file = j.journal", "prices = p.db", "precision.JPY = 0", "precision.BTC = 6"],
    "p.db": ["P 2024-01-01 USD 150.5 JPY"],
    "j.journal": [
      "2024-03-01 Sushi",
      "    Expenses:Sushi   3.00 USD",
      "    Assets:Card",
      "",
      "2024-03-02 Tea",
      "    Expenses:Tea   1234.50 JPY",
      "    Assets:Card",
      "",
      "2024-03-03 Coins",
      "    Assets:Coins   0.012345 BTC",
      "    Equity:Open",
    ],
  };
  const converted = ledger(tree, ["-X", "JPY", "balance", "--flat", "Expenses", "Assets:Card"]);
  expect(converted.stdout).toBe(
    text([balanceLine("-1,687 JPY", "Assets:Card"), balanceLine("452 JPY", "Expenses:Sushi"), balanceLine("1,235 JPY", "Expenses:Tea"), "------------------", cell("0")]),
  );
  const plain = ledger(tree, ["register", "Assets:Coins", "Expenses:Tea", "-F", "csv"]);
  expect(plain.stdout).toBe(
    text(["date,description,account,commodity,amount,running", "2024-03-02,Tea,Expenses:Tea,JPY,1235,1235", "2024-03-03,Coins,Assets:Coins,BTC,0.012345,0.012345"]),
  );
});

test("config problems are reported with the config path and line", () => {
  const journal = { "main.journal": MAIN };
  fileError(ledger({ ...journal, "my.conf": ["# c", "file = main.journal", "colour = always"] }, ["--config", "my.conf", "stats"]), "ledger: my.conf:3: unknown config key");
  fileError(ledger({ ...journal, "my.conf": ["file = main.journal", "precision.JPY = 9"] }, ["--config", "my.conf", "stats"]), "ledger: my.conf:2: invalid config value");
  fileError(ledger({ ...journal, ".ledgerrc": ["format = xml"] }, ["-f", "main.journal", "stats"]), "ledger: .ledgerrc:1: invalid config value");
  fileError(ledger({ ...journal, "my.conf": ["", "just some words"] }, ["--config", "my.conf", "-f", "main.journal", "stats"]), "ledger: my.conf:2: invalid config line");
});

test("a --config file that cannot be read", () => {
  fileError(ledger(files, ["--config", "nope.conf", "-f", "main.journal", "stats"]), "ledger: nope.conf: cannot read file");
});

test("a journal named in the config is shown in errors as written there", () => {
  const tree = { "conf/my.conf": ["file = books/j.journal"], "conf/books/j.journal": ["2024-01-05 Bad", "    Assets:Bank   1,5 USD", "    Income:Salary"] };
  fileError(ledger(tree, ["--config", "conf/my.conf", "balance"]), "ledger: books/j.journal:2: invalid amount");
});
