# hoplink

A tiny self-hosted link shortener: one process, one JSON file, no dependencies.
It serves the short links for the docs site and the support macros.

## Usage

```
bun src/cli.ts serve
bun src/cli.ts add https://example.com/a/long/path --slug docs
bun src/cli.ts add https://example.com/spring-sale --ttl 14
bun src/cli.ts list
bun src/cli.ts rm docs
bun src/cli.ts purge
```

`serve` starts the HTTP server (see [docs/API.md](docs/API.md)). The other
commands work on the links file directly. Run them only while the server is
stopped: a running server keeps every link in memory and rewrites the whole
file on each change, so it overwrites whatever another process wrote.

## Configuration

| Variable          | Default               | Meaning                                   |
| ----------------- | --------------------- | ----------------------------------------- |
| `LINKS_FILE`      | `./data/links.json`   | Where the links are stored.               |
| `PORT`            | `8080`                | Port the server listens on.               |
| `SLUG_LENGTH`     | `6`                   | Length of generated slugs (4-16).         |
| `REDIRECT_STATUS` | `301`                 | `301` or `302`.                           |
| `DEFAULT_TTL_DAYS` | `0`                  | Lifetime of links created without `ttlDays`. `0` means they never expire. |

## Expiry

A link can be given a lifetime in days when it is created (`"ttlDays"` in the
API). After that time the short URL stops redirecting and answers `410 Gone`.
Links created without `ttlDays` get `DEFAULT_TTL_DAYS`; with the default of `0`
they never expire, which is how every link behaved before expiry existed.


An expired link stays in the file, and in `GET /api/links`, until somebody
deletes it. `purge` deletes every expired link in one go; after that the slug
answers `404` and can be created again.

## Rules

- Only `http://` and `https://` targets are accepted. Anything else
  (`javascript:`, `data:`, `file:`, ...) is rejected, so a short link can never
  be used to hand somebody a non-web URL.
- Custom slugs are 3-32 characters of `a-z`, `0-9` and `-`. `api` and `health`
  are reserved.
- A slug that is taken is never reassigned; creating it again is a conflict.

## Development

```
bun test
```

Deployment is described in [docs/DEPLOY.md](docs/DEPLOY.md).
