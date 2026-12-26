# Operations note

## Deployment

Each host runs eight web workers and four background workers. Every worker is
its own Bun process and opens the same data directory, `/var/lib/jobq`. Cron
runs `bun src/cli.ts stats` once a minute, and operators use the command line by
hand. Nothing is shared between these processes except the directory.

## Data directory

```
jobs/<id>.json      one per job, written once
claims/<id>.json    present when a worker has claimed the job
results/<id>.json   present when the job is done
```

Back up with `rsync`. Leftover `*.tmp` files come from killed workers; they are
harmless and a weekly cron removes those older than a day.

## Latency

`submit` runs inside a web request. Its budget is 5 ms, and the queue holds a
few hundred thousand jobs between purges. `submit` must therefore cost the same
however many jobs exist: it must not list the `jobs` directory and must not read
other jobs. `list` and `stats` are allowed to scan.

## Crash drill

`src/storage.ts` counts the writes a process makes. Set `JOBQ_CRASH` to make the
process exit with code 86 at a chosen write:

| value | effect |
| --- | --- |
| `after:N` | exit right after the Nth write has taken effect |
| `mid:N` | exit half way through the Nth write, leaving a truncated `.tmp` file |

The drill for any command is: for N = 1, 2, 3 and so on until the command no
longer crashes, start from an empty directory, run the command with the fault,
then run the same command again without it. The second run must exit 0. After
it, every command must still work, `list` must show what a single clean run
would have shown, and nothing may be listed twice.

Run the drill for every command you add or change.
