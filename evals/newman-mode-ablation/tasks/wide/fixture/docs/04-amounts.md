# 04 Amounts

This document is the only place that defines how quantities are stored,
rounded and printed. Every report and every output format follows it.

## Quantities in input

A quantity in a journal, a prices file or anywhere else is written as

```
[-]DIGITS[.DIGITS]
```

with at least one digit before the point and, if there is a point, one to six
digits after it. No `+` sign, no thousands separators, no exponent, nothing
before or after. `12`, `12.5`, `-0.000001` are quantities; `1,000`, `1.`,
`.5`, `+1`, `1.1234567` and `1e3` are not.

`parseQuantity(text)` returns the quantity in micros (`"12.5"` gives
`12500000`), or `null` if the text is not a quantity.

## Exact arithmetic

Amounts are added exactly, as integer micros. A journal may hold more decimals
than are displayed (`0.005 USD` with a precision of 2); they are never dropped
or rounded while calculating. **Rounding happens only at the moment a number
is printed**, and each printed number is rounded on its own from its exact
value. A total is therefore the rounded exact sum, not the sum of rounded
rows: two rows of `0.005` each print as `0.01` and their total prints as
`0.01` as well, and a running total of `0.005`, `0.010`, `0.015` prints as
`0.01`, `0.01`, `0.02`.

The only exception is currency conversion, which has its own rounding rule in
[05-prices.md](05-prices.md).

## Precision

Every commodity has a *display precision*, the number of decimals it is
printed with: `DEFAULT_PRECISION` (2) unless the config file sets another one
for that commodity ([10-config.md](10-config.md)). Precision is between 0 and
6.

## Rounding

Rounding is **half away from zero**: a value exactly halfway between two
neighbours goes to the one with the larger absolute value. At precision 2,
`1.005` becomes `1.01`, `-1.005` becomes `-1.01`, `1.0049` becomes `1.00`.

`roundMicros(micros, precision)` returns the rounded value, still in micros:
`roundMicros(1005000, 2)` is `1010000` and `roundMicros(-1005000, 2)` is
`-1010000`.

## Printing a quantity

`formatQuantity(micros, precision, grouped)` turns a quantity into text:

1. Round to `precision` as above.
2. Print the integer part, a `.`, and exactly `precision` decimals. With a
   precision of 0 there is no point: `1500000` at precision 0 is `2`.
3. If `grouped` is true, the integer part gets a `,` between groups of three
   digits: `1,234,567.89`. The decimals are never grouped.
4. A negative value gets a leading `-`. A value that rounds to zero is printed
   without a sign, whatever it was before rounding: `-0.004` at precision 2
   is `0.00`, never `-0.00`.

Where grouping is used is decided by the output format
([08-formats.md](08-formats.md)): text output groups, CSV and JSON do not.

## Printing an amount

In text output an amount is the quantity, one space, and the commodity code:
`-1,234.50 USD`. CSV and JSON carry the commodity in a field of its own.
