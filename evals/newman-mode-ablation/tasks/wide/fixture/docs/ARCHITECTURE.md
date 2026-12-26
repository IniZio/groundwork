# Architecture

`ledger` is a pipeline: read files, build a list of postings, reduce it to a
report, print the report. Every stage is a small module under `src/`.

## Modules and pinned exports

Other tooling imports the following names directly, so the file names,
export names and signatures in this table are fixed. Everything else (how you
split reports, formatting and config into files, any extra helpers) is up to
the implementer.

| File | Export | Spec |
| --- | --- | --- |
| `src/types.ts` | everything already in the file; do not rename or remove anything | this document |
| `src/amount.ts` | `parseQuantity(text: string): number \| null` | 04 |
| `src/amount.ts` | `roundMicros(micros: number, precision: number): number` | 04 |
| `src/amount.ts` | `formatQuantity(micros: number, precision: number, grouped: boolean): string` | 04 |
| `src/accounts.ts` | `compareAccounts(a: string, b: string): number` | 02 |
| `src/accounts.ts` | `accountMatches(account: string, prefixes: string[]): boolean` | 02 |
| `src/dates.ts` | `isValidDate(text: string): boolean` | 06 |
| `src/dates.ts` | `periodRange(period: string): { begin: string; end: string } \| null` | 06 |
| `src/journal.ts` | `loadJournal(text: string, file: string): Journal` | 01, 03 |
| `src/prices.ts` | `parsePrices(text: string, file: string): PriceTable` | 05 |
| `src/prices.ts` | `convertMicros(micros: number, from: string, to: string, date: string, table: PriceTable \| null, precision: number): number \| null` | 05 |
| `src/cli.ts` | the executable entry point: `bun src/cli.ts [ARGS]` | 09 |

Notes on the pinned functions:

- `loadJournal` parses **and** balances. The `Journal` it returns has every
  amount filled in (no elided amounts are left), transactions in file order,
  postings in file order. `file` is the path to show in error messages; the
  function does not read from disk.
- `loadJournal` and `parsePrices` report problems by throwing a `LedgerError`
  (from `src/types.ts`) whose `file` is the `file` argument, whose `line` is
  the 1-based line number and whose `detail` is the message text from
  [11-errors.md](11-errors.md).
- `convertMicros` returns `null` when no price applies; it never throws.

## Shared types

`src/types.ts` is complete. The important points:

- **Quantities are integers.** A quantity is stored as a whole number of
  *micros*, millionths of one unit: `12.50` is `12500000`. `MICROS` is
  `1000000`. All arithmetic on money is integer arithmetic on micros; nothing
  is ever summed as a floating-point decimal.
- `Amount` is `{ micros, commodity }`.
- `Posting` carries the 1-based `line` it was read from, `Transaction` the
  `line` of its header.
- `LedgerError(file, line, detail)` is the one error type for problems in
  input files. Its `message` is already in the shared layout
  `FILE:LINE: DETAIL` (or `FILE: DETAIL` when `line` is `null`).
- `UsageError` is the error type for a wrong command line.
- `DEFAULT_PRECISION` (2) and `AMOUNT_WIDTH` (18) are used by every report.

## Pipeline

A run of the CLI does these steps in this order. The order is part of the
specification: it decides which error is reported and which postings are
converted.

1. Parse the command line and validate every argument ([09-cli.md](09-cli.md)).
   No file is read before the arguments are known to be valid.
2. Load the config file, if there is one ([10-config.md](10-config.md)).
3. Read and load the **whole** journal ([01-journal.md](01-journal.md),
   [03-balancing.md](03-balancing.md)), then the prices file if one is
   configured ([05-prices.md](05-prices.md)). An error anywhere in either file
   stops the run, even when the offending line would be filtered out later.
4. Keep the transactions inside the date range ([06-dates.md](06-dates.md)).
5. Put the transactions in *register order*: ascending date, and for equal
   dates the order they have in the journal file. Postings keep their order
   inside the transaction.
6. Keep the postings whose account matches the account arguments
   ([02-accounts.md](02-accounts.md)).
7. Convert the remaining postings if an exchange commodity is set
   ([05-prices.md](05-prices.md)). Postings dropped in steps 4 and 6 are never
   converted, so they can never cause a missing-price error.
8. Build the report ([07-reports.md](07-reports.md)) from those postings.
9. Print it in the requested format ([08-formats.md](08-formats.md)).

`stats` uses the transactions as they are after step 4 and skips steps 5 to 7.

Output is all or nothing: when a run fails, at any step, nothing at all is
written to standard output ([11-errors.md](11-errors.md)).

## Shared rules

These rules are written down once and used by more than one component. If two
parts of the program disagree about one of them, the program is wrong.

| Rule | Defined in | Used by |
| --- | --- | --- |
| Exact sums, rounding half away from zero, only when printing | 04 | every report, every format |
| How a quantity is printed (decimals, grouping, no negative zero) | 04 | every report, every format |
| Display precision per commodity | 04, 10 | printing, conversion |
| Account order | 02 | balance, anything that lists accounts |
| Account matching on segment boundaries | 02 | balance, register |
| Register order | this document, step 5 | register, missing-price errors |
| Conversion per posting, rounded at once | 05 | balance, register |
| `--end` is exclusive | 06 | every command, `--period` |
| Error layout `ledger: FILE:LINE: DETAIL` and exit codes | 11 | journal, balancing, prices, config, CLI |
| CSV quoting, no trailing whitespace | 08 | every report |
