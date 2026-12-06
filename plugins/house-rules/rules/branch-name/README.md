<!-- This file is generated. Do not edit manually. -->

# branch-name

Keeps branch names to dashes only, as the Oursky handbook says. On by default; opt out with {"rules":{"branch-name":"off"}} in .house-rules.json. This rule has no options. A Bash command is denied when the new branch name has a "/" and does not start with hotfix/. The commands are git checkout -b or -B, git switch -c or -C, git branch <name>, git branch -m or -M, git worktree add -b or -B, and gh pr create --head or -H (an owner: prefix is dropped first). A gh pr create without --head is checked against the current branch of the command directory. Deleting or listing branches and a start point such as origin/main are allowed. Each is seen through a wrapper such as timeout, xargs or bash -c. A command that cannot be parsed is allowed. The reason names the branch and the dash-only name to use, and says not to reuse the branch name Linear suggests.

> Not in policy.

**Edit-time check**: no | **Languages**: none

## Allowed

### a dash-only branch

```
git checkout -b wp-4979-reserve-by-account
```

### the hotfix/<issue> exception

```
git switch -c hotfix/wp-4979
```

### a slash in the start point, not the new branch

```
git checkout -b wp-4979-fix oursky/main
```

### deleting a branch that has a slash

```
git branch -d newman/old-work
```

### a PR from a dash-only head with an owner prefix

```
gh pr create --head fork:wp-4979-fix --fill
```

## Flagged

### git checkout -b with a name copied from Linear

```
git checkout -b newman/wp-4979-reserve-by-account
```

**Expected findings:**
- house-rules branch-name: branch "newman/wp-4979-reserve-by-account" has a "/" in it, but Oursky branch names use dashes only (hotfix/<issue> is the one exception). Use "wp-4979-reserve-by-account" instead (for an existing branch: git branch -m wp-4979-reserve-by-account), and do not reuse Linear's suggested branch name.

### git switch -c with a slash

```
git switch -c feature/login
```

**Expected findings:**
- house-rules branch-name: branch "feature/login" has a "/" in it, but Oursky branch names use dashes only (hotfix/<issue> is the one exception). Use "login" instead (for an existing branch: git branch -m login), and do not reuse Linear's suggested branch name.

### git branch -m renaming to a slash name

```
git branch -m newman/wp-1-x
```

**Expected findings:**
- house-rules branch-name: branch "newman/wp-1-x" has a "/" in it, but Oursky branch names use dashes only (hotfix/<issue> is the one exception). Use "wp-1-x" instead (for an existing branch: git branch -m wp-1-x), and do not reuse Linear's suggested branch name.

### gh pr create --head with an owner prefix

```
gh pr create --head fork:newman/wp-4979-x --fill
```

**Expected findings:**
- house-rules branch-name: branch "newman/wp-4979-x" has a "/" in it, but Oursky branch names use dashes only (hotfix/<issue> is the one exception). Use "wp-4979-x" instead (for an existing branch: git branch -m wp-4979-x), and do not reuse Linear's suggested branch name.
