# 11 Errors

Every part of the program reports problems the same way.

## What a failed run looks like

- **Nothing is written to standard output.** Not a partial report, not a
  header. Build the complete output first and write it only when the whole
  run has succeeded.
- Standard error gets exactly one line, starting with `ledger: `.
- The exit code is 1 for a problem with a file and 2 for a usage error
  ([09-cli.md](09-cli.md)).

Only one problem is reported per run: the first one met when following the
pipeline in [ARCHITECTURE.md](ARCHITECTURE.md).

## Problems in files (exit code 1)

```
ledger: FILE:LINE: MESSAGE
```

`FILE` is the path exactly as the user wrote it (on the command line or in
the config file), `LINE` is the 1-based line number, `MESSAGE` is one of the
fixed texts below, with nothing added. This layout is what
`LedgerError.message` produces; always throw a `LedgerError` with the right
file and line and let the CLI print it.

```
ledger: household.journal:6: invalid amount
```

| File | Message | Line reported |
| --- | --- | --- |
| journal | `expected a transaction header` | the line |
| journal | `invalid date` | the header line |
| journal | `posting outside of a transaction` | the posting line |
| journal | `invalid account name` | the posting line |
| journal | `invalid amount` | the posting line |
| journal | `transaction needs at least two postings` | the transaction's header line |
| journal | `only one posting may omit its amount` | the transaction's header line |
| journal | `transaction does not balance` | the transaction's header line |
| journal | `nothing to infer for the elided amount` | the transaction's header line |
| journal | `no price to convert FROM to TO on DATE` | the posting line |
| prices | `invalid price line` | the line |
| prices | `invalid date` | the line |
| config | `invalid config line` | the line |
| config | `unknown config key` | the line |
| config | `invalid config value` | the line |

**Every** file problem has a line number, including the ones that concern a
whole transaction and the missing-price error, which is found long after
parsing. That is why transactions and postings carry their line.

The one exception is a file that cannot be read at all (it does not exist,
is a directory, ...), for the journal, the prices file or a `--config` file:

```
ledger: FILE: cannot read file
```

## Usage errors (exit code 2)

```
ledger: MESSAGE
```

The wording of `MESSAGE` is free; it should say what is wrong.
