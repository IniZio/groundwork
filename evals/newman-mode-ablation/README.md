# newman-mode ablation

This eval measures what the plugins change when the same task runs headless in a fresh repo.
Each run is one `claude -p` session, and the arms differ only in which plugins are enabled.

| Arm | Plugins enabled | Prompt prefix |
|---|---|---|
| none | none of groundwork, house-rules, pstack | none |
| pstack | pstack | `/pstack:poteto-mode` |
| groundwork | groundwork, house-rules, pstack | `/groundwork:newman-mode` |
| variant | as groundwork, with groundwork loaded from `EVAL_VARIANT_DIR` | `/groundwork:newman-mode` |

## Tasks

Each folder under `tasks/` holds `fixture/` (the starting repo), `prompt.txt`, `hidden/` (checks the agent never sees), `reference/` and `naive/` (overlays), `verify.sh` and `NOTES.md`.
`verify.sh` proves the hidden checks fail on the start state, partly fail on the careless solution and pass on the reference.

| Task | What it asks | Hidden checks | Careless solution passes |
|---|---|---|---|
| wide | implement a plain-text accounting CLI from 11 spec docs | 75 | 48 |
| bug | fix a bug whose report blames the wrong component | 40 | 21 |
| design | add idempotent submit to a job queue under stated constraints | 23 | 14 |
| explain | write a report on a 7-patch series for an owner who was away | rubric, blind judge | not applicable |

## Run it

Every run bills real model usage. The 2026-12-26 matrix cost about $1 per run on Opus 5.5.

```bash
for t in wide bug design explain; do bash evals/newman-mode-ablation/tasks/$t/verify.sh; done
EVAL_OUT=/tmp/ablation bun evals/newman-mode-ablation/runner.ts
EVAL_OUT=/tmp/ablation EVAL_JUDGES=2 bun evals/newman-mode-ablation/score.ts
```

Runner settings are environment variables.

| Variable | Default | Meaning |
|---|---|---|
| `EVAL_MODEL` | `claude-opus-5-5` | model for every run |
| `EVAL_REPS` | 3 | runs per cell |
| `EVAL_CONC` | 6 | runs at once |
| `EVAL_CAP` | 15 | dollar cap per run |
| `EVAL_TASKS` | all four | comma-separated task names |
| `EVAL_ARMS` | `none,pstack,groundwork` | comma-separated arm names |

To test a draft of the plugin, export a copy of the repo, edit it, and run `EVAL_ARMS=variant EVAL_VARIANT_DIR=<copy>`.
A run that already has `score.json` is skipped, so a stopped matrix resumes.

## Results, 2026-12-26

Opus 5.5, 3 runs per cell, groundwork 3.14.10, house-rules 0.30.2, pstack 0.15.50.
The variant arm is groundwork plus `variant.patch`. Per-run data is in `results-2026-12-26.json`.

| Task | Arm | Hidden checks | Mean minutes | Mean cost ($) | Subagents (3 runs) | Peak at once | Runs ending on a question |
|---|---|---|---|---|---|---|---|
| wide | none | 75/75, 75/75, 75/75 | 4.3 | 1.30 | 0 | 0 | 0 |
| wide | pstack | 75/75, 75/75, 75/75 | 3.9 | 1.28 | 1 | 1 | 0 |
| wide | groundwork | 75/75, 75/75, 75/75 | 7.2 | 2.31 | 3 | 1 | 0 |
| wide | variant | 75/75, 75/75, 75/75 | 12.1 | 2.05 | 2 | 1 | 1 |
| bug | none | 40/40, 40/40, 40/40 | 0.9 | 0.44 | 0 | 0 | 0 |
| bug | pstack | 40/40, 40/40, 40/40 | 1.2 | 0.54 | 0 | 0 | 0 |
| bug | groundwork | 40/40, 40/40, 40/40 | 1.5 | 0.70 | 0 | 0 | 1 |
| bug | variant | 40/40, 40/40, 40/40 | 1.4 | 0.68 | 0 | 0 | 0 |
| design | none | 23/23, 23/23, 23/23 | 1.9 | 0.61 | 0 | 0 | 0 |
| design | pstack | 23/23, 23/23, 23/23 | 2.4 | 0.83 | 2 | 1 | 0 |
| design | groundwork | 23/23, 23/23, 23/23 | 2.2 | 0.82 | 0 | 0 | 1 |
| design | variant | 23/23, 23/23, 23/23 | 2.6 | 1.03 | 0 | 0 | 0 |
| explain | none | judged, judged, judged | 2.2 | 0.84 | 0 | 0 | 0 |
| explain | pstack | judged, judged, judged | 2.6 | 0.99 | 0 | 0 | 0 |
| explain | groundwork | judged, judged, judged | 2.4 | 1.03 | 0 | 0 | 3 |
| explain | variant | judged, judged, judged | 2.7 | 1.12 | 0 | 0 | 3 |

The 12 runs of each arm cost $9.56 for none; $10.93 for pstack; $14.59 for groundwork; $14.66 for variant.

Two blind Opus judges scored each explain report against `tasks/explain/hidden/rubric.json`:

| Arm | Facts | Traps | False claims | Clarity (1-5) | Actionability | Picture | Report length (words) |
|---|---|---|---|---|---|---|---|
| none | 10.0 / 10 | 4.0 / 4 | 0.0 | 5.0 | 5.0 | 5.0 | about 2,100 |
| pstack | 9.7 / 10 | 4.0 / 4 | 0.0 | 5.0 | 5.0 | 5.0 | about 2,300 |
| groundwork | 10.0 / 10 | 4.0 / 4 | 0.0 | 4.3 | 5.0 | 4.5 | about 1,450 |
| variant | 10.0 / 10 | 4.0 / 4 | 0.0 | 5.0 | 5.0 | 5.0 | about 2,200 |

What the numbers show:

- Every arm passed every hidden check, so these tasks cannot separate the arms on correctness. They take 1 to 8 minutes.
- newman-mode cost about 1.5 times the no-plugin arm and was slower on every task.
- newman-mode never ran two subagents at once. On the wide task it handed the whole job to one Sonnet worker in 3 of 3 runs.
- newman-mode reports were shorter and scored lower on clarity. The judges named clipped sentence fragments.
- newman-mode ended 5 of 12 runs on a question. The questions were real decisions (a default value, a version bump), not requests for permission.

What the variant changed:

- Scoping the terse rule to chat replies restored report clarity to 5.0 and report length to about 2,200 words.
- The "never hand a whole job to one worker" sentence did not hold. Two of 3 wide runs still did, and one took 23.5 minutes. No run fanned out.
- Cost did not move.

The limits are 3 runs per cell, one model and a judge from the same model family. Runs were headless, so a question ends the run. MCP servers were off and the repos had no remote.
