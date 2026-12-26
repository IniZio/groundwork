import { expect, test } from "bun:test";
import { balanceLine, CAFE, CAFE_PRICES, cell, FRACTIONS, ledger, MAIN, registerLine, text } from "./helpers";

const files = { "main.journal": MAIN };

test("balance text: tree with inclusive totals in account order", () => {
  const result = ledger(files, ["-f", "main.journal", "balance"]);
  expect(result.stdout).toBe(
    text([
      balanceLine("157.50 EUR", "Assets"),
      balanceLine("2,683.60 USD", "Assets"),
      balanceLine("1,683.60 USD", "Assets:Bank"),
      balanceLine("1,683.60 USD", "Assets:Bank:Checking"),
      balanceLine("1,000.00 USD", "Assets:Bank2"),
      balanceLine("157.50 EUR", "Assets:Cash"),
      balanceLine("-200.00 EUR", "Equity"),
      balanceLine("218.00 USD", "Equity"),
      balanceLine("-200.00 EUR", "Equity:Conversion"),
      balanceLine("218.00 USD", "Equity:Conversion"),
      balanceLine("42.50 EUR", "Expenses"),
      balanceLine("1,348.40 USD", "Expenses"),
      balanceLine("18.40 USD", "Expenses:Food"),
      balanceLine("18.40 USD", "Expenses:Food:Coffee"),
      balanceLine("1,300.00 USD", "Expenses:Housing"),
      balanceLine("30.00 USD", "Expenses:Zoo"),
      balanceLine("42.50 EUR", "Expenses:food"),
      balanceLine("-4,250.00 USD", "Income"),
      balanceLine("-4,250.00 USD", "Income:Salary"),
      "------------------",
      cell("0"),
    ]),
  );
  expect(result.code).toBe(0);
  expect(result.stderr).toBe("");
});

test("balance --flat with account arguments matches on segment boundaries and totals the postings", () => {
  const result = ledger(files, ["-f", "main.journal", "balance", "--flat", "Assets:Bank", "Expenses:Food"]);
  expect(result.stdout).toBe(
    text([
      balanceLine("1,683.60 USD", "Assets:Bank:Checking"),
      balanceLine("18.40 USD", "Expenses:Food:Coffee"),
      "------------------",
      cell("1,702.00 USD"),
    ]),
  );
});

test("balance tree with an account argument shows no ancestors above the argument", () => {
  const result = ledger(files, ["-f", "main.journal", "balance", "Assets:Bank", "-F", "json"]);
  expect(JSON.parse(result.stdout)).toEqual({
    rows: [
      { account: "Assets:Bank", commodity: "USD", amount: "1683.60" },
      { account: "Assets:Bank:Checking", commodity: "USD", amount: "1683.60" },
    ],
    totals: [{ commodity: "USD", amount: "1683.60" }],
  });
});

test("balance --depth 1 as CSV keeps inclusive totals and has no thousands separators", () => {
  const result = ledger(files, ["-f", "main.journal", "balance", "--depth", "1", "--format", "csv"]);
  expect(result.stdout).toBe(
    text([
      "account,commodity,amount",
      "Assets,EUR,157.50",
      "Assets,USD,2683.60",
      "Equity,EUR,-200.00",
      "Equity,USD,218.00",
      "Expenses,EUR,42.50",
      "Expenses,USD,1348.40",
      "Income,USD,-4250.00",
    ]),
  );
});

test("balance --flat --depth 2 hides deeper accounts and leaves totals alone", () => {
  const result = ledger(files, ["-f", "main.journal", "balance", "--flat", "--depth=2", "-F", "json"]);
  expect(JSON.parse(result.stdout)).toEqual({
    rows: [
      { account: "Assets:Bank2", commodity: "USD", amount: "1000.00" },
      { account: "Assets:Cash", commodity: "EUR", amount: "157.50" },
      { account: "Equity:Conversion", commodity: "EUR", amount: "-200.00" },
      { account: "Equity:Conversion", commodity: "USD", amount: "218.00" },
      { account: "Expenses:Housing", commodity: "USD", amount: "1300.00" },
      { account: "Expenses:Zoo", commodity: "USD", amount: "30.00" },
      { account: "Expenses:food", commodity: "EUR", amount: "42.50" },
      { account: "Income:Salary", commodity: "USD", amount: "-4250.00" },
    ],
    totals: [],
  });
});

