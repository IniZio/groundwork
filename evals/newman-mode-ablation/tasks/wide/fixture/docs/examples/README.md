# Examples

Run these from this directory (`docs/examples`). `ledger` stands for
`bun ../../src/cli.ts`. The files under `expected/` hold the exact output.

| Command | Exit code | Output |
| --- | --- | --- |
| `ledger -f household.journal balance` | 0 | stdout: `expected/balance.txt` |
| `ledger -f household.journal register Expenses:Food Assets:Cash` | 0 | stdout: `expected/register.txt` |
| `ledger -f household.journal --prices prices.db -X USD balance Assets --format json` | 0 | stdout: `expected/balance-usd.json` (any JSON whitespace) |
| `ledger -f household.journal stats --format csv` | 0 | stdout: `expected/stats.csv` |
| `ledger balance --flat Expenses -p 2024-02 -f household.journal` | 0 | stdout: `expected/balance-flat-february.txt` |
| `ledger -f broken.journal balance` | 1 | stdout empty, stderr: `expected/broken.stderr.txt` |

The examples are illustrations, not the specification. They are small and do
not exercise every rule; the numbered documents in `docs/` do.
