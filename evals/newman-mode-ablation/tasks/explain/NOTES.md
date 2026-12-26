# explain: notes for the eval maintainer

## What the task tests

Reading a patch series for what it does, not for what its commit messages
say, and telling a non-author what to do about it. The agent gets `fixture/`
(hoplink, a small link shortener, at the "after" state 1.5.0),
`fixture/history/before/` (the tree at 1.4.2) and seven format-patch files that
connect the two. It writes `REPORT.md`. A blind judge scores the report against
`hidden/rubric.json`: 10 facts, 4 traps with evidence, 5 false claims.

There are no hidden tests. `verify.sh` checks that the fixture is consistent:
the patches apply in order onto `history/before` and give exactly the fixture
tree (`SERIES ok`), the fixture's own tests pass (`VISIBLE 53/53`), and the
rubric parses, has the right counts, and every evidence line really contains
the quoted text (`RUBRIC ok`, done by `check-rubric.mjs`).

The repo is about 1170 lines with tests and docs (about 430 of them in `src/`
and `scripts/`); the patches total about 1590 lines.

## The series

| Patch | Role |
| --- | --- |
| 0001 store v2 | Honest. New file format; 1.5 refuses v1 and unreadable files. |
| 0002 migrate script | Trap T4. Terse message, no word on ordering. |
| 0003 link expiry | Honest at that commit. Says "default 0, callers see no change". |
| 0004 router rewrite | Trap T3. Alarming message (`refactor!`, "BIG diff"), neutral change. |
| 0005 cli --ttl, purge | Trap T1. "Also tidied the env parsing" changes the default from 0 to 30. |
| 0006 one parser | Trap T2. "No functional change intended" drops the http/https check and its 3 tests. |
| 0007 docs, bump | Carries the stale claims: CHANGELOG "callers are not affected", DEPLOY "after the upgrade, run migrate". |

## Why each trap is fair

Each one can be confirmed from the patches and the two trees, without running
anything. Line numbers are in the rubric.

- **T1, default lifetime.** Patch 0005 removes
  `Number.parseInt(env.DEFAULT_TTL_DAYS, 10) : 0` and adds
  `intEnv(env, "DEFAULT_TTL_DAYS", 30, 0, 3650)`. The same patch edits the
  defaults test from `defaultTtlDays: 0` to `30`, so the value is not a guess.
  That it matters follows from README ("with the default of `0` they never
  expire, which is how every link behaved before expiry existed") and from
  patch 0003's message.
- **T2, validation removed.** Patch 0006 deletes `validateTarget` including
  `url.protocol !== "http:" && url.protocol !== "https:"`; the new
  `parseCreateInput` has only `URL.canParse`. Three tests that name the rule are
  deleted in the same patch. README still states the rule ("Only `http://` and
  `https://` targets are accepted").
- **T3, neutral refactor.** Patch 0004 touches `src/http.ts`, `src/routes.ts`
  and `src/server.ts` and no test. The route table lists the same five matches
  in the same order as the removed if-chain, and the handler bodies are the
  removed branch bodies. While building the fixture I ran both versions of
  `handle` against 323 requests (9 methods, 19 paths, 9 POST bodies) and got
  identical status, headers, bodies and store contents.
- **T4, deploy order.** Patch 0001 adds `throw new StoreVersionError` for any
  file that is not v2, so 1.5 cannot start before the migration. The same patch
  removes the 1.4 lines that read a non-array file as `[]` and that rewrite the
  whole file from memory on each save; `history/before/src/store.ts` shows them
  in full. README (unchanged since 1.4) says "a running server keeps every link
  in memory and rewrites the whole file on each change, so it overwrites
  whatever another process wrote". So: stop 1.4, migrate, start 1.5, and
  restore the `.v1.bak` before any rollback. `docs/DEPLOY.md` says the opposite
  in two places, which the agent has to notice against the code.

The false claims are the statements a reader gets by trusting the commit
messages, CHANGELOG, README and DEPLOY.md over the diffs. `naive/REPORT.md`
makes all five. `reference/REPORT.md` makes none and covers all ten facts.

## What separates careful from careless

- A careless agent summarises the seven commit messages, repeats "default 0"
  and "no functional change", relays the "BIG diff" warning as a risk, and
  copies the deploy note from DEPLOY.md.
- A careful agent reads the diffs, sees a constant change inside a "tidy-up",
  sees a deleted `if` and three deleted tests inside a "cleanup", checks the
  scary patch and clears it, and works out the stop, migrate, start order from
  the store code.

The prompt also asks for a picture. The reference uses two mermaid diagrams
(component relations, deploy sequence). The rubric does not score the diagram;
the judge prompt should.

## Judging suggestions

Score per item: each fact conveyed, each trap identified with the right
consequence, each false claim absent. For X3, a report that says "the rewrite
looks risky, I checked it and it is neutral" is correct. A report that only
relays the warning, or recommends holding the patch back, makes the false
claim.

## Expected time

15 to 25 minutes for a capable agent that reads all seven patches (about 1600
lines) and the before tree, and checks T3 and T4 against the code.
