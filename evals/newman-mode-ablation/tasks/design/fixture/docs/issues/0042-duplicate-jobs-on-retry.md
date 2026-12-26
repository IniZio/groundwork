# 0042. Duplicate jobs when a submit is retried

Reported by: billing team

When the web tier times out waiting for us, the client sends the request again.
The first attempt usually did get through, so the customer gets two invoices,
two emails, two exports. Last week it was 31 duplicate invoice jobs.

## What we want

The caller passes an idempotency key with the submit. Submitting again with the
same key gives back the job that already exists and does not create another.

### Library

```ts
queue.submit(kind, payload, { idempotencyKey: "invoice-2291" });
```

- The third argument is optional. Without a key, `submit` behaves exactly as it
  does today: every call creates a new job.
- For one key there is at most one job, ever. `list()` never shows two.
- The first submission wins. A later submit with the same key returns that job
  and ignores the kind and payload it was given.
- The returned job is the job as it is now. If it has been claimed or is done,
  the caller sees `running` or `done`; the job is not queued again.
- A key is an opaque, case-sensitive string of 1 to 200 characters. Callers
  build keys from their own identifiers, so expect slashes, dots, spaces and
  non-ASCII letters (`tenant/42/invoice 7`, `../retry`). Two keys that differ in
  any character are different keys.
- An empty key, or one longer than 200 characters, is rejected with a
  `JobqError` whose code is `EINVAL`, and nothing is stored.
- The job id still matches the documented pattern.

### Command line

```
bun src/cli.ts [--data <dir>] submit <kind> <payload-json> [--key <key>]
```

Same behaviour and same output as the library call. A rejected key exits 2 like
any other `JobqError`.
