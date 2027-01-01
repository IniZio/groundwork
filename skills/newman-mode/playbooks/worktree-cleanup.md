### Worktree cleanup

**Keep disk bounded without asking.** This layers on pstack poteto-mode's `playbooks/worktree-cleanup.md` and reuses its `scripts/worktree-audit.sh`. Where they differ, this page wins: a worktree that passes every gate below is pruned with no confirmation. Run it after every merge wave and whenever `df -h /` shows more than 80% used.

1. Record `df -h /`. Run `timeout 600 <poteto-mode dir>/scripts/worktree-audit.sh -b <upstream remote>/<default branch> <repo>`. It reads paths from `git worktree list`, so worktrees outside `.worktrees/` show up too.
2. A worktree is prunable only when all of these hold:
   - Its PR is `MERGED` or `CLOSED`: `gh pr list --head <branch> --state all --json state`. Never decide from `git merge-base`, because a squash merge reads as not merged.
   - `git -C <path> status --porcelain --untracked-files=no` is empty.
   - Untracked files that are not ignored are absent, or are sandbox state you can name (logs, scratch output). List them in the reply.
   - No process runs inside it: `pgrep -f "<path>/"` prints nothing.
   - The audit bucket is not `hold-wip`, `hold-open-pr` or `verify-recent-chat`.
3. For each prunable worktree, delete its build output first (`target/`, `node_modules/`, `dist/`), then `git worktree remove --force <path>`. After the loop, run `git worktree prune`. Keep the branches, since they hold the commits.
4. `git worktree remove --force` may raise a permission prompt. Wait for the answer. Never route around a denial with `rm -rf` on the worktree or a different command.
5. Run every loop under `timeout`.

### Docker leftovers

A removed worktree leaves its compose volumes and containers behind unless you take the stack down first. Named volumes hold most of that space, so `docker volume prune` frees little.

1. Before `git worktree remove`, take down what the worktree started. Use the repo's own remove target when it has one (for example `make worktree-remove`). Otherwise run `docker compose -p <project> down -v --remove-orphans`. The project is the worktree's directory name unless `COMPOSE_PROJECT_NAME` or `-p` set another.
2. After the wave, list leftovers by owner and do not prune. The first command lists compose projects that run or hold containers, with a config file that no longer exists. The second lists projects that hold only volumes and match no worktree name.
   ```
   docker compose ls -a --format json | jq -r '.[] | [.Name,.Status,.ConfigFiles] | @tsv' | while IFS=$'\t' read -r n s c; do [ -e "${c%%,*}" ] || echo "$n $s $c"; done
   comm -23 <(docker volume ls --filter label=com.docker.compose.project --format '{{.Label "com.docker.compose.project"}}' | sort -u) <(git worktree list --porcelain | sed -n 's/^worktree //p' | xargs -n1 basename | tr A-Z a-z | sort -u)
   ```
3. Remove only projects this session created, with the `down -v` command from step 1. Report every other project to the user with its size from `timeout 900 docker system df -v`, which is slow on a busy host.
4. Never run `docker system prune`, `docker image prune -a` or an unscoped `docker volume prune` or `docker volume rm` on a shared host. Never touch the volumes or containers of a live service or another session. A named volume that a running service created belongs to that service.
5. A worker that starts a stack for a check runs `down -v` on success, failure and cancel before it hands back.

**Reply:** `df -h /` before and after with the space freed, the worktrees pruned, and each one held back with the gate it failed. Add the Docker projects you removed and those you left for the user.
