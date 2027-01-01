---
name: prewalk
description: Walk a task end to end with the strong model before anyone edits - exact steps, the check for each, and every blocker found by trying it - then hand workers a plan to execute instead of a problem to explore. Use for /prewalk, `/groundwork:newman-mode prewalk <task>`, "prewalk this", "plan it before delegating", "find the blockers first", or before a wave when workers have been looping on failed checks, stopping mid-run to ask for access or a decision, or running past 25 minutes. Opt-in per task, so the same work can be compared with and without it.
---

# Prewalk

The idea comes from oh-my-pi's prewalk: the strong model writes the whole plan and its checklist first, and a cheaper model does the edits. Here the lead is the strong model and the workers are the cheaper one.

Why it is worth the minutes: on 2026-12-31, 182 workers in two projects started editing a median 1.5 minutes after they began. In the project where workers then looped on failed checks, the workers with three or more failed results held 90% of all worker time, at a median 22 minutes each against 6. The other common loss was a blocker met mid-run: a network allowlist entry, a missing prepared image, a held slot, a decision only the user could give. A prewalk meets those once, before any worker starts.

Nobody edits during a prewalk. Reading, searching and running checks are the whole of it.

## 1. List the items

One line per item the user asked for, in their words. If two items touch the same file, symbol or live resource, say so now: that pair runs in order and every other item runs at once.

## 2. Walk each item

Walk one or two items yourself. For three or more, send one read-only `Plan` agent per item in one message, on the strong model, each with this section as its brief. A walk returns a plan sheet:

- **Steps**, in the order they will run. Each names its file and symbol, or its exact command. "Update the handler" is not a step. "`server/app/comments.ts`: `adoptDrafts()` takes the thread id from the mark, not the selection" is.
- **Check for each step**: the narrowest command that proves it, and the output that means it passed. Name the one test file, not the suite.
- **Base state**: run the item's check on the untouched base now and record what it prints. It should pass, or fail for exactly the reason the item exists. A base that fails for any other reason is a blocker, because a worker cannot tell its own breakage from what was already broken.
- **Blockers, found by trying**. Do the first real move of each kind once and see whether it works:
  - access: the network host, credential, registry or permission the work needs
  - resources: a slot, port, emulator, prepared image or disk space the check needs
  - overlap: a file or live resource another item, another worker or another session holds
  - decisions: anything only the user can choose, and a taste call that changes what gets built
- **Risks**: the edge cases, and every other call site or copy that must change with this one. Search for them now and list them.

A step you cannot make concrete is itself a finding. Either read more until you can, or mark the item as a spike whose output is the plan.

## 3. Clear the path

- Fix what is cheap to fix yourself: a stale base, a missing install, a stack left up.
- Ask the user every open decision in one reply, each as its own question line with a recommendation. One round of questions before the wave costs less than a worker stopped mid-run for each.
- Hold only the items whose blocker is still open. Start every other item in the same wave.

## 4. Cut for width

A plan that one worker executes top to bottom leaves the rest of the host idle. On 2026-12-31 four sessions averaged 1.2 to 1.7 workers while any ran and never passed 4, on a host that carries 10 to 15. The cause was not load. Each lead held one coarse item and dispatched one worker for it.

Cut every plan sheet into slices before you dispatch:

- A slice is a group of steps whose files no other slice touches. Fence by file, not by acceptance criterion.
- When two slices need the same file, look for the seam: the type, interface, route or fixture they share. Land that as one small slice first, then run the slices that build on it at once.
- Tests, docs, the proof script and the PR body are slices too when their files are their own. They run beside the implementation, not after it.
- A heavy check runs through the host slot, so ten workers can edit at once while their long runs take turns.

Then count. State the width you will dispatch and, for each slice you hold back, the file or resource that holds it. A width of 1 or 2 on a task with more than two files needs that sentence, because "it is one change" is usually an uncut plan.

## 5. Dispatch every slice in one message

Send all unheld slices in the same message, so they start together. Each brief carries its part of the plan sheet, not a description of the problem:

- the steps as a checklist of 5 to 9 items, each with its target and its check
- the base state you recorded, so the worker knows what the first run should print
- a stop rule: when the code disagrees with the plan twice, hand back what differed. The plan was wrong, and a better plan is the lead's job, not a third attempt
- the finish checks, done before the worker claims it is finished:
  - every other call site or copy got the same change
  - the diff does nothing beyond the item
  - the whole test file passes, not only the test that was expected to change

Size the worker to the plan. A plan with every step concrete is routine work for the cheaper model. A plan with an open step goes to the stronger one, or back to step 2.

## 6. Keep the comparison

Note the time the prewalk began and the time of the first dispatch. After the wave, run:

```
python3 -I <reflect-project skill folder>/scripts/worker_shape.py --since <first dispatch time> "<main checkout>"
```

Compare its failed results per worker, minutes per worker and count over 25 minutes with a wave that had no prewalk. Compare the width too: how many workers ran at once. Add the prewalk's own minutes to the wave before you call it faster.

## Reply

- Each item: its steps in one line, its check, and its base state.
- Blockers found: which you cleared, which are question lines below, which hold an item.
- The width dispatched, and what holds each slice that waits.
- After the wave: the comparison from step 6, with the prewalk's own minutes counted.
