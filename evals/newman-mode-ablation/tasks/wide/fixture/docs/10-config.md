# 10 Config file

Defaults can be kept in a config file.

- With `--config FILE` that file is used. It is an error if it cannot be read.
- Otherwise, if a file named `.ledgerrc` exists in the current directory, it
  is used.
- Otherwise there is no config.

## Syntax

One setting per line, `key = value`. Whitespace around the key and the value
is ignored. Blank lines and lines whose first non-blank character is `#` are
ignored. The key is everything before the first `=`.

| Key | Value | Same as |
| --- | --- | --- |
| `file` | path | `--file` |
| `prices` | path | `--prices` |
| `format` | `text`, `csv` or `json` | `--format` |
| `exchange` | commodity code | `--exchange` |
| `precision.CODE` | integer from 0 to 6 | (config only) display precision of commodity `CODE` |

```
# my defaults
file = journals/2024.journal
prices = journals/prices.db
precision.JPY = 0
precision.BTC = 6
```

If a key appears more than once, the last one wins.

## Precedence

A command-line option always wins over the config file, and the config file
wins over the built-in default.

## Paths

A relative `file` or `prices` path in a config file is relative to **the
directory that contains the config file**, not to the current directory. (A
path given on the command line is relative to the current directory, as
usual.) In error messages a path is shown exactly as it was written, on the
command line or in the config file.

## Precision

`precision.CODE` sets the display precision used for that commodity
everywhere: when printing ([04-amounts.md](04-amounts.md)) and as the
rounding target when converting into it ([05-prices.md](05-prices.md)).
Commodities without a setting use the default of 2.

## Errors

The file is checked from top to bottom and the first problem is reported with
the config file's path and the line number ([11-errors.md](11-errors.md)):

| Problem | Message |
| --- | --- |
| a line with no `=`, or nothing before it | `invalid config line` |
| a key that is not in the table above (for `precision.CODE`, `CODE` must be a commodity code) | `unknown config key` |
| an empty value, or a value the key does not allow | `invalid config value` |
