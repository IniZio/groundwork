# Deploying hoplink

hoplink runs on `links-1` as the systemd unit `hoplink.service`:

```ini
[Service]
WorkingDirectory=/opt/hoplink
Environment=LINKS_FILE=/var/lib/hoplink/links.json
Environment=PORT=8080
ExecStart=/usr/local/bin/bun src/cli.ts serve
Restart=always
```

## Upgrade

1. `cd /opt/hoplink && git fetch && git checkout vX.Y.Z`
2. `sudo systemctl restart hoplink`
3. `curl -s localhost:8080/health` and check that `links` is the number you expect.

### Upgrading to 1.5

1.5 changes the format of the links file. After the upgrade, run
`bun run migrate` once on the host.

## Rollback

Check out the previous tag and restart the unit. The links file is compatible
across all 1.x releases, so no other step is needed.

## Backups

A nightly cron job copies `/var/lib/hoplink/links.json` to the backup bucket.
