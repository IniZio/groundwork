# jobq

A small job queue that keeps its state as files in one data directory. Web
workers submit jobs, background workers claim and complete them. It runs on Bun
and has no dependencies.

Before changing behaviour, read `docs/decisions/` (the decision records) and
`docs/operations.md` (how it is deployed and drilled). They are short, and the
rules in them are binding.

## Library

```ts
import { openQueue, JobqError } from "./src/index.ts";

const queue = openQueue("/var/lib/jobq");

const job = queue.submit("email", { to: "a@example.com" });
queue.get(job.id);                 // Job, throws JobqError ENOTFOUND
queue.list();                      // Job[], oldest first
queue.list({ state: "queued" });   // filtered
queue.claim("worker-1");           // oldest queued Job, now running, or undefined
queue.complete(job.id, { ok: true, output: { sent: 1 } });
queue.stats();                     // { queued, running, done, total }
```

All calls are synchronous.

A `Job` has at least these fields:

| field | meaning |
| --- | --- |
| `id` | opaque string matching `/^j_[a-z0-9]+$/`; callers must not parse it |
| `kind` | job kind, `/^[a-z][a-z0-9_.-]{0,63}$/` |
| `payload` | a JSON object |
| `createdAt` | milliseconds since the epoch |
| `state` | `"queued"`, `"running"` or `"done"` |
| `workerId`, `claimedAt` | present once claimed |
| `result`, `finishedAt` | present once done |

Errors raised on purpose are `JobqError` with a `code`: `EINVAL` (bad argument),
`ENOTFOUND` (no such job), `ESTATE` (the job is in the wrong state).

`openQueue(dataDir, { now })` accepts a clock for tests.

## Command line

```
bun src/cli.ts [--data <dir>] <command>

  submit <kind> <payload-json>
  get <id>
  list [--state <state>]
  claim <worker-id>
  complete <id> <result-json>
  stats
```

The data directory comes from `--data`, else `JOBQ_DATA`, else `./data`. Every
command prints one line of JSON on stdout and exits 0. `claim` prints `null`
when nothing is queued. A `JobqError` prints `error: <CODE> <message>` on stderr
and exits 2.

## Source layout

| file | role |
| --- | --- |
| `src/index.ts` | the public surface |
| `src/queue.ts` | queue operations |
| `src/storage.ts` | the only module that touches the file system; crash drill hooks |
| `src/ids.ts`, `src/validate.ts`, `src/errors.ts`, `src/types.ts` | small helpers |
| `src/cli.ts` | command line |

## Tests

```
bun test
```
