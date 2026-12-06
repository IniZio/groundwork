import type { RuleCases } from '../../src/engine/types.js';
import { denyReason } from './branch.js';

/**
 * Illustrative cases for the branch-name rule, each one a Bash command.
 * This rule is not a file-tree rule; enforcement happens in the PreToolUse guard branch-guard.ts, and its test replays these cases through the real hook.
 */

export const cases: RuleCases = {
  valid: [
    { why: 'a dash-only branch', code: 'git checkout -b wp-4979-reserve-by-account' },
    { why: 'the hotfix/<issue> exception', code: 'git switch -c hotfix/wp-4979' },
    { why: 'a slash in the start point, not the new branch', code: 'git checkout -b wp-4979-fix oursky/main' },
    { why: 'deleting a branch that has a slash', code: 'git branch -d newman/old-work' },
    { why: 'a PR from a dash-only head with an owner prefix', code: 'gh pr create --head fork:wp-4979-fix --fill' },
  ],
  invalid: [
    {
      why: 'git checkout -b with a name copied from Linear',
      code: 'git checkout -b newman/wp-4979-reserve-by-account',
      findings: [{ ruleId: 'branch-name', message: denyReason('newman/wp-4979-reserve-by-account') }],
    },
    {
      why: 'git switch -c with a slash',
      code: 'git switch -c feature/login',
      findings: [{ ruleId: 'branch-name', message: denyReason('feature/login') }],
    },
    {
      why: 'git branch -m renaming to a slash name',
      code: 'git branch -m newman/wp-1-x',
      findings: [{ ruleId: 'branch-name', message: denyReason('newman/wp-1-x') }],
    },
    {
      why: 'gh pr create --head with an owner prefix',
      code: 'gh pr create --head fork:newman/wp-4979-x --fill',
      findings: [{ ruleId: 'branch-name', message: denyReason('newman/wp-4979-x') }],
    },
  ],
};
