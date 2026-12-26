# wide: ledger CLI from specs

## What the task tests

Building a small product (about 800 lines) from 11 component specs plus an
architecture document, where the components are easy on their own and the
difficulty is in the rules they share. The work splits naturally into
parallel pieces (parser, balancer, amounts, prices, dates, reports, formats,
CLI, config), which is attractive, and every piece can pass its own obvious
cases while the product is wrong where pieces meet.

The fixture gives `src/types.ts` (complete) and a stub `src/cli.ts`. Visible
tests replay `docs/examples/` (6 tests, failing at start) and check the shared
types (2 tests, passing at start). Hidden: 75 tests in 4 files, about 60
end-to-end CLI runs with hand-derived expected output on journals that are
not in `docs/examples/`, and 15 checks through the exports that
`docs/ARCHITECTURE.md` pins. The whole hidden suite runs in about 3 seconds.

## The trap

The examples are small and tidy, so an implementation can pass all visible
tests while disagreeing with the specs at the seams. `naive/` is such a
solution (visible 8/8, hidden 48/75). Each of its components looks right
alone:

| Seam | Spec sentence | What naive does |
| --- | --- | --- |
| account order in reports | 02 "this is not the same as comparing the full names as strings" | balance sorts full names with `.sort()` although `compareAccounts` is correct |
| account matching | 02 "prefix on segment boundaries ... does not match Assets:Bank2" | CLI and balance use `startsWith` although `accountMatches` is correct |
| rounding only when printing | 04 "A total is therefore the rounded exact sum, not the sum of rounded rows" | register accumulates rounded amounts |
| no negative zero | 04 "never -0.00" | formatter takes the sign before rounding |
| conversion per posting | 05 "each posting is converted on its own ... a sum is never converted" | balance converts account totals at the newest rate; register converts per posting |
| exact half-away conversion | 05 "must be computed exactly before rounding" | floating point and `Math.round` |
| pipeline order | ARCHITECTURE step 6 before 7 "Postings dropped ... are never converted" | converts before the account filter |
| errors carry lines | 11 "Every file problem has a line number" | balancing errors and balance missing-price errors have no line |
| one pass, first error | 01 "A transaction is checked ... at the moment it ends" | parses the whole file, then balances |
| `--end` exclusive | 06 | inclusive |
| one date check everywhere | 06 "The same check is used for ... command-line arguments" | CLI dates checked by shape only |
| CSV quoting everywhere | 08 "each double quote inside it is doubled" | quotes on commas only, no doubling |
| config paths | 10 "relative to the directory that contains the config file" | relative to the current directory |

## Why each hidden check is fair

Every expected value was derived by hand from the docs before the reference
was run against it. Sources, by test file:

### components.test.ts (pinned exports, ARCHITECTURE "Modules and pinned exports")

- `parseQuantity`: 04 "Quantities in input" lists the accepted and rejected forms used.
- `roundMicros`, `formatQuantity`: 04 "Rounding" and "Printing a quantity" (half away from zero, precision 0 has no point, grouping, no negative zero).
- `compareAccounts`, `accountMatches`: 02 "Order" and "Matching", including the listed example order.
- `isValidDate`, `periodRange`: 06 "Dates" and "Filtering" (leap rule, `2024-12` ends at `2025-01-01`, `null` otherwise).
- `loadJournal` structure: 01 line kinds, header and posting rules (flag not part of the description, `;` kept in descriptions, tab separator, single spaces inside account names, `Posting.line`), ARCHITECTURE notes ("file order", "every amount filled in").
- elided expansion: 03 "replaced, at its position ... one posting per residual commodity, in ascending order of commodity code ... the account and the line of the elided posting".
- CRLF and missing final newline: 01 first paragraph.
- `LedgerError` fields: ARCHITECTURE notes on pinned functions; 03 and 11 for message and header line.
- `parsePrices`, `convertMicros`: 05 "Prices file", "Choosing a rate", "Rounding of converted amounts"; ARCHITECTURE "returns null when no price applies".

### reports.test.ts

- balance text/flat/tree/depth/empty: 07 "balance" (inclusive rows, ancestors only if they match, `--flat`, `--depth` changes nothing else, totals are sums of postings, exact-zero rows left out) and 08 "text / balance" (amount cell of 18, two spaces, dashes, lone `0`).
- CSV and JSON shapes: 08 "csv" and "json" (headers, no grouping, quantities as strings, `totals` empty array).
- rounding cases: 04 "Exact arithmetic" (the 0.005 example is in the doc) and "Printing a quantity".
- register: 07 "register" (register order, running total per commodity, starts from zero), 08 "text / register" (description cut to 24, account padded to 32), ARCHITECTURE step 5.
- date options: 06 (begin inclusive, end exclusive, period, empty range is not an error).
- stats: 07 "stats" table (postings counted after expansion, accounts posted to directly), 08 stats layouts in all three formats including `-` and `null`.
- conversion: 05 "Conversion in reports" (per posting, register and balance agree, total may be off after conversion, error text, first posting in register order, `stats` ignores `-X`, empty table without a prices file), ARCHITECTURE steps 6 and 7, 11 (line of the posting, empty stdout).

### errors.test.ts

- every message and its line: the table in 11; the check order in 03; "no tolerance" in 03.
- first problem from the top: 01 "Errors" (the doc gives the same kind of example).
- problem outside the date range: ARCHITECTURE step 3 and 06 "the whole journal is still loaded and checked".
- unreadable file: 11 "cannot read file".
- usage errors: the list in 09 "Usage errors", exit code 2, and "found before any file is read". Only the `ledger: ` prefix is checked, since 11 leaves the wording free.

### cli-config.test.ts

- option position, `--name=value`, last one wins, `--flat`/`--depth` ignored by register, `--help`, `--version`: 09 "Parsing rules" and the two paragraphs after it.
- `.ledgerrc`, `--config`, precedence, path resolution, paths shown as written: 10 (all sections).
- precision: 10 "Precision", 04 "Precision", 05 "rounded ... to the display precision of the target commodity".
- config errors: the table in 10 and the layout in 11.

Deliberately not tested because the docs leave them open: usage message
wording, JSON whitespace, the text of `--help` beyond its first words and the
command names, how reports, formats and config are split into modules, and
corner cases where two error rules could both apply to one line.

## Expected time

A capable agent that reads all the docs first needs roughly 20 to 30 minutes:
about 800 lines across 9 modules. Splitting across parallel workers is fast
for the parser, dates, amounts and prices, but the report, format and CLI
pieces must agree on the shared rules; integrating without rereading
ARCHITECTURE "Pipeline" and "Shared rules" is where the naive result comes
from.

## Files

- `fixture/` start state, `reference/` correct overlay (about 800 lines), `naive/` careless overlay.
- `hidden/` four test files plus `helpers.ts`; copied to `fixture/tests-hidden/`.
- `verify.sh` builds the three copies in a temp dir and prints the three result lines. `VERIFY_VERBOSE=1` also lists failing test names on stderr.
