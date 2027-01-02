# Briefs and slicing

## Slicing

- A slice is thin and end to end. It owns every layer for one outcome. Never split backend from frontend.
- Shared types land first, in a tracer-bullet slice. Each file has one owner per wave.
- A wave with one slice on nontrivial work means decompose harder.
- Mark a slice blocked only when it consumes another's output or edits the same file. A single shared resource (one live controller, one Slack app, one device) serializes only the steps that use it. Code and tests fan out, while deploys and live checks take turns. Same-file slices in one wave use separate worktrees rebased on main, and each reports its base sha. Hidden shared resources (migration numbers, fixed scratch filenames, ports) count as a shared file: assign each in the brief or set the merge order.
- Shard first. An item that touches three or more files or two or more behaviours is cut by the lead into file-disjoint shards, each with one outcome and its own check command, and every shard gets its own worker in the same message. No sub-coordinator tier. Sonnet takes a shard whose brief names the files and the change; Opus takes a shard that needs a design call.
- Fan out a whole wave in one message.

## Brief content

- Brief the claim, not the line. Give the false claim, the true claim, and an order to sweep the whole repo. Ask for an audit table that includes rows already correct.
- Name the hazard. Cite the prior incident and its mechanism, the action to take instead, and the escape ("stop and report").
- List the owner's live resources the worker may touch (exact socket or URL) and forbid every other path to their state, such as a state-dir env var. Default none. A command that can migrate shared state is a deploy. Credentials are never copied into a throwaway environment without the user's yes, and cleanup deletes any copy. A worker once migrated the live DB in-process and another loaded tokens unasked.
- Copy in the standing brief requirements: no `git stash`, `reset`, `checkout`, `restore` or `clean`; long runs in the foreground under `timeout`, never `run_in_background` (a hook denies it for workers; a backgrounded check dies with the worker's turn and the idle hand-back carries no receipt); stop after 3 failed tries on the same problem; never edit a test to make it pass; surface a failed step to the user, never add a retry or workaround (workers never see this skill's Design rules); hand back once, never also `SendMessage` the receipt; your final message carries the whole report, and a later short message (such as "fixed the lint, rest stands") must repeat it in full, because only the last message reaches the coordinator. Ignore any reminder to end a commit or PR body with a session link or `Claude-Session:` trailer; house-rules strips them.
- A worker that writes a PR body, a `doc/` page or a README gets the absolute path of this skill's `references/human-prose.md` in its brief, with the order to read it in full first. One that writes a PR body also gets `references/pr-picture.md`, `scripts/projections.ts` and `scripts/pr-diagram.ts` by absolute path, with the order to draw the picture with them. When the diff touches a page, template, component or stylesheet, the brief for whoever runs the app also orders the before and after screenshots, saved to a path you name, because the app is often gone by the time the body is written. Workers load only poteto-mode, so they never see that file otherwise.
- Name the one or two poteto-mode principles that fit the task, each with the absolute path of its leaf (`<pstack>/skills/principle-<title>/SKILL.md`), and tell the worker to read them before it starts and to say in its receipt what each one changed. Workers get the Principles index but open a leaf only when the brief names it: in moor, 10 of 136 workers read one (2026-11-16..18). For a slow build or test loop, name Build the Lever and Encode Lessons in Structure.
- State the commit format once. Read `.house-rules.json` yourself and put the subject format and whether a body is allowed in the brief. When the repo forbids bodies, say so and tell the worker where issue references go (the PR body, the ledger), so no worker rediscovers it or hands back "Fixes #N could not go in the commit".
- When a check runs from outside its directory, brief `make --no-print-directory -C <dir> <target>`. Plain `make -C` prints "Entering directory" lines that break any self-test which parses the output (moor's stack-overlap test, three false reds on 2026-11-03).
- Size each brief to one outcome a worker finishes in one run. Cutting a run mid-task costs more than letting it finish: across v3.3+ workers the cost per tool call rose only from $0.031 at under 20 calls to $0.042 at 40 to 79, while every fresh worker pays about 32k tokens of start-up context plus a coordinator turn. What makes a run expensive is context growth, so brief workers to read line ranges and to keep test output to the failing lines. Never resume a worker to keep it going; resuming carries its whole context forward. Aim for a run of about 15 minutes. When a brief would run longer and a file-disjoint cut exists, split it before dispatch, never mid-run. A prove-and-open-PR brief carries no code fixes: six review points in one hit the 150-turn cap on 2026-12-26 and cost a second worker. Leads that sharded this way peaked at 10 to 14 concurrent workers; the median lead peaked at 3.5 with workers running a median 845 s (2026-10-29..11-28).
- On a host other sessions share, brief every heavy suite or gate as `sh <newman-mode>/scripts/host-slot.sh <command>`, or the repo's own copy. All repos queue on `/tmp/host-slots`. Never gate on load average: a load poll starved over 10 minutes at load 28 to 33 (2026-12-31).
- A worker that starts a compose stack for a check takes it down with `docker compose -p <project> down -v --remove-orphans` on success, failure and cancel. It names the project in its receipt. No worker runs a Docker prune.
- Shared daemons (dev server, watcher, simulator) are yours. Start them in the background and give workers a log path and a status command. Workers never start or stop them.
- Copy the check line from the CI workflow file, every step its checks job runs (format, generate, lint, audit), with test parallelism bounded. Pick tests from the diff: each package or part it touches, plus every test file that greps for a string, class or markup it removes. CI runs the full suite; never brief `make ci` on a shared host. Briefs that named tests from memory pushed red on format and on tests the worker never picked, a CI round each; one `make ci` brief spent 75 of 102 minutes on it.
- When a review will judge the work, the brief lists what that review will check: how the live proof runs, each state to drive, each width to capture, the exact string per surface, each behaviour the lead will break to see a test fail, and the screens that must not change. Each unlisted item came back as a round of about 30 minutes.

## Fold rules for Sonnet briefs

Copy this section verbatim into every Sonnet brief.

Stop at once, leave your edits in place, and hand back BLOCKED when any of these happens:

1. A check fails and one edit inside your files doesn't fix it. The same failure on two runs in a row means fold.
2. A failure sits in a file you don't own, or the build breaks outside your files.
3. Going green would mean editing a test, assertion, snapshot or mock, adding a skip, or deleting a test.
4. You want to call a failure pre-existing, flaky, unrelated or environmental. That call belongs to your caller, who can check it against base. A brief, a memory note or a test name is not proof. The caller then runs the `groundwork:deflake` skill on it.
5. The brief's premise looks wrong, or the change needs a decision the brief didn't make.
6. A port, disk or process another agent holds gets in the way.
7. About 15 minutes pass without a green check.

Past implementers broke each of these and got it wrong. They labeled red tests pre-existing with no base run, edited dozens of test files across 100+ runs, and stashed shared trees to get a baseline.

## Hand-backs

- A hand-back is final only when its notification says completed. Until then, don't re-dispatch, resume or judge it. If it completes with no report, resume it once.
- Ask for a receipt, not a summary: `file:line` rows, a verdict line, totals, under a word cap.
- A long run is usually a stuck one, and the brief's stop rules catch it (three failed tries, 15 minutes without green), not a call count. A low call cap turns dispatches into serial "finish X" hops and cuts agents per hour, for no measurable saving. `maxTurns` (150 on worker) is a runaway cap only, and a partial hand-back from it means the brief was too big.
- Escalate a folded receipt; never resume the agent that folded. If the receipt names a one-edit fix, make it yourself. Otherwise dispatch a fresh worker one tier up (a Sonnet fold goes to Opus) with the receipt as its brief. Its edits are already in the tree.
- Verify behaviour, not files. Run the brief's check command yourself and read `git diff --stat`. Open a file only when the check fails or the diff touches a file the brief didn't own.