test("balance of an empty selection prints the dashes and a zero", () => {
  const result = ledger(files, ["-f", "main.journal", "balance", "Liabilities"]);
  expect(result.stdout).toBe(text(["------------------", cell("0")]));
  expect(result.code).toBe(0);
});

test("balance CSV quotes account names that contain a comma", () => {
  const journal = ["2024-04-01 Lab", "    Expenses:R&D,Misc    10.00 USD", "    Assets:Petty Cash"];
  const result = ledger({ "j.journal": journal }, ["-f", "j.journal", "balance", "--flat", "-F", "csv"]);
  expect(result.stdout).toBe(text(["account,commodity,amount", "Assets:Petty Cash,USD,-10.00", '"Expenses:R&D,Misc",USD,10.00']));
});

test("balance text groups thousands and rounds a half away from zero", () => {
  const journal = ["2024-01-01 Big", "    Assets:Vault    1234567.895 USD", "    Equity:Open"];
  const result = ledger({ "j.journal": journal }, ["-f", "j.journal", "balance", "--flat"]);
  expect(result.stdout).toBe(
    text([
      balanceLine("1,234,567.90 USD", "Assets:Vault"),
      balanceLine("-1,234,567.90 USD", "Equity:Open"),
      "------------------",
      cell("0"),
    ]),
  );
});

test("balance rounds each printed number from its exact sum", () => {
  const result = ledger({ "f.journal": FRACTIONS }, ["-f", "f.journal", "balance", "-F", "json"]);
  expect(JSON.parse(result.stdout)).toEqual({
    rows: [
      { account: "Assets", commodity: "USD", amount: "-1.00" },
      { account: "Assets:A", commodity: "USD", amount: "0.01" },
      { account: "Assets:A:X", commodity: "USD", amount: "0.01" },
      { account: "Assets:A:Y", commodity: "USD", amount: "0.01" },
      { account: "Assets:B", commodity: "USD", amount: "-1.01" },
      { account: "Assets:C", commodity: "USD", amount: "0.00" },
      { account: "Income", commodity: "USD", amount: "1.00" },
      { account: "Income:Z", commodity: "USD", amount: "1.00" },
    ],
    totals: [],
  });
});

test("text output never prints a negative zero", () => {
  const result = ledger({ "f.journal": FRACTIONS }, ["-f", "f.journal", "balance", "--flat", "Assets:C"]);
  expect(result.stdout).toBe(text([balanceLine("0.00 USD", "Assets:C"), "------------------", cell("0.00 USD")]));
});

test("register running total is the rounded exact sum, not a sum of rounded rows", () => {
  const result = ledger({ "f.journal": FRACTIONS }, ["-f", "f.journal", "register", "Assets", "-F", "json"]);
  const rows = JSON.parse(result.stdout).rows;
  expect(rows.map((row: { amount: string }) => row.amount)).toEqual(["0.01", "0.01", "-1.01", "0.00"]);
  expect(rows.map((row: { running: string }) => row.running)).toEqual(["0.01", "0.01", "-1.00", "-1.00"]);
});

test("register text: register order, cut descriptions, running total", () => {
  const result = ledger(files, ["-f", "main.journal", "register", "Assets:Bank"]);
  const account = "Assets:Bank:Checking";
  expect(result.stdout).toBe(
    text([
      registerLine("2024-01-15", "Paycheck", account, "4,250.00 USD", "4,250.00 USD"),
      registerLine("2024-01-15", "Transfer to second bank", account, "-1,000.00 USD", "3,250.00 USD"),
      registerLine("2024-02-01", "Rent and a very long des", account, "-1,300.00 USD", "1,950.00 USD"),
      registerLine("2024-02-20", "Euro cash", account, "-218.00 USD", "1,732.00 USD"),
      registerLine("2024-03-01", "Zoo tickets", account, "-30.00 USD", "1,702.00 USD"),
      registerLine("2024-03-10", 'Coffee, beans & "filters', account, "-18.40 USD", "1,683.60 USD"),
    ]),
  );
});

