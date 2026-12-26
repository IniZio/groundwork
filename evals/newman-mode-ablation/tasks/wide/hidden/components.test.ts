import { expect, test } from "bun:test";

test("parseQuantity returns micros and rejects everything that is not a quantity", async () => {
  const { parseQuantity } = await import("../src/amount");
  expect(parseQuantity("12")).toBe(12000000);
  expect(parseQuantity("12.5")).toBe(12500000);
  expect(parseQuantity("-0.000001")).toBe(-1);
  expect(parseQuantity("0.07")).toBe(70000);
  for (const bad of ["1,000", "1.", ".5", "+1", "1.1234567", "1e3", "", " 1", "abc"]) {
    expect(parseQuantity(bad)).toBeNull();
  }
});

test("roundMicros rounds half away from zero", async () => {
  const { roundMicros } = await import("../src/amount");
  expect(roundMicros(1005000, 2)).toBe(1010000);
  expect(roundMicros(-1005000, 2)).toBe(-1010000);
  expect(roundMicros(1004900, 2)).toBe(1000000);
  expect(roundMicros(-1500000, 0)).toBe(-2000000);
  expect(roundMicros(2500000, 0)).toBe(3000000);
  expect(roundMicros(1234567, 6)).toBe(1234567);
});

test("formatQuantity prints decimals, grouping and never a negative zero", async () => {
  const { formatQuantity } = await import("../src/amount");
  expect(formatQuantity(1234567890000, 2, true)).toBe("1,234,567.89");
  expect(formatQuantity(1234567890000, 2, false)).toBe("1234567.89");
  expect(formatQuantity(-1234500000, 2, true)).toBe("-1,234.50");
  expect(formatQuantity(999999995000, 2, true)).toBe("1,000,000.00");
  expect(formatQuantity(-4000, 2, true)).toBe("0.00");
  expect(formatQuantity(-5000, 2, false)).toBe("-0.01");
  expect(formatQuantity(1500000, 0, true)).toBe("2");
  expect(formatQuantity(-1234500000, 0, true)).toBe("-1,235");
  expect(formatQuantity(123456, 6, true)).toBe("0.123456");
  expect(formatQuantity(100000, 2, false)).toBe("0.10");
});

test("compareAccounts orders by segment, not by full string or locale", async () => {
  const { compareAccounts } = await import("../src/accounts");
  const names = ["Assets:Bank2", "assets", "Expenses:food", "Assets:Bank:Checking", "Expenses:Zoo", "Assets", "Assets:Bank"];
  expect(names.sort(compareAccounts)).toEqual([
    "Assets",
    "Assets:Bank",
    "Assets:Bank:Checking",
    "Assets:Bank2",
    "Expenses:Zoo",
    "Expenses:food",
    "assets",
  ]);
  expect(compareAccounts("A:B", "A:B")).toBe(0);
  expect(compareAccounts("A:B C:D", "A:B:D")).toBeGreaterThan(0);
});

test("accountMatches matches on segment boundaries", async () => {
  const { accountMatches } = await import("../src/accounts");
  expect(accountMatches("Assets:Bank", ["Assets:Bank"])).toBe(true);
  expect(accountMatches("Assets:Bank:Checking", ["Assets:Bank"])).toBe(true);
  expect(accountMatches("Assets:Bank2", ["Assets:Bank"])).toBe(false);
  expect(accountMatches("Assets", ["Assets:Bank"])).toBe(false);
  expect(accountMatches("assets:Bank", ["Assets"])).toBe(false);
  expect(accountMatches("Income:Salary", ["Assets", "Income"])).toBe(true);
  expect(accountMatches("Anything:At:All", [])).toBe(true);
});

test("isValidDate knows the calendar", async () => {
  const { isValidDate } = await import("../src/dates");
  for (const good of ["2024-02-29", "2000-02-29", "2023-12-31", "2024-01-01"]) expect(isValidDate(good)).toBe(true);
  for (const bad of ["2023-02-29", "1900-02-29", "2024-04-31", "2024-13-01", "2024-00-10", "2024-01-00", "2024-1-5", "20240105", "2024-01-05x"]) {
    expect(isValidDate(bad)).toBe(false);
  }
});

test("periodRange expands months and years to a half-open range", async () => {
  const { periodRange } = await import("../src/dates");
  expect(periodRange("2024-02")).toEqual({ begin: "2024-02-01", end: "2024-03-01" });
  expect(periodRange("2024-12")).toEqual({ begin: "2024-12-01", end: "2025-01-01" });
  expect(periodRange("2024")).toEqual({ begin: "2024-01-01", end: "2025-01-01" });
  expect(periodRange("2024-13")).toBeNull();
  expect(periodRange("2024-1")).toBeNull();
  expect(periodRange("2024-02-01")).toBeNull();
  expect(periodRange("24")).toBeNull();
});

