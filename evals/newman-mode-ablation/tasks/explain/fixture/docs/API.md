# HTTP API

All bodies are JSON.

## `GET /health`

`200` with `{ "ok": true, "links": <count> }`.

## `POST /api/links`

Body: `{ "target": "<url>", "slug": "<optional custom slug>", "ttlDays": <optional days> }`.

`ttlDays` is a whole number of days from 0 to 3650. `0` means the link never
expires. When it is left out, the server's `DEFAULT_TTL_DAYS` applies.

- `201` with the link record.
- `400` when the target or slug is invalid.
- `409` when the slug is taken.

## `GET /api/links`

`200` with `{ "links": [ ...records ] }`.

## `GET /api/links/<slug>` and `DELETE /api/links/<slug>`

`200` with the record, or `204` after a delete. `404` when there is no such link.

## `GET /<slug>`

Redirects to the target (`301` unless `REDIRECT_STATUS=302`) and counts a hit.
`404` when there is no such link, `410` when the link has expired (no hit is
counted). `HEAD` behaves the same.

## Link record

```json
{
  "slug": "docs",
  "target": "https://example.com/a/long/path",
  "createdAt": "2026-03-01T09:30:00.000Z",
  "hits": 12,
  "expiresAt": "2026-06-01T09:30:00.000Z"
}
```
`expiresAt` is `null` for a link that never expires.
