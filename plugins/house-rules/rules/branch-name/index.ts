/**
 * branch-name rule: Oursky branch names use dashes only.
 *
 * hasSlashViolation() is pure. The PreToolUse hook branch-guard.ts denies a Bash command that creates, renames or opens a PR from a
 * branch whose name has a slash. check() reports nothing because a branch name is not part of the file tree.
 */

import type { Rule, RuleContext, Finding } from '../../src/engine/types.js'
export { dashName, denyReason, hasSlashViolation } from './branch.js'

const rule: Rule = {
  id: 'branch-name',
  meta: {
    description:
      'Keeps branch names to dashes only, as the Oursky handbook says. On by default; opt out with {"rules":{"branch-name":"off"}} in .house-rules.json. This rule has no options. ' +
      'A Bash command is denied when the new branch name has a "/" and does not start with hotfix/. The commands are git checkout -b or -B, git switch -c or -C, git branch <name>, git branch -m or -M, git worktree add -b or -B, and gh pr create --head or -H (an owner: prefix is dropped first). ' +
      'A gh pr create without --head is checked against the current branch of the command directory. Deleting or listing branches and a start point such as origin/main are allowed. ' +
      'Each is seen through a wrapper such as timeout, xargs or bash -c. A command that cannot be parsed is allowed. The reason names the branch and the dash-only name to use, and says not to reuse the branch name Linear suggests.',
  },
  async check(_ctx: RuleContext): Promise<Finding[]> {
    return []
  },
}

export default rule