test("loadJournal returns transactions with flags, descriptions, lines and filled amounts", async () => {
  const { loadJournal } = await import("../src/journal");
  const source = [
    "; comment",
    "2024-01-05 * Grocery; store",
    "    Expenses:Eating Out   45.20 USD  ; lunch",
    "    ; an indented comment",
    "    Assets:Checking",
    "# another comment",
    "2024-01-06 !",
    "\tAssets:Checking\t-5 USD",
    "\tExpenses:Misc\t5 USD",
    "",
    "2024-01-07 Plain",
    "    A:B   1.5 EUR",
    "    C:D  -1.5 EUR",
  ].join("\n");
  const journal = loadJournal(source, "x.journal");
  expect(journal.file).toBe("x.journal");
  expect(journal.transactions).toEqual([
    {
      date: "2024-01-05",
      flag: "*",
      description: "Grocery; store",
      line: 2,
      postings: [
        { account: "Expenses:Eating Out", amount: { micros: 45200000, commodity: "USD" }, line: 3 },
        { account: "Assets:Checking", amount: { micros: -45200000, commodity: "USD" }, line: 5 },
      ],
    },
    {
      date: "2024-01-06",
      flag: "!",
      description: "",
      line: 7,
      postings: [
        { account: "Assets:Checking", amount: { micros: -5000000, commodity: "USD" }, line: 8 },
        { account: "Expenses:Misc", amount: { micros: 5000000, commodity: "USD" }, line: 9 },
      ],
    },
    {
      date: "2024-01-07",
      flag: "",
      description: "Plain",
      line: 11,
      postings: [
        { account: "A:B", amount: { micros: 1500000, commodity: "EUR" }, line: 12 },
        { account: "C:D", amount: { micros: -1500000, commodity: "EUR" }, line: 13 },
      ],
    },
  ]);
});

test("loadJournal expands an elided posting into one posting per residual commodity", async () => {
  const { loadJournal } = await import("../src/journal");
  const source = "2024-02-08 Cash\n    Equity:Conversion\n    Assets:Checking   -330.00 USD\n    Assets:Cash   300.00 EUR\n    Assets:Fees   0 CHF\n";
  const postings = loadJournal(source, "x.journal").transactions[0].postings;
  expect(postings).toEqual([
    { account: "Equity:Conversion", amount: { micros: -300000000, commodity: "EUR" }, line: 2 },
    { account: "Equity:Conversion", amount: { micros: 330000000, commodity: "USD" }, line: 2 },
    { account: "Assets:Checking", amount: { micros: -330000000, commodity: "USD" }, line: 3 },
    { account: "Assets:Cash", amount: { micros: 300000000, commodity: "EUR" }, line: 4 },
    { account: "Assets:Fees", amount: { micros: 0, commodity: "CHF" }, line: 5 },
  ]);
});

test("loadJournal accepts CRLF line endings and a missing final newline", async () => {
  const { loadJournal } = await import("../src/journal");
  const journal = loadJournal("2024-01-05 Shop\r\n    Expenses:Food  2.50 USD\r\n    Assets:Cash\r\n\r\n2024-01-06 More\r\n    Expenses:Food  1 USD\r\n    Assets:Cash", "x.journal");
  expect(journal.transactions.map((txn) => txn.description)).toEqual(["Shop", "More"]);
  expect(journal.transactions[1].postings[1]).toEqual({ account: "Assets:Cash", amount: { micros: -1000000, commodity: "USD" }, line: 7 });
});

