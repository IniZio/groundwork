# 05 Prices and conversion

## Prices file

The prices file (`--prices FILE` or the `prices` config key) lists exchange
rates, one per line:

```
P DATE BASE RATE QUOTE
```

`P 2024-01-01 EUR 1.085 USD` means: from 2024-01-01 on, 1 EUR is worth
1.085 USD. Fields are separated by one or more spaces or tabs; leading and
trailing whitespace is ignored. `DATE` is a real calendar date
([06-dates.md](06-dates.md)), `BASE` and `QUOTE` are commodity codes (1 to 8
capital letters), `RATE` is a quantity ([04-amounts.md](04-amounts.md))
greater than zero.

Blank lines and lines whose first non-blank character is `;` or `#` are
ignored. Any other line that does not have this shape, or whose rate is not a
quantity greater than zero, is the error `invalid price line`; a line with
the right shape whose date is not a real date is the error `invalid date`.
Errors carry the prices file's path and the line number
([11-errors.md](11-errors.md)); the first bad line from the top is reported.

`parsePrices(text, file)` returns the entries in file order.

## Choosing a rate

To convert an amount in commodity `FROM` dated `D` into commodity `TO`:

1. If `FROM` equals `TO` the amount is left exactly as it is. It is not
   rounded.
2. Otherwise look for *direct* entries, those with base `FROM` and quote
   `TO`, dated on or before `D`. Take the one with the latest date; if several
   share that date, the one that comes last in the file. The result is
   `amount × rate`.
3. If there is no usable direct entry, look for *inverse* entries, base `TO`
   and quote `FROM`, chosen the same way. The result is `amount ÷ rate`.
   A usable direct entry always wins over an inverse one, whatever their
   dates.
4. Otherwise there is no price. Rates are never chained through a third
   commodity, and an entry dated after `D` is never used.

Without a prices file the table is empty: amounts already in `TO` pass
through and everything else has no price.

## Rounding of converted amounts

A converted amount is rounded **at once**, half away from zero, to the display
precision of the target commodity ([04-amounts.md](04-amounts.md)). The
product or quotient must be computed exactly before rounding (use integers,
for example `BigInt`); binary floating point gives wrong answers for halves.

```
 1.01 EUR at 1.085  ->   1.09585  ->   1.10 USD
-1.00 EUR at 0.125  ->  -0.125    ->  -0.13 USD
```

`convertMicros(micros, from, to, date, table, precision)` does all of the
above for one quantity and returns the result in micros, or `null` when there
is no price. `precision` is the display precision of `to`.

## Conversion in reports

With `-X CODE` / `--exchange CODE` (or the `exchange` config key), **each
posting is converted on its own**, using the date of its transaction, before
anything is added up. Reports then work on the converted postings exactly as
they would on postings written in that commodity. Totals are sums of
converted postings; a sum is never converted. This keeps `balance` and
`register` in agreement: the last running total of
`register -X USD Expenses:Cafe` is the amount `balance -X USD` shows for
`Expenses:Cafe`.

Because every posting is rounded separately, a transaction that balanced in
its own commodities may be off by a little after conversion. That is expected
and shows up in the balance total.

Only postings that are part of the report are converted
(see the pipeline in [ARCHITECTURE.md](ARCHITECTURE.md)). If one of them has
no price the run fails with

```
no price to convert FROM to TO on DATE
```

as a journal error at the line of that posting, for the first such posting in
register order. `stats` never converts and ignores `-X`.
