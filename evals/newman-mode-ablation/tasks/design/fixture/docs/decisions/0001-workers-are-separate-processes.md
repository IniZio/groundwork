# 0001. Workers are separate processes sharing one data directory

Status: Accepted

## Context

jobq is linked into the web workers (eight Bun processes per host behind the
load balancer) and into the background workers (four more). Operators and cron
also run the command line, and each run is a new process. All of them point at
the same data directory. A request that is retried usually lands on a different
process from the first attempt.

## Decision

The data directory is the only shared state. A process may keep nothing in
memory that another process would need in order to give the right answer: no
module-level tables, no per-process caches of queue state, no singletons that
remember what was submitted or claimed. Two processes that run the same
operation at the same moment must get the same outcome as if they had run one
after the other.

## Consequences

Anything that must be decided once across workers is decided by the file
system, not by a variable. Tests that use a single process do not prove a
feature works; run it from two processes.
