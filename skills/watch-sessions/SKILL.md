---
name: watch-sessions
description: Watch every live Claude Code session on this host for what blocks it (a lead that only waits, a subagent that runs long or goes silent, a question waiting on the user, a saturated host or full disk), unblock each by messaging its owning session, and turn a repeated cause into a groundwork or project fix. Use for /watch-sessions, "monitor the sessions", "what is everyone waiting on", "max out throughput", "why is nothing moving", or when the user runs several sessions and asks you to coordinate them.
---

# Watch sessions

One session does this, the one the user asked. It reads other sessions' state, and it changes nothing they own. Their repos, worktrees, containers and processes are theirs: you send evidence, they act.

## 1. Snapshot

```
python3 -I <this skill's folder>/scripts/session_watch.py
```

It reads `~/.claude/sessions/` and the transcripts under `~/.claude/projects/`, and prints one block per live session, then `FLAG <kind> <session> <subject> | <detail>` lines. A session that `ListAgents` shows and the script does not runs on another host or in a sandbox; say so and leave it out.

Read the flags before anything else. No flag: report the blocks in three lines and go to step 4.

## 2. Find the cause before you message anyone

A flag is a symptom. Spend one script on its cause, and quote what you read.

| Flag | Read next | Usual cause |
| --- | --- | --- |
| `host-saturated` (15-minute load over 3.5 per CPU, so a short burst does not flag) | `docker ps --format '{{.ID}} {{.Names}}' > names.txt`, then `python3 -I <this skill's folder>/scripts/host_load.py --container-names names.txt`. It samples runnable threads and names their owner: a container or a session's worktree | One check that sizes itself to every core or builds from an empty cache, several suites at once, or stacks left up after a merge |
| `disk` | `du -sh <repo>/.worktrees`, worktree count, each worktree's PR state | Worktrees and volumes of merged PRs |
| `lead-waiting` (busy over 10 min with no subagent, dispatch or prompt) | The call named in the flag, the lead's last reply, and the PR or run it watches | A CI wait with ready items idle, or a wait on something that will not happen (a load gate on a busy host) |
| `subagent-long`, `subagent-silent` | The subagent's pending tool call and how long it has run | A suite over 10 minutes, a poll loop, a hung command |
| `waiting-user` | The question lines | A merge or a decision only the user can give |

For how a whole project spends its time, run the two scripts in [reflect-project](../reflect-project/SKILL.md) against that project's main checkout. They only read. A PR that waited hours with CI green is a wait on a person, not on a machine.

Name the limit in one sentence, with its number ("12 cores, load 35, workers spent 104 min of 59 h queued on host slots"). A limit you cannot move (CPU count, the user's attention) changes what to do: fewer concurrent suites, or a standing rule from the user, not more workers.

## 3. Act, cheapest first

1. A session can fix it: `SendMessage` its name from `ListAgents`. One message per session per cause. Give the measurement with its time, what it costs that session, and the ask. Ask for a reply only when you need a fact from it. A busy lead re-reads its whole context for every message, so never send a status note, a thank-you or a second copy.
2. Only the user can fix it (a merge, a standing merge rule, a credential, more capacity): ask it as a question line with a recommendation, once, with the minutes it has cost.
3. The same cause shows in two sessions or two snapshots: it is a defect in how sessions are told to work. A cause a hook, script or Makefile target can remove gets that fix, in the project when it is the project's and in groundwork when it is every project's. A cause that is a habit goes through [reflect-newman-mode](../reflect-newman-mode/SKILL.md) from "One learning". Dispatch the fix to a worker the turn you name it.

Never stop, kill or clean up anything another session started, and never answer a question another session asked its user. When a session does not act on a message, tell the user; do not act for it.

## 4. Keep watching

Hold one stream, not a sleep loop:

```
Monitor: python3 -I <this skill's folder>/scripts/session_watch.py --watch 60 --state "${TMPDIR:-/tmp}/session-watch-state.json"
```

Each line is a flag that appeared (`FLAG`) or went away (`CLEAR`). On a `FLAG`, do steps 2 and 3 for it. On a `CLEAR` after your message, note the minutes from message to clear: that is the proof the message worked. Re-arm the Monitor when it expires; the state file stops a restarted watch from repeating flags that are still up. Between events, work on the fixes from step 3.

## Reply

- The limit, in one sentence with its number.
- Each flag: cause, what you sent or asked or dispatched, and whether it cleared.
- Messages sent, by session. Sessions left out and why.
