# groundwork

groundwork is a Claude Code plugin that makes an agent work the way Newman works. It ships `/groundwork:newman-mode`, `/groundwork:reflect-newman-mode`, `/groundwork:reflect-project`, `/groundwork:watch-sessions`, `/groundwork:prewalk` and `/groundwork:deflake`, and installs [pstack](https://github.com/cursor/plugins/tree/main/pstack) and house-rules beside it.

```mermaid
flowchart LR
  G[groundwork] -->|depends on| P[pstack]
  G -->|depends on| H[house-rules]
  G --> S["/groundwork:newman-mode"]
  G --> B[Bash guards]
  S -->|layers on| PM["/pstack:poteto-mode"]
```

- **newman-mode** covers how to ask questions, when to act without asking, design defaults, verification, briefing subagents and the stacked-PR process. It overrides poteto-mode where they conflict.
- **reflect-newman-mode** turns approved learnings from a session into edits to the skills in the groundwork checkout. Each addition names the text it replaces. Its prune pass cuts rules that a hook enforces, that repeat, or whose reason no longer holds. A test caps the size of each skill file.
- **reflect-project** ranks a project's shell commands by the agent time they cost. It reads merged PRs for slow or flaky CI and waits on a person. It then fixes the worst of it in the project's own files. A working habit goes to reflect-newman-mode as one proposed edit. It keeps no log. The agent may start it on its own.
- **watch-sessions** shows what every live Claude Code session on the host waits on. It flags a lead that works alone over 10 minutes and a subagent that runs long or goes silent. It also flags a question waiting on the user, a saturated host and a full disk. The watching session messages the owner with the evidence and never touches what another session owns.
- **prewalk** is opt-in, one task at a time. The lead walks the task before anyone edits and writes each step with its check. It tries each kind of blocker once, which means access, resources, overlap and decisions. Workers then get a plan to execute, and the same work can be compared with and without it. In newman-mode, start the arguments with `prewalk` to turn it on for that task.
- **deflake** treats a flaky or slow test as a defect to fix the hour it shows, not a run to repeat. It reproduces the failure on the base commit with a repeat-run script, unloaded and under CPU load. It names the cause class and proves the fix with a failure-rate bound. The agent may start it on its own.
- **pstack** provides the playbooks: poteto-mode, swarm, pause, orchestrate and the principle skills.
- **house-rules** blocks commits that break the commit-message preset and edits that add more than 5 comment lines per 100 new lines.
- **Agents** put cheaper models on cheaper work. `worker` is a copy of pstack's poteto-agent with a 150-turn runaway cap. It stops at the brief's stop rules (three failed tries, 15 minutes without a green check). The caller escalates the receipt to a fresh, stronger agent. The lead cuts work into file-disjoint shards and dispatches one `worker` per shard in one message. `git` and `tracker` (Haiku) run git and issue-tracker operations whose inputs are already decided.
- **Agent guard** runs `Explore` on Sonnet and reroutes every `pstack:poteto-agent` spawn to `groundwork:worker`. A `pstack:poteto-agent` or `worker` spawn without an explicit model is denied.
- **Bash guards** deny a piped command whose exit code would be hidden, a slow or remote command (docker build, ssh, long runs) with no `timeout`, and a `run_in_background` call from `worker` (the process dies with the agent's turn and the hand-back carries no receipt). An agent-teams teammate reports its name as `agent_type`, so this guard maps the name through the team config to the real type.

## Install

```
claude plugin marketplace add IniZio/groundwork
claude plugin install groundwork@groundwork
```

The groundwork marketplace lists pstack straight from `cursor/plugins` main, so the install pulls it in. If you already have `pstack@cursor-plugins`, uninstall it so the `/pstack:` skills load once.

house-rules needs Claude Code v2.1.193 or later.

## Development

```
bun install
bun test
```

The `groundwork` marketplace can be a `directory` source pointing at a checkout, so every session runs the working tree. Skills and hooks reload with the reload-plugins command.
