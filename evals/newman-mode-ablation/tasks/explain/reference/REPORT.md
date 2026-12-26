# hoplink 1.5: what changed, and what to settle before shipping

## Short version

The series adds link expiry and it works: the 53 tests pass. It is not ready
to ship as it stands. Four things need you:

1. **The upgrade is not a plain restart.** The links file changes format. The
   old server must be stopped, the file migrated, and only then 1.5 started.
   `docs/DEPLOY.md` describes the wrong order and its rollback section is now
   dangerous. (Do)
2. **New links expire after 30 days by default.** The commit messages, README
   and CHANGELOG all say the default is "never". The code says 30. (Decide)
3. **Non-web targets are accepted again.** A "cleanup" commit dropped the rule
   that a target must be `http` or `https`. (Fix or accept; I recommend fix)
4. **Nothing deletes expired links.** `purge` exists but nobody runs it. (Decide)

One thing looks alarming and is not: the router rewrite in patch 0004 changes
no behaviour.

## How the parts relate

```mermaid
flowchart TD
    cli["src/cli.ts<br/>add --ttl, list, rm, purge (new)"]
    routes["src/routes.ts + src/http.ts<br/>(new files, code moved from server.ts)"]
    server["src/server.ts<br/>(now only the listener)"]
    config["src/config.ts<br/>DEFAULT_TTL_DAYS, fallback 30"]
    links["src/links.ts<br/>parseCreateInput, createLink,<br/>resolveLink, purgeExpired"]
    store["src/store.ts<br/>reads and writes format v2 only"]
    file[("links.json<br/>v1 array -> v2 object")]
    migrate["scripts/migrate.ts<br/>v1 -> v2, writes .v1.bak"]

    server --> routes
    routes -->|"POST: create, GET /slug: resolve"| links
    cli -->|"add, purge"| links
    config -->|"default lifetime"| routes
    config -->|"default lifetime"| cli
    links --> store
    store <--> file
    migrate -->|"run once, between stop and start"| file
```

```mermaid
sequenceDiagram
    participant Op as Operator
    participant Old as hoplink 1.4
    participant F as links.json
    participant New as hoplink 1.5
    Op->>Old: 1. systemctl stop hoplink
    Op->>F: 2. bun run migrate /var/lib/hoplink/links.json
    Note over F: now v2, links.json.v1.bak kept
    Op->>New: 3. check out v1.5.0, systemctl start hoplink
    Op->>New: 4. curl /health, compare the link count
```

## What the feature does

- A link can have a lifetime in whole days, 0 to 3650: `"ttlDays"` in
  `POST /api/links`, `--ttl <days>` on `add`. `0` means never.
- Every record has a new field `expiresAt` (`null` means never).
- After `expiresAt` the short URL answers **410 Gone**: no redirect, no hit
  counted. The record stays in the file and in the API.
- `purge` (CLI only) deletes all expired links. After that the slug answers 404
  and can be created again.

## Patch by patch

| Patch | Says | Actually |
| --- | --- | --- |
| 0001 store v2 | New file format | Accurate. Also: 1.5 refuses to start on an old or unreadable file. 1.4 treated those as "no links". |
| 0002 migrate script | "converts an old links.json" | Accurate but says nothing about *when*. See item 1. |
| 0003 link expiry | Feature, default 0 = never | Accurate at that commit. Patch 0005 makes the "default 0" sentence false. |
| 0004 router rewrite | "BIG diff, look closely" | Pure move. No behaviour change. See below. |
| 0005 cli --ttl, purge | "also tidied the env parsing" | The tidy-up changes the default lifetime from never to 30 days. See item 2. |
| 0006 one parser | "No functional change intended" | Removes the http/https rule and its tests. See item 3. |
| 0007 docs, 1.5.0 | Docs and version | Deploy note has the wrong order. CHANGELOG says callers are unaffected, which is false. |

## 1. Deploy order (do this, and fix the docs first)

The order is: **stop 1.4, migrate, start 1.5.** The reasons are all in the code.

- 1.5 will not start on an unmigrated file. `LinkStore.open` throws
  `StoreVersionError` for anything that is not version 2 (patch 0001). With
  `Restart=always` in the unit, the service would crash-loop.
- 1.4 must not be running during or after the migration. It keeps every link
  in memory and rewrites the whole file on each change, including each
  redirect hit. It would overwrite the migrated file with the old format.