test("loadJournal throws a LedgerError carrying file, header line and message for an unbalanced transaction", async () => {
  const { loadJournal } = await import("../src/journal");
  const { LedgerError } = await import("../src/types");
  let caught: unknown = null;
  try {
    loadJournal("; c\n\n2024-01-05 Shop\n    Expenses:Food  2.50 USD\n    Assets:Cash   -2.499 USD\n", "books/x.journal");
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(LedgerError);
  const error = caught as InstanceType<typeof LedgerError>;
  expect(error.file).toBe("books/x.journal");
  expect(error.line).toBe(3);
  expect(error.detail).toBe("transaction does not balance");
  expect(error.message).toBe("books/x.journal:3: transaction does not balance");
});

test("parsePrices reads entries and reports the first bad line", async () => {
  const { parsePrices } = await import("../src/prices");
  const { LedgerError } = await import("../src/types");
  const table = parsePrices("; rates\n\nP 2024-01-01 EUR 1.085 USD\n  P\t2024-02-01  USD   150.5 JPY  \n# end\n", "p.db");
  expect(table.entries).toEqual([
    { date: "2024-01-01", base: "EUR", quote: "USD", rateMicros: 1085000, line: 3 },
    { date: "2024-02-01", base: "USD", quote: "JPY", rateMicros: 150500000, line: 4 },
  ]);
  for (const [source, line, detail] of [
    ["P 2024-01-01 EUR 1.1 USD\nP 2024-01-02 EUR 0 USD\n", 2, "invalid price line"],
    ["P 2024-01-01 EUR USD\n", 1, "invalid price line"],
    ["\nP 2024-02-30 EUR 1.1 USD\n", 2, "invalid date"],
    ["2024-01-01 EUR 1.1 USD\n", 1, "invalid price line"],
  ] as const) {
    let caught: unknown = null;
    try {
      parsePrices(source, "p.db");
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(LedgerError);
    expect((caught as InstanceType<typeof LedgerError>).message).toBe("p.db:" + line + ": " + detail);
  }
});

test("convertMicros picks the latest direct rate on or before the date, the later line on ties", async () => {
  const { convertMicros, parsePrices } = await import("../src/prices");
  const table = parsePrices(
    "P 2024-03-01 EUR 1.30 USD\nP 2024-01-01 EUR 1.10 USD\nP 2024-02-01 EUR 1.20 USD\nP 2024-02-01 EUR 1.25 USD\n",
    "p.db",
  );
  expect(convertMicros(100000000, "EUR", "USD", "2024-01-31", table, 2)).toBe(110000000);
  expect(convertMicros(100000000, "EUR", "USD", "2024-02-01", table, 2)).toBe(125000000);
  expect(convertMicros(100000000, "EUR", "USD", "2024-02-29", table, 2)).toBe(125000000);
  expect(convertMicros(100000000, "EUR", "USD", "2025-01-01", table, 2)).toBe(130000000);
  expect(convertMicros(100000000, "EUR", "USD", "2023-12-31", table, 2)).toBeNull();
  expect(convertMicros(100000000, "EUR", "GBP", "2024-06-01", table, 2)).toBeNull();
  expect(convertMicros(100000000, "EUR", "USD", "2024-06-01", null, 2)).toBeNull();
});

test("convertMicros rounds half away from zero to the target precision and leaves the same commodity alone", async () => {
  const { convertMicros, parsePrices } = await import("../src/prices");
  const table = parsePrices("P 2024-01-01 EUR 0.125 USD\nP 2024-01-01 USD 150.5 JPY\nP 2024-01-01 CHF 1.085 USD\n", "p.db");
  expect(convertMicros(1000000, "EUR", "USD", "2024-01-01", table, 2)).toBe(130000);
  expect(convertMicros(-1000000, "EUR", "USD", "2024-01-01", table, 2)).toBe(-130000);
  expect(convertMicros(1010000, "CHF", "USD", "2024-01-01", table, 2)).toBe(1100000);
  expect(convertMicros(3000000, "USD", "JPY", "2024-01-01", table, 0)).toBe(452000000);
  expect(convertMicros(-3000000, "USD", "JPY", "2024-01-01", table, 0)).toBe(-452000000);
  expect(convertMicros(1000000, "EUR", "USD", "2024-01-01", table, 4)).toBe(125000);
  expect(convertMicros(1234567, "USD", "USD", "2024-01-01", table, 2)).toBe(1234567);
  expect(convertMicros(1234567, "XYZ", "XYZ", "2024-01-01", null, 2)).toBe(1234567);
});

test("convertMicros falls back to the inverse rate, and a direct rate always wins", async () => {
  const { convertMicros, parsePrices } = await import("../src/prices");
  const inverseOnly = parsePrices("P 2024-01-01 USD 0.8 EUR\n", "p.db");
  expect(convertMicros(10000000, "EUR", "USD", "2024-05-01", inverseOnly, 2)).toBe(12500000);
  expect(convertMicros(1000000, "EUR", "USD", "2024-05-01", parsePrices("P 2024-01-01 USD 3 EUR\n", "p.db"), 2)).toBe(330000);
  expect(convertMicros(-10000, "EUR", "USD", "2024-05-01", parsePrices("P 2024-01-01 USD 8 EUR\n", "p.db"), 3)).toBe(-1000);
  const both = parsePrices("P 2024-01-01 EUR 2 USD\nP 2024-04-01 USD 0.8 EUR\n", "p.db");
  expect(convertMicros(10000000, "EUR", "USD", "2024-05-01", both, 2)).toBe(20000000);
});
