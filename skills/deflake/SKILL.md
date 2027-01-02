---
name: deflake
description: Find and fix the cause of a flaky or slow test the hour it shows, instead of rerunning to green. Use without being asked when a test fails in code the change did not touch, when a check is rerun to get green, when a worker or a report calls a failure flaky, pre-existing, unrelated or environmental, when a test or suite passes its time budget, when the user says "flaky", "slow tests" or "deflake", or for /deflake.
---

# Deflake

A flake is a defect with an owner. Open it the hour you see it. A rerun that goes green hides the cause, and every later run pays for it.

Here is why it is worth the hour. On 2 Jan 2027, four e2e-heavy workers in agentic-artifacts ran 54 to 68 minutes each. Each had 9 to 12 failed results. The wave's median was 8.5 failed results per worker, against 2 the day before. Most were gate reruns on 2 s, 5 s and 30 s timeouts in tests the workers had not touched. The cause was one gate that ran 12 to 17 runnable threads against a budget of 4 on a 12-core host. Its test shards, `maxWorkers` and browser workers ignored the budget.

CI did not show it. Moor reran CI on 3 of 40 PRs and agentic-artifacts on 2 of 40. The cost sat in local reruns inside workers.

Read `<pstack>/skills/principle-fix-root-causes/SKILL.md` and `<pstack>/skills/principle-prove-it-works/SKILL.md` before you start.

## Rules

- Save the failing output before any rerun.
- One rerun is allowed, and only to keep a merge moving. The second identical rerun is a miss.
- A retry in the runner config, a skip or quarantine, a weakened assertion, and a raised timeout with no named cause are never fixes.
- Raise a limit only after you name the cause and bound it. State the number that justifies the new limit.
- Groundwork's own suite, for example, went red at host load 42, with 10 per-test timeouts at 5000 ms. The 20 s limit came after a shared 3-slot queue bounded that load.
- The feature item does not wait on the flake. Once the failure shows on the base commit, record it and let the item go on.
- A fresh worker owns the flake in parallel.

## 1. Capture

Record these before anything else:

- the test id and the failing line
- the log, trace, screenshot or video path
- the host load (`cat /proc/loadavg`) and how many checks ran at once
- the command, the commit and the runner flags

## 2. Reproduce on the base commit

Run the one failing test in a worktree at the base commit, first unloaded and then under load:

```
python3 -I <this skill's folder>/scripts/repeat_run.py --runs 20 --keep <dir> -- <command for the one test>
python3 -I <this skill's folder>/scripts/repeat_run.py --runs 20 --load auto --keep <dir> -- <same command>
```

- `--load auto` starts two busy loops per core for the whole session. A test that fails only under load points to a timeout or a race.
- The summary prints `fails`, `fail_rate`, `upper_95`, `median_s` and `p90_s`. Exit 0 means no run failed.
- Each failing run's output lands in `<dir>/run-<i>.log`. Read those before you guess.
- On a shared host, wrap the loaded run in `sh <newman-mode skill folder>/scripts/host-slot.sh`. A busy loop per core starves every other session.
- Repeat only the flaky target, never the whole proof. In moor, "repeat the proof 3 times serially" cost one worker 95 minutes.
- Loops on separate targets may run at once when they share no port, path or stack.

## 3. Classify

| Cause class | Sign | Fix |
| --- | --- | --- |
| CPU-starved timeout | Fails only under load, near its limit | Fit inner parallelism (shards, `maxWorkers`, browser workers) to cores divided by host slots |
| Fixed sleep | A sleep before the assertion | Wait on the condition itself, with a deadline |
| Shared state or order | Passes alone, fails in the suite or in another order | Fresh state per test, and teardown that resets it |
| Shared host resource | Two runs collide on a port, temp path or compose project name | Port 0, a fresh temp dir per test, a unique project name per run |
| Real clock or timezone | Fails near midnight, a month end, a DST change or in another zone | Inject the clock and pin the zone in the test |
| Live network or external service | DNS errors, rate limits, remote 5xx | A local fake or recorded fixture. Keep the live call as a separate opt-in check |
| Real race in the product | The product code misorders under load | Fix the product, and add a test that forces the interleaving |

## 4. When it will not reproduce

Do not close it. Add instrumentation so the next failure names its cause, and say what you added. In moor, one PR added a recorder to every test browser. The next failure then shows what removed the terminal from the page.

## 5. Prove

Rerun the same command under the same load that reproduced it. Report `fails` of `runs` and `upper_95`. For example, 0 of 30 under `--load auto` means a failure rate under 10%. 0 of 200 means under 1.5%, so raise `--runs` for a rare flake. Report `median_s` and `p90_s` before and after.

## Slow tests

The suite budget is 10 minutes. A single test's budget is whatever the repo sets.

1. Rank the slowest tests from the runner's own timing report, such as `pytest --durations=20`, JUnit XML or `go test -json`.
2. Fix the top offenders with a shared fixture or warm state, a narrower target, real parallelism or a wait instead of a sleep.
3. Fit parallelism to the run's CPU budget, which is cores divided by host slots. Oversubscription was the measured cause above.
4. Never delete coverage to save time.
5. Prove it with `median_s` and `p90_s` from `repeat_run.py`, before and after, on the same host and load.

## Dispatch

- Give each flake one fresh worker, with the capture from step 1 as its brief. It runs beside feature work.
- Run at most two deflake workers at a time per session.
- Brief repeats on the flaky target only.
- Send heavy repeats through `host-slot.sh`.

## Reply

- The flake or slow test, its cause class and the fix.
- The before and after `fails` of `runs`, `upper_95`, `median_s`, `p90_s` and the load.
- Or "not reproduced, instrumented", with what you added and where the next failure will show.
