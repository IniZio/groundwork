# 07 Reports

All reports work on the postings that are left after date filtering, ordering,
account matching and conversion (steps 4 to 7 of the pipeline in
[ARCHITECTURE.md](ARCHITECTURE.md)). This document says what each report
contains; [08-formats.md](08-formats.md) says how it is printed.

## balance

`ledger balance [ACCOUNT...]` shows a total per account and commodity.

**Rows.** By default the report is a tree: there is a row for every account
that received a matching posting *and for each of its ancestors*, and the
amount of a row is the *inclusive* total, the sum of the matching postings to
that account and to everything below it. An ancestor gets a row only if it
matches the account arguments itself, so `balance Assets:Bank` shows
`Assets:Bank` and the accounts below it but not `Assets`.

With `--flat` there is a row only for accounts that received a matching
posting directly, and the amount is the sum of those postings alone.

An account holding several commodities has one row per commodity. A row whose
exact sum is zero is left out (so an account whose sums are zero in every
commodity disappears); a sum that is not exactly zero is shown even if it
prints as `0.00`.

**Order.** Rows are in account order ([02-accounts.md](02-accounts.md)); the
rows of one account are in ascending order of commodity code.

**Depth.** `--depth N` hides the rows of accounts deeper than `N` segments. It
changes nothing else: the amounts of the remaining rows and the totals are
the same as without it.

**Totals.** The report ends with the sum of all matching postings per
commodity, in ascending order of commodity code, leaving out commodities
whose exact sum is zero. It is the sum of the postings, not of the rows.

## register

`ledger register [ACCOUNT...]` lists the matching postings one per row, in
register order (ascending date; for equal dates, the order of the
transactions in the journal file; within a transaction, the order of its
postings).

Each row has the transaction's date and description, the posting's account
and amount, and a *running total*: the exact sum of the amounts of this row
and all rows above it **that have the same commodity**. The running total
starts from zero at the first row of the report; rows excluded by the date
or account filter do not count towards it.

## stats

`ledger stats` summarises the transactions in the date range. It takes no
account arguments.

| Field | Value |
| --- | --- |
| `transactions` | number of transactions |
| `postings` | number of postings, after elided amounts have been filled in ([03-balancing.md](03-balancing.md)) |
| `accounts` | number of different accounts that are posted to directly |
| `commodities` | the commodity codes that occur, ascending |
| `first` | earliest transaction date |
| `last` | latest transaction date |

With no transactions in range the counts are 0, the commodity list is empty
and there is no first or last date.
