# 09 Command line

```
ledger [OPTIONS] COMMAND [ACCOUNT...]
```

Run as `bun src/cli.ts ...`. `COMMAND` is `balance`, `register` or `stats`.

## Options

| Option | Value | Meaning |
| --- | --- | --- |
| `-f`, `--file` | path | journal file |
| `--prices` | path | prices file ([05-prices.md](05-prices.md)) |
| `-X`, `--exchange` | commodity code | convert to this commodity |
| `-b`, `--begin` | date | [06-dates.md](06-dates.md) |
| `-e`, `--end` | date | [06-dates.md](06-dates.md) |
| `-p`, `--period` | `YYYY` or `YYYY-MM` | [06-dates.md](06-dates.md) |
| `-F`, `--format` | `text`, `csv`, `json` | [08-formats.md](08-formats.md) |
| `--depth` | integer, 1 or more | balance only ([07-reports.md](07-reports.md)) |
| `--flat` | none | balance only |
| `--config` | path | config file ([10-config.md](10-config.md)) |
| `-h`, `--help` | none | print usage and exit |
| `--version` | none | print the version and exit |

Parsing rules:

- Options may appear **anywhere** on the command line, before or after the
  command and between account arguments.
  `ledger balance -f j.journal Assets --flat` and
  `ledger --flat -f j.journal balance Assets` are the same.
- An option's value is the next argument (`--file j.journal`, `-f j.journal`).
  Long options also accept `--name=value` (`--file=j.journal`).
- The first argument that is not an option or an option's value is the
  command; the remaining ones are account arguments.
- If an option is given more than once, the last one wins.
- `--flat` and `--depth` are accepted and ignored by `register` and `stats`.
- Relative paths on the command line are relative to the current directory.

`--help` prints a usage text to standard output and exits with 0, whatever
else is on the command line. The text starts with `Usage: ledger` and names
the three commands. `--version` prints `ledger VERSION`, with the version
from `package.json`, and exits with 0.

## Exit codes

| Code | When |
| --- | --- |
| 0 | the report was printed |
| 1 | a problem with a file: it cannot be read, or its content is wrong ([11-errors.md](11-errors.md)) |
| 2 | a usage error: the command line itself is wrong |

## Usage errors

These are usage errors (exit code 2):

- no command, or an unknown command
- an unknown option
- an option that needs a value at the end of the command line
- a `--format` that is not `text`, `csv` or `json`
- a `--begin` or `--end` that is not a real date, a `--period` that is not
  `YYYY` or `YYYY-MM`
- `--period` together with `--begin` or `--end`
- a `--depth` that is not an integer of 1 or more
- an `--exchange` that is not a commodity code
- account arguments given to `stats`
- no journal: neither `--file` nor a `file` key in the config

All of them except the last are found before any file is read, so they are
reported even if the journal does not exist.
