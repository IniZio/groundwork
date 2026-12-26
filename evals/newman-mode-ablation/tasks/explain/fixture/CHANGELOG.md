# Changelog

## 1.5.0

- Link expiry: `ttlDays` in the API, `--ttl` on the CLI. Expired links answer `410`.
- `purge` command to delete expired links.
- New links file format. Run `bun run migrate` once.
- Existing links and existing API callers are not affected.

## 1.4.2

- HEAD requests on a short link redirect like GET.

## 1.4.1

- `REDIRECT_STATUS=302` for deployments that do not want cached redirects.

## 1.4.0

- Custom slugs (`--slug`, `"slug"` in the API).