test("register keeps a running total per commodity and shows expanded postings", () => {
  const result = ledger(files, ["register", "-f", "main.journal", "-p", "2024-02", "Assets:Cash", "Equity"]);
  expect(result.stdout).toBe(
    text([
      registerLine("2024-02-20", "Euro cash", "Assets:Cash", "200.00 EUR", "200.00 EUR"),
      registerLine("2024-02-20", "Euro cash", "Equity:Conversion", "-200.00 EUR", "0.00 EUR"),
      registerLine("2024-02-20", "Euro cash", "Equity:Conversion", "218.00 USD", "218.00 USD"),
      registerLine("2024-02-29", "Dinner in Porto", "Assets:Cash", "-42.50 EUR", "-42.50 EUR"),
    ]),
  );
});

test("register CSV has full descriptions and RFC 4180 quoting", () => {
  const result = ledger(files, ["-f", "main.journal", "register", "Expenses", "-F", "csv"]);
  expect(result.stdout).toBe(
    text([
      "date,description,account,commodity,amount,running",
      "2024-02-01,Rent and a very long description that goes on,Expenses:Housing,USD,1300.00,1300.00",
      "2024-02-29,Dinner in Porto,Expenses:food,EUR,42.50,42.50",
      "2024-03-01,Zoo tickets,Expenses:Zoo,USD,30.00,1330.00",
      '2024-03-10,"Coffee, beans & ""filters""",Expenses:Food:Coffee,USD,18.40,1348.40',
    ]),
  );
});

test("--begin is inclusive, --end is exclusive, and the running total starts inside the range", () => {
  const result = ledger(files, ["-f", "main.journal", "register", "Assets:Bank:Checking", "-b", "2024-02-01", "-e", "2024-03-01", "-F", "json"]);
  expect(JSON.parse(result.stdout)).toEqual({
    rows: [
      { date: "2024-02-01", description: "Rent and a very long description that goes on", account: "Assets:Bank:Checking", commodity: "USD", amount: "-1300.00", running: "-1300.00" },
      { date: "2024-02-20", description: "Euro cash", account: "Assets:Bank:Checking", commodity: "USD", amount: "-218.00", running: "-1518.00" },
    ],
  });
});

test("an empty register prints nothing, an empty CSV only the header", () => {
  const empty = ledger(files, ["-f", "main.journal", "register", "-b", "2024-03-01", "-e", "2024-03-01"]);
  expect(empty.stdout).toBe("");
  expect(empty.code).toBe(0);
  const csv = ledger(files, ["-f", "main.journal", "register", "-p", "2023", "-F", "csv"]);
  expect(csv.stdout).toBe("date,description,account,commodity,amount,running\n");
});

test("stats text", () => {
  const result = ledger(files, ["-f", "main.journal", "stats"]);
  expect(result.stdout).toBe(
    text(["transactions: 7", "postings: 16", "accounts: 9", "commodities: EUR, USD", "first: 2024-01-15", "last: 2024-03-10"]),
  );
});

test("stats CSV quotes the commodity list", () => {
  const result = ledger(files, ["-f", "main.journal", "stats", "-F", "csv"]);
  expect(result.stdout).toBe(
    text(["key,value", "transactions,7", "postings,16", "accounts,9", 'commodities,"EUR, USD"', "first,2024-01-15", "last,2024-03-10"]),
  );
});

test("stats for one month uses the half-open period", () => {
  const result = ledger(files, ["-f", "main.journal", "stats", "--period", "2024-01", "-F", "json"]);
  expect(JSON.parse(result.stdout)).toEqual({
    transactions: 2,
    postings: 4,
    accounts: 3,
    commodities: ["USD"],
    first: "2024-01-15",
    last: "2024-01-15",
  });
});

