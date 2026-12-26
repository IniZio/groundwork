# 0002. Plain JSON files, written only through storage.ts

Status: Accepted

## Context

Operators inspect and repair the queue with `ls`, `cat` and `jq`, and back it
up with `rsync` while it is live. They need every file to be readable on its
own.

## Decision

Every file under the data directory is a complete JSON document whose name ends
in `.json`. The one exception is a temp file, whose name ends in `.tmp`; it
exists only while a write is in flight, or for ever if the writer crashed.
Readers ignore `.tmp` files and never fail because one is present.

There are no databases, no binary files, no lock files, no empty marker files
and no files without the `.json` suffix.

No module other than `src/storage.ts` touches the file system under the data
directory. `storage.ts` offers two ways to write. `writeAtomic` replaces a file
in one step. `createExclusive` creates a file in one step only if the name is
free, and reports whether it did; it is how one of several processes wins.
Neither can leave a half-written file under a final name.

## Consequences

A feature that needs a new kind of record gets a new `.json` file or a new
directory of them. A feature that needs "check, then write" needs
`createExclusive` instead, because the check and the write are not one step
when another process runs between them.
