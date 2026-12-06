import type { RuleCases } from '../../src/engine/types.js';

/**
 * Illustrative cases for the pr-body rule.
 * This rule is not a file-tree rule; enforcement happens in the PreToolUse guard and the doc advisory, both of which call checkProse().
 * Cases here document what the checker accepts and rejects.
 */

const BLOB = 'https://github.com/o/r/blob/6406f6368908bd787d57cfaeaf95635c97149ae0';
const CHANGED = `## What changed\n\n- Edits [\`a.ts\`](${BLOB}/a.ts#L1).`;

export const cases: RuleCases = {
  valid: [
    {
      why: 'short sentences with one fact each',
      code: '## Why\n\nThe client printed no output. Users saw only progress lines.\n\n' + CHANGED,
    },
    {
      why: 'a colon that ends a line before a list',
      code: '## Why\n\nTwo things changed:\n\n- The log is followed.\n- The frame is new.\n\n' + CHANGED,
    },
    {
      why: 'a path inside a link label that points at a commit sha',
      code: '## Why\n\nSee [`client.rs`](https://github.com/o/r/blob/6406f6368908bd787d57cfaeaf95635c97149ae0/client.rs#L1) for the loop.\n\n' + CHANGED,
    },
    {
      why: 'a What changed bullet with a blob link, a diff link and fenced pseudo-code',
      code: '## Why\n\nOne fact.\n\n## What changed\n\n- Adds [`a.ts`](' + BLOB + '/a.ts#L1) ([diff](https://github.com/o/r/pull/1/files#diff-abc)).\n\n  ```ts\n  retry(call: Call, max: number): Result  // was: retry(call: Call)\n  ```\n  - Nested note with no link.',
    },
  ],
  invalid: [
    {
      why: 'a Scope heading',
      code: '## Why\n\nOne fact.\n\n' + CHANGED + '\n\n## Scope\n\nOne file.',
      findings: [{ ruleId: 'pr-body', message: 'heading is not allowed; use one of Why, What changed, Tradeoffs, Blast Radius, Review tier' }],
    },
    {
      why: 'a Verification heading',
      code: '## Why\n\nOne fact.\n\n' + CHANGED + '\n\n## Verification\n\nRan once.',
      findings: [{ ruleId: 'pr-body', message: 'heading is not allowed; use one of Why, What changed, Tradeoffs, Blast Radius, Review tier' }],
    },
    {
      why: 'a What changed bullet without a commit-pinned file link',
      code: '## Why\n\nOne fact.\n\n## What changed\n\n- Edits the client.',
      findings: [{ ruleId: 'pr-body', message: 'What changed bullet has no commit-pinned file link; add [`file`](https://github.com/<owner>/<repo>/blob/<sha>/<file>)' }],
    },
    {
      why: 'a semicolon joins two clauses',
      code: '## Why\n\nThe log is followed; the frame is new.\n\n' + CHANGED,
      findings: [{ ruleId: 'pr-body', message: 'a semicolon joins clauses; split it into two sentences' }],
    },
    {
      why: 'a colon joins clauses mid-sentence',
      code: '## Why\n\nOne test changed: the registry counts 26 kinds.\n\n' + CHANGED,
      findings: [{ ruleId: 'pr-body', message: 'a colon joins clauses mid-sentence; split it into two sentences' }],
    },
    {
      why: 'a blob link pinned to a branch name',
      code: '## Why\n\nSee [the loop](https://github.com/o/r/blob/main/client.rs).\n\n' + CHANGED,
      findings: [{ ruleId: 'pr-body', message: 'blob link ref "main" is not a commit sha (7-40 hex digits)' }],
    },
    {
      why: 'a PR body without the required What changed heading',
      code: '## Why\n\nThe client printed no output.',
      findings: [{ ruleId: 'pr-body', message: 'PR body has no "## What changed" heading' }],
    },
    {
      why: 'a Why section over 3 sentences',
      code: '## Why\n\nOne fact. Two facts. Three facts. Four facts.\n\n' + CHANGED,
      findings: [{ ruleId: 'pr-body', message: 'section has 4 sentences; the limit is 1-3' }],
    },
    {
      why: 'a What changed section over 3 bullets',
      code: '## Why\n\nOne fact.\n\n## What changed\n\n- One [a](' + BLOB + '/a.ts).\n- Two [a](' + BLOB + '/a.ts).\n- Three [a](' + BLOB + '/a.ts).\n- Four [a](' + BLOB + '/a.ts).',
      findings: [{ ruleId: 'pr-body', message: 'section has 4 bullets; the limit is 1-3' }],
    },
    {
      why: 'a PR body over 200 words',
      code: `## Why\n\nOne fact.\n\n## What changed\n\n- Edits [\`a.ts\`](${BLOB}/a.ts#L1).\n\n## Tradeoffs\n\n${'Twenty words sit in this one sentence so the body grows past the limit without breaking the sentence limit at all. '.repeat(10).trim()}`,
      findings: [{ ruleId: 'pr-body', message: 'body has 218 words; the limit is 200' }],
    },
  ],
};
