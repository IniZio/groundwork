# 06 Dates and date filtering

## Dates

A date is written `YYYY-MM-DD`, always four, two and two digits. It must be a
real day in the proleptic Gregorian calendar: months 01 to 12, and a day that
exists in that month, with February having 29 days only in leap years (years
divisible by 4, except century years not divisible by 400). `2024-02-29` is a
date; `2023-02-29`, `2024-04-31`, `2024-13-01`, `2024-00-10` and `2024-1-5`
are not.

`isValidDate(text)` returns whether `text` is a date in this sense. The same
check is used for journal headers, prices file lines and command-line
arguments.

Dates compare as strings.

## Filtering

| Option | Meaning |
| --- | --- |
| `-b DATE`, `--begin DATE` | keep transactions dated on or after `DATE` |
| `-e DATE`, `--end DATE` | keep transactions dated **before** `DATE` |
| `-p PERIOD`, `--period PERIOD` | a whole year `YYYY` or a whole month `YYYY-MM` |

`--begin` is inclusive and `--end` is exclusive, so
`--begin 2024-01-01 --end 2024-02-01` is exactly January 2024, and a
transaction dated 2024-02-01 is left out.

`--period` is shorthand for a begin and an end: `--period 2024-02` means
`--begin 2024-02-01 --end 2024-03-01`, `--period 2024-12` ends at
`2025-01-01`, and `--period 2024` means `--begin 2024-01-01 --end 2025-01-01`.
`periodRange(period)` returns that pair, or `null` when `period` is not
`YYYY` or `YYYY-MM` with a month from 01 to 12.

A range that contains no transactions (including one whose begin is not before
its end) is not an error; the report is simply empty.

The filter selects whole transactions by their date. It only affects what is
reported: the whole journal is still loaded and checked, and prices are still
looked up by each posting's own date.

Invalid values and `--period` together with `--begin` or `--end` are usage
errors ([09-cli.md](09-cli.md)).