- 1.4 must never be started on a migrated file. It reads a file that is not
  an array as an empty store (`history/before/src/store.ts`, line 25) and
  writes that empty store back on the next change. That deletes every link.

So the usual `systemctl restart` in `docs/DEPLOY.md` is not enough, and its new
note, "After the upgrade, run `bun run migrate` once", is the wrong way round.

Two details when you run it:

- Give the script the path: `bun run migrate /var/lib/hoplink/links.json`.
  Without an argument it uses `LINKS_FILE` from *your shell*, and falls back
  to `./data/links.json`. The production path is only set inside the unit.
- It writes `links.json.v1.bak` beside the file and refuses to run if that
  backup already exists. Running it again on a migrated file is harmless.

**Rollback** now means: stop 1.5, copy `links.json.v1.bak` over `links.json`,
then start 1.4. Links created on 1.5 are lost. The DEPLOY.md sentence "the
links file is compatible across all 1.x releases" must go.

Existing links are safe through the migration: each one gets
`expiresAt: null`, so none of them will ever expire.

## 2. Default lifetime is 30 days (decide)

Patch 0003 added `DEFAULT_TTL_DAYS` with a fallback of 0. Patch 0005 rewrote
the env parsing and the fallback became 30 (`src/config.ts`, last line of
`loadConfig`; the test in `tests/config.test.ts` was changed from 0 to 30 in
the same patch). The commit message does not mention it.

Effect: after the upgrade, every link created without an explicit lifetime
stops working 30 days later. That covers every existing API caller, because
none of them sends `ttlDays`, and `add` without `--ttl`. The docs-site and
support-macro links created from then on would go dead after a month.

Your options:

- **Keep "never" as the default** (what the README promises). Change the
  fallback back to 0, or set `DEFAULT_TTL_DAYS=0` in the unit as a stopgap.
- **Keep 30 days.** Then say so in README and CHANGELOG, and tell callers that
  want permanent links to send `"ttlDays": 0`.

I recommend the first. Whichever you choose, the README ("default `0`") and the
CHANGELOG line "existing API callers are not affected" must match the code.

## 3. The http/https rule is gone (fix)

README says only `http://` and `https://` targets are accepted. Until patch
0006 `validateTarget` enforced that. Patch 0006 replaced it with
`parseCreateInput`, which only checks that the string parses as a URL. The
same patch deleted the three tests that covered the rule (two in
`tests/links.test.ts`, one in `tests/server.test.ts`), which is why the suite
is still green.

I checked: `POST /api/links` with `"target": "javascript:alert(1)"` now returns
201, and the short URL answers a 301 with that value in `Location`. The
removed test listed `data:`, `file:` and `ftp:` targets too; nothing rejects
those now either.

The fix is small: put the protocol check back into `parseCreateInput` and
restore the tests. I would not ship without it.

## 4. Expired links pile up (decide)

Expired links stay in the file until someone runs `purge`. Nothing schedules
it. `purge` is a CLI command, and README says CLI commands that edit the file
must only run while the server is stopped, because the running server will
overwrite the file from memory. So a cron job that runs `purge` beside the
live server would not work.

Decide whether you want purging at all (a purged slug becomes reusable and
turns from 410 into 404), and if so whether it needs an HTTP endpoint or a
maintenance window.

## Not a problem: the router rewrite (patch 0004)

The commit message asks for a close look, so I gave it one. It moves the
if-chain from `src/server.ts` into a table in `src/routes.ts` and the three
response helpers into `src/http.ts`. The table has the same five matches in
the same order (`/health`, `/api/links`, `/api/links/<slug>`, any other
`/api/...`, then a single-segment slug). The handler bodies are the old branch
bodies. Unsupported methods get the same 405 and `Allow` header as before, or
404 on the slug route as before.

The patch changes no test file, and the server tests from patch 0003 pass
unchanged on it. No action needed.

## Checklist before shipping

- [ ] Decide the default lifetime (item 2), then make code, README and CHANGELOG agree.
- [ ] Restore the http/https check and its tests (item 3).
- [ ] Rewrite the upgrade and rollback sections of `docs/DEPLOY.md` (item 1).
- [ ] Decide how expired links are purged (item 4).
- [ ] On deploy day: stop, migrate with the explicit path, start, check `/health`. Keep the `.v1.bak`.
