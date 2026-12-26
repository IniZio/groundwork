# 0003. One write commits an operation

Status: Accepted

## Context

Workers are killed without warning: deploys, the memory limit, a host reboot.
A kill can land between any two writes, or in the middle of one.

## Decision

Every operation takes effect through exactly one storage write. Before that
write the operation has not happened; after it the operation has happened in
full. No operation depends on two files that have to agree with each other.

A job record is written once and never changed. A claim is one new file. A
result is one new file. The state of a job is worked out from which files
exist.

We do not use lock files or lock directories. A worker that dies while it holds
a lock would stop every other worker until a person removes the lock.

## Consequences

When a command is killed and then run again, the second run must succeed and
leave the directory as if the command had run once. The crash drill in
`docs/operations.md` checks this at every write.

A design that needs a second file to be kept in step with the first (an index,
a lookup table, a counter) breaks this record.
