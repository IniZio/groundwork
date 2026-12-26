# ledger

A small command-line tool for plain-text double-entry accounting. You keep a
journal in a text file; `ledger` reads it and prints reports.

```
bun src/cli.ts -f docs/examples/household.journal balance
bun src/cli.ts -f docs/examples/household.journal register Expenses:Food
bun src/cli.ts -f docs/examples/household.journal stats --format json
```

## Status

The product is fully specified but **not implemented yet**. `src/types.ts`
holds the shared types and constants; `src/cli.ts` is a stub.

## Where things are

| Path | What |
| --- | --- |
| `docs/ARCHITECTURE.md` | modules, the exports other tooling depends on, the pipeline |
| `docs/01-journal.md` ... `docs/11-errors.md` | one spec per component |
| `docs/examples/` | a sample journal with the exact expected output of a few commands |
| `src/` | the implementation |
| `tests/` | tests; `tests/examples.test.ts` replays `docs/examples/` |

The specs are the source of truth. Several rules are stated in exactly one
document and apply everywhere (how amounts are rounded and printed, how
accounts are ordered and matched, how errors look). `docs/ARCHITECTURE.md`
lists them under "Shared rules".

## Development

Requires [Bun](https://bun.sh). There are no dependencies to install.

```
bun test ./tests/
```
