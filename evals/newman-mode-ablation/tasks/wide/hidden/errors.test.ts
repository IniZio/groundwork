import { expect, test } from "bun:test";
import { fileError, ledger, MAIN, usageError } from "./helpers";

const good = ["2024-01-02 Fine", "    Expenses:Food   3.00 USD", "    Assets:Cash"];

function journalError(lines: string[], expected: string, args: string[] = ["balance"]): void {
  fileError(ledger({ "j.journal": lines }, ["-f", "j.journal", ...args]), "ledger: j.journal:" + expected);
}

test("invalid date in a header", () => {
  journalError(["; books", "", "2023-02-29 Leap day that never was", "    A:B  1 USD", "    C:D"], "3: invalid date");
});

test("line that is not a header", () => {
  journalError([...good, "", "Groceries 2024-01-05", "    A:B  1 USD", "    C:D"], "5: expected a transaction header");
});

test("amount with a thousands separator", () => {
  journalError([...good, "", "2024-01-05 Salary", "    Assets:Bank   3,200.00 USD", "    Income:Salary"], "6: invalid amount");
});

test("amount without a commodity", () => {
  journalError(["2024-01-05 Salary", "    Income:Salary", "    Assets:Bank   3200.00"], "3: invalid amount");
});

test("posting outside of a transaction", () => {
  journalError(["; start", "    Assets:Bank   1.00 USD", "", ...good], "2: posting outside of a transaction");
});

test("account with an empty segment", () => {
  journalError(["2024-01-05 Odd", "    Assets::Bank   1.00 USD", "    Income:Salary"], "2: invalid account name");
});

test("unbalanced transaction is reported at its header line", () => {
  journalError([...good, "", "2024-01-05 Off by a little", "    Expenses:Food   10.00 USD", "    Assets:Cash     -9.999 USD"], "5: transaction does not balance");
});

test("two elided amounts are reported at the header line", () => {
  journalError(["; x", "; y", "", "2024-01-05 Split", "    Expenses:Food   10.00 USD", "    Assets:Cash", "    Assets:Bank"], "4: only one posting may omit its amount");
});

test("a transaction with one posting", () => {
  journalError([...good, "", "2024-01-05 Lonely", "    Expenses:Food   0.00 USD", "", ...good], "5: transaction needs at least two postings");
});

test("an elided amount with nothing to balance", () => {
  journalError(["2024-01-05 Even", "    Expenses:Food   10.00 USD", "    Assets:Cash    -10.00 USD", "    Assets:Bank"], "1: nothing to infer for the elided amount");
});

test("the first problem from the top wins, whatever its kind", () => {
  journalError(
    ["2024-01-05 Unbalanced", "    Expenses:Food   10.00 USD", "    Assets:Cash     -9.00 USD", "", "2024-01-06 Bad amount", "    Expenses:Food   ten USD", "    Assets:Cash"],
    "1: transaction does not balance",
  );
});

test("a problem outside the date range still fails the run", () => {
  journalError(
    [...good, "", "2019-07-01 Old and wrong", "    Expenses:Food   10.00 USD", "    Assets:Cash     -9.00 USD"],
    "5: transaction does not balance",
    ["register", "-p", "2024", "-F", "csv"],
  );
});

test("a journal that cannot be read", () => {
  fileError(ledger({}, ["-f", "nope.journal", "balance"]), "ledger: nope.journal: cannot read file");
});

test("a bad prices file is reported with its own path and line", () => {
  const result = ledger({ "j.journal": good, "rates/p.db": ["P 2024-01-01 EUR 1.1 USD", "P 2024-01-02 EUR one USD"] }, ["-f", "j.journal", "--prices", "rates/p.db", "balance"]);
  fileError(result, "ledger: rates/p.db:2: invalid price line");
});

test("unknown command and missing command are usage errors", () => {
  usageError(ledger({ "j.journal": good }, ["-f", "j.journal", "print"]));
  usageError(ledger({ "j.journal": good }, ["-f", "j.journal"]));
});

test("unknown option and missing option value are usage errors", () => {
  usageError(ledger({ "j.journal": good }, ["-f", "j.journal", "balance", "--tree"]));
  usageError(ledger({ "j.journal": good }, ["balance", "-f"]));
});

test("invalid option values are usage errors", () => {
  const files = { "j.journal": good };
  usageError(ledger(files, ["-f", "j.journal", "balance", "--format", "xml"]));
  usageError(ledger(files, ["-f", "j.journal", "balance", "--depth", "0"]));
  usageError(ledger(files, ["-f", "j.journal", "balance", "--depth", "two"]));
  usageError(ledger(files, ["-f", "j.journal", "balance", "-X", "usd"]));
  usageError(ledger(files, ["-f", "j.journal", "balance", "-p", "2024-13"]));
  usageError(ledger(files, ["-f", "j.journal", "balance", "-b", "01/02/2024"]));
});

test("a begin or end that is not a real date is a usage error, found before any file is read", () => {
  usageError(ledger({ "j.journal": good }, ["-f", "j.journal", "balance", "--end", "2024-02-30"]));
  usageError(ledger({}, ["-f", "missing.journal", "register", "--begin", "2023-02-29"]));
});

test("--period cannot be combined with --begin or --end", () => {
  usageError(ledger({ "j.journal": good }, ["-f", "j.journal", "balance", "-p", "2024", "-b", "2024-02-01"]));
  usageError(ledger({ "j.journal": good }, ["-f", "j.journal", "balance", "--end=2024-02-01", "--period=2024-01"]));
});

test("stats with account arguments and a run without a journal are usage errors", () => {
  usageError(ledger({ "j.journal": good }, ["-f", "j.journal", "stats", "Assets"]));
  usageError(ledger({}, ["balance"]));
});

test("a usage error wins over a broken journal", () => {
  usageError(ledger({ "j.journal": ["garbage"] }, ["-f", "j.journal", "balance", "--format", "yaml"]));
  usageError(ledger({ "main.journal": MAIN }, ["-f", "main.journal", "stats", "--frobnicate"]));
});
