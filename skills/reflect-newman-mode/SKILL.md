---
name: reflect-newman-mode
description: Turn learnings from a session into edits of the groundwork skills, and prune those skills so they do not grow. Use for /reflect-newman-mode, "reflect into newman-mode", "update newman-mode from this session" or "prune newman-mode".
disable-model-invocation: true
---

# Reflect into newman-mode

This is `/pstack:reflect` with one target, the skills in the groundwork source checkout. It never edits the plugin cache. Every edit pays for its bytes: text that goes in names the text that comes out.

Three ways in:

| Asked for | Steps |
| --- | --- |
| A reflect over this session | 1, 2, 3, 4, 5, 6 |
| One learning, handed over by `reflect-project` | 1, "One learning", 4 |
| "prune", or the budget test is red | 1, "Prune", 4 |

## 1. Find both trees

- pstack: the highest version in `~/.claude/plugins/cache/groundwork/pstack/` (`ls -v | tail -1`). Older copies under other marketplaces are stale. Read its `docs/harness/claude-code.md` and `skills/reflect/SKILL.md`.
- groundwork source: `jq -r '.groundwork.source.path // .groundwork.installLocation' ~/.claude/plugins/known_marketplaces.json`. The target is `<groundwork>/skills/`, and `newman-mode/` (`SKILL.md` and `references/*.md`) unless the learning is about another skill there. Stop and ask for the path if that folder is missing or under `plugins/cache/`.
- `command git -C <groundwork> status --porcelain -- skills`. If it is dirty, stop and ask: the edits would mix with someone else's.

## 2. Review and synthesize

Follow reflect's steps 1 to 4 as written (transcript, three reviewers, synthesizer, structural check), with the adapter mapping. Pass each reviewer template verbatim and append this block to every reviewer and the synthesizer prompt:

> Routing override: the only valid routing is a section of a file under `<groundwork>/skills/`. Read `newman-mode/SKILL.md` and its `references/*.md` first. A learning that is about a convention for how Newman wants agents to work (asking, autonomy, design, code, verification, incidents, subagents, process, prose, proof, briefs) routes there even if the session never opened newman-mode. Route a learning that belongs to another skill or tool as `out of scope: <skill path>`. Route a learning that a hook, lint or script in groundwork or house-rules could enforce as Backlog. Every Accepted row names the existing text it replaces or tightens, or says `none`.

## One learning

The caller brings one rule and the minutes it cost. Read the target file. If it already says the rule, the rule was not followed: tighten that bullet or move it up, and add nothing. Otherwise find the bullet the rule replaces. Ask one line and keep working:

`Add to <file>#<section>: "<rule>", replacing "<bullet, or none>"? Recommend: y`

## Prune

Read every file under `<groundwork>/skills/`. Propose a cut for a bullet or paragraph only when one of these holds, and check it at the source first.

| Test | Cut |
| --- | --- |
| A hook, lint or script enforces it | Delete it, or keep one clause that names the enforcer |
| The poteto-mode base or another groundwork file says the same | Delete the copy |
| Its reason names a defect, version or number that is no longer true | Delete it, or re-justify it with today's evidence |
| Two bullets that one sentence can carry | Merge them |

Never cut a rule because it is old, and never cut not, never, no or only. Show each cut as a row with the bytes it saves.

## 3. Present

Show the synthesizer's Accepted / Rejected / Backlog output, then the out-of-scope rows as a separate list. For each Accepted row, show the exact text you would add, the text it removes, and its file and section. Ask the user to approve by row number. Do not edit before approval.

## 4. Apply

Edit only approved rows, in `<groundwork>/skills/`. Match the skill's voice:

- One bullet per rule, in the section the routing names. Imperative, short sentences, the reason in the same bullet.
- Tighten or replace an existing bullet before adding a new one. A new bullet that restates an old one is a duplicate.
- A rule only one trigger needs goes in the matching `references/` file, not `SKILL.md`. A new reference file also gets a row in the trigger table.
- When a learning disproves an existing bullet's reason, retire or re-justify that bullet in the same edit.
- Keep the description unchanged unless a row says `tune description`.

Then run `bun test test/skills-budget.test.ts` in `<groundwork>`. On red, run Prune and apply its approved cuts until it is green. Never raise a budget without the user's yes. Show `git -C <groundwork> diff -- skills`.

## 5. Hand off

Out-of-scope rows and Backlog are not filed for you. List them and offer to file each with `groundwork:tracker` or send it to the owning session.

Installs keep the cached copy until a release. Offer once, as a question line: `Commit and release groundwork so sessions pick this up? Recommend: y` On yes, commit only `skills` with a subject-only conventional commit (`docs(newman-mode): <what changed>`), then run the release skill from the groundwork checkout. On no, leave the diff uncommitted.

## 6. Summarize

- Edits applied: `<file>#<section>`, with bytes added and removed. One line each.
- Rejected: one line each with the synthesizer's reason.
- Out of scope and Backlog: one line each, with where it should go.