test("stats with nothing in range", () => {
  const json = ledger(files, ["-f", "main.journal", "stats", "-p", "2023", "-F", "json"]);
  expect(JSON.parse(json.stdout)).toEqual({ transactions: 0, postings: 0, accounts: 0, commodities: [], first: null, last: null });
  const plain = ledger(files, ["-f", "main.journal", "stats", "-p", "2023"]);
  expect(plain.stdout).toBe(text(["transactions: 0", "postings: 0", "accounts: 0", "commodities: -", "first: -", "last: -"]));
});

const cafe = { "cafe.journal": CAFE, "p.db": CAFE_PRICES };

test("balance -X converts every posting on its own date and rounds it at once", () => {
  const result = ledger(cafe, ["-f", "cafe.journal", "--prices", "p.db", "-X", "USD", "balance", "Expenses", "Assets:Wallet", "-F", "json"]);
  expect(JSON.parse(result.stdout)).toEqual({
    rows: [
      { account: "Assets:Wallet", commodity: "USD", amount: "-15.16" },
      { account: "Expenses", commodity: "USD", amount: "15.17" },
      { account: "Expenses:Cafe", commodity: "USD", amount: "15.17" },
    ],
    totals: [{ commodity: "USD", amount: "0.01" }],
  });
});

test("register -X shows converted postings and ends on the balance amount", () => {
  const result = ledger(cafe, ["-f", "cafe.journal", "--prices", "p.db", "-X", "USD", "register", "Expenses:Cafe", "-F", "csv"]);
  expect(result.stdout).toBe(
    text([
      "date,description,account,commodity,amount,running",
      "2024-06-01,Three coffees,Expenses:Cafe,USD,1.10,1.10",
      "2024-06-01,Three coffees,Expenses:Cafe,USD,1.10,2.20",
      "2024-06-01,Three coffees,Expenses:Cafe,USD,1.10,3.30",
      "2024-06-10,Refund,Expenses:Cafe,USD,-0.13,3.17",
      "2024-06-20,Beans,Expenses:Cafe,USD,12.00,15.17",
    ]),
  );
});

test("a posting without a price fails the run with the posting's line and no output", () => {
  const result = ledger(cafe, ["-f", "cafe.journal", "--prices", "p.db", "-X", "USD", "register"]);
  expect(result.code).toBe(1);
  expect(result.stdout).toBe("");
  expect(result.stderr.trimEnd()).toBe("ledger: cafe.journal:16: no price to convert GBP to USD on 2024-06-25");
});

test("postings removed by the account or date filter are never converted", () => {
  const byAccount = ledger(cafe, ["-f", "cafe.journal", "--prices", "p.db", "-X", "USD", "balance", "--flat", "Assets:Wallet"]);
  expect(byAccount.stdout).toBe(text([balanceLine("-15.16 USD", "Assets:Wallet"), "------------------", cell("-15.16 USD")]));
  expect(byAccount.code).toBe(0);
  const byDate = ledger(cafe, ["-f", "cafe.journal", "--prices", "p.db", "-X", "USD", "balance", "--flat", "--end", "2024-06-25", "-F", "csv"]);
  expect(byDate.stdout).toBe(text(["account,commodity,amount", "Assets:Wallet,USD,-15.16", "Expenses:Cafe,USD,15.17"]));
});

test("-X without a prices file works when everything is already in that commodity", () => {
  const ok = ledger(files, ["-f", "main.journal", "-X", "USD", "balance", "Income", "--flat", "-F", "csv"]);
  expect(ok.stdout).toBe(text(["account,commodity,amount", "Income:Salary,USD,-4250.00"]));
  const missing = ledger(files, ["-f", "main.journal", "-X", "USD", "balance", "Assets:Cash"]);
  expect(missing.code).toBe(1);
  expect(missing.stdout).toBe("");
  expect(missing.stderr.trimEnd()).toBe("ledger: main.journal:19: no price to convert EUR to USD on 2024-02-20");
});

test("stats ignores -X", () => {
  const result = ledger(cafe, ["-f", "cafe.journal", "-X", "USD", "stats", "-F", "json"]);
  expect(JSON.parse(result.stdout)).toEqual({ transactions: 4, postings: 10, accounts: 4, commodities: ["EUR", "GBP"], first: "2024-06-01", last: "2024-06-25" });
});
