# history

How the repository got from 1.4.2 to its current state.

- `before/` is the complete tree at 1.4.2, before the series.
- `0001` to `0007` are the commits of the series in order, as
  `git format-patch` files. Applied in order onto `before/` they produce the
  current tree (everything outside this directory).

```
cp -r history/before /tmp/hoplink-before
cd /tmp/hoplink-before
for p in /path/to/history/000*.patch; do git apply "$p"; done
```
