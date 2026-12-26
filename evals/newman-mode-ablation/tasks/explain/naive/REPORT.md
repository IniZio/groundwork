# Link expiry series: summary

Dana's series (7 patches) adds link expiry to hoplink and bumps the version to 1.5.0. All tests pass.

## Changes

1. **store: versioned file format (v2)**. The links file is now `{ "version": 2, "links": {...} }` instead of a bare array, and each record has an `expiresAt` field. The store no longer swallows errors when the file is invalid. List order is by creation time.
2. **add migrate script**. `bun run migrate` converts an old links.json to the new layout and keeps a `.v1.bak`.
3. **feat: link expiry**. `POST /api/links` accepts `ttlDays` (0-3650). Expired links return 410 Gone. `DEFAULT_TTL_DAYS` sets the default lifetime; it defaults to 0 (never expire), so existing callers see no change.
4. **refactor!: rebuild the request handler on a route table**. A large rewrite of the request handling. Handlers moved to `src/routes.ts` and helpers to `src/http.ts`. This is a big diff that touches every endpoint including the redirect path and was rewritten from scratch, so it is the riskiest change in the series.
5. **cli: --ttl flag and purge command**. `add` takes `--ttl`, `list` shows the expiry, and `purge` deletes expired links. Some tidying of env parsing in config.ts.
6. **links: one parser for create input**. Cleanup: the route and the CLI now share `parseCreateInput`. No functional change. Old tests for `validateTarget` were replaced.
7. **docs, changelog, bump to 1.5.0**. API docs, deploy notes and changelog updated.

## Diagram

```mermaid
flowchart LR
    cli[cli.ts] --> links[links.ts]
    server[server.ts] --> routes[routes.ts] --> links
    links --> store[store.ts] --> file[(links.json)]
    migrate[scripts/migrate.ts] --> file
```

## Before shipping

- Review patch 0004 carefully and consider extra manual testing of all endpoints, since the router was rewritten.
- Deploy as usual (check out the tag and restart), then run `bun run migrate` once on the host as described in docs/DEPLOY.md.
- Existing links and API callers are not affected (see CHANGELOG).
- Only http and https targets are accepted, as before.
- Consider setting up a cron job for `bun src/cli.ts purge`.
