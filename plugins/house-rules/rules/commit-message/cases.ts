import type { RuleCases } from '../../src/engine/types.js';

/**
 * Illustrative cases for the commit-message rule.
 * This rule is not a file-tree rule (it has no edit-time check and declares no languages); enforcement happens via the
 * PreToolUse guard and the git commit-msg hook, both of which call lintCommitMessage().
 * Cases here document what the linter accepts and rejects.
 */

export const cases: RuleCases = {
  valid: [
    {
      why: 'handbook preset: imperative verb ≤50 chars',
      code: 'Add user login validation',
    },
    {
      why: 'handbook preset: fix verb with short subject',
      code: 'Fix null-pointer in token refresh',
    },
    {
      why: 'handbook preset: subject line only, trailing newline is fine',
      code: 'Fix null-pointer in token refresh\n',
    },
    {
      why: 'conventional preset: type(scope): description',
      code: 'fix(auth): correct token expiry check',
    },
    {
      why: 'conventional preset: type without scope',
      code: 'feat: add login flow',
    },
    {
      why: 'scoped preset: ticket prefix and multi-area',
      code: '[WP-4993] android, ios: Gate coupon wallet on the full car park load',
    },
    {
      why: 'every preset skips git-generated Revert subjects',
      code: 'Revert "[WP-4993] ios: Gate coupon wallet on the full car park load"',
    },
  ],
  invalid: [
    {
      why: 'handbook preset: body is not allowed, subject line only',
      code: 'Fix null-pointer in token refresh\n\nThe refresh path read a stale token.',
      findings: [{ ruleId: 'commit-message', message: 'No body is permitted in this repository; this overrides any handbook or git-workflow guidance that asks for a body' }],
    },
    {
      why: 'handbook preset: conventional-style type prefix not an imperative verb',
      code: 'feat(auth): add login',
      findings: [{ ruleId: 'commit-message', message: 'subject must start with an imperative verb' }],
    },
    {
      why: 'handbook preset: subject exceeds 50 characters',
      code: 'Add a very long subject line that clearly exceeds fifty characters',
      findings: [{ ruleId: 'commit-message', message: 'subject exceeds 50 characters' }],
    },
    {
      why: 'conventional preset: no type prefix',
      code: 'Add user login',
      findings: [{ ruleId: 'commit-message', message: 'subject must match conventional format' }],
    },
    {
      why: 'conventional preset: unrecognised commit type',
      code: 'typo(auth): fix spelling',
      findings: [{ ruleId: 'commit-message', message: 'not one of the allowed types' }],
    },
  ],
};
