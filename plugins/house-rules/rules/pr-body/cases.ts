import type { RuleCases } from '../../src/engine/types.js';
import { PICTURE_MISSING } from './prose.js';

/**
 * Illustrative cases for the pr-body rule.
 * This rule is not a file-tree rule; enforcement happens in the PreToolUse guard and the doc advisory, both of which call checkProse().
 * Cases here document what the checker accepts and rejects.
 */

const BLOB = 'https://github.com/o/r/blob/6406f6368908bd787d57cfaeaf95635c97149ae0';
const CHANGED = `## What changed\n\n![how the parts relate](https://example.com/change.png)\n\n- Edits [\`a.ts\`](${BLOB}/a.ts#L1).`;
const UI_CHANGED = `## What changed\n\n![how the parts relate](https://example.com/change.png)\n\n- Edits [\`page.tsx\`](${BLOB}/web/page.tsx#L1).`;
const TEMPL_CHANGED = `## What changed\n\n![how the parts relate](https://example.com/change.png)\n\n- Edits [\`inbox.templ\`](${BLOB}/internal/web/inbox.templ#L1).`;
const TEMPL_TESTS = '- Ran the handler tests.\n\n  ```\n  ok 12 tests\n  ```';
const NO_VISIBLE = '- No visible change: only the sse-connect stream URL changed, the markup is the same.';
const VERIFIED = '## Verification\n\n- ![the run](https://example.com/run.png)';
const REST = CHANGED + '\n\n' + VERIFIED;

export const cases: RuleCases = {
  valid: [
    {
      why: 'a What changed section that says why it has no picture',
      code: `## Why\n\nOne fact.\n\n## What changed\n\n<!-- no picture: one function changed and its callers stayed the same -->\n\n- Edits [\`a.ts\`](${BLOB}/a.ts#L1).\n\n${VERIFIED}`,
    },
    {
      why: 'a UI file proved with a screenshot',
      code: `## Why\n\nOne fact.\n\n${UI_CHANGED}\n\n${VERIFIED}`,
    },
    {
      why: 'a UI file whose change shows nothing on screen, with a No visible change line under Verification',
      code: `## Why\n\nOne fact.\n\n${TEMPL_CHANGED}\n\n## Verification\n\n${TEMPL_TESTS}\n${NO_VISIBLE}`,
    },
    {
      why: 'short sentences with one fact each',
      code: '## Why\n\nThe client printed no output. Users saw only progress lines.\n\n' + REST,
    },
    {
      why: 'a colon that ends a line before a list',
      code: '## Why\n\nTwo things changed:\n\n- The log is followed.\n- The frame is new.\n\n' + REST,
    },
    {
      why: 'a path inside a link label that points at a commit sha',
      code: '## Why\n\nSee [`client.rs`](https://github.com/o/r/blob/6406f6368908bd787d57cfaeaf95635c97149ae0/client.rs#L1) for the loop.\n\n' + REST,
    },
    {
      why: 'a What changed bullet with a blob link, a diff link and fenced pseudo-code',
      code: '## Why\n\nOne fact.\n\n## What changed\n\n![how the parts relate](https://example.com/change.png)\n\n- Adds [`a.ts`](' + BLOB + '/a.ts#L1) ([diff](https://github.com/o/r/pull/1/files#diff-abc)).\n\n  ```ts\n  retry(call: Call, max: number): Result  // was: retry(call: Call)\n  ```\n  - Nested note with no link.\n\n## Verification\n\n- ![the run](https://example.com/run.png)',
    },
    {
      why: 'a Verification bullet with fenced output',
      code: '## Why\n\nOne fact.\n\n' + CHANGED + '\n\n## Verification\n\n- Output of the run.\n\n  ```\n  ok 3 tests\n  ```',
    },
    {
      why: 'a Verification bullet that links the run',
      code: '## Why\n\nOne fact.\n\n' + CHANGED + '\n\n## Verification\n\n- Ran it in [the job](https://github.com/o/r/actions/runs/123).',
    },
    {
      why: 'a Verification bullet that says why it was not run',
      code: '## Why\n\nOne fact.\n\n' + CHANGED + '\n\n## Verification\n\n- Not run. The staging host is down.',
    },
  ],
  invalid: [
    {
      why: 'a What changed section with fenced code and no picture',
      code: `## Why\n\nOne fact.\n\n## What changed\n\n- Edits [\`a.ts\`](${BLOB}/a.ts#L1).\n\n  \`\`\`mermaid\n  flowchart LR\n  a --> b\n  \`\`\`\n\n${VERIFIED}`,
      findings: [{ ruleId: 'pr-body', message: PICTURE_MISSING }],
    },
    {
      why: 'a no picture comment on two changed files',
      code: `## Why\n\nOne fact.\n\n## What changed\n\n<!-- no picture: no screen changes -->\n\n- Edits [\`a.ts\`](${BLOB}/a.ts#L1) and [\`b.ts\`](${BLOB}/b.ts#L1).\n\n${VERIFIED}`,
      findings: [{ ruleId: 'pr-body', message: 'the no-picture comment covers one changed file, and this section links 2; draw the diagram of how they relate with Projections (groundwork newman-mode, references/pr-picture.md) and put the image above the bullets' }],
    },
    {
      why: 'a UI file proved with text output only',
      code: `## Why\n\nOne fact.\n\n${UI_CHANGED}\n\n## Verification\n\n- Output of the run.\n\n  \`\`\`\n  before 1.23\n  after  1.234\n  \`\`\``,
      findings: [{ ruleId: 'pr-body', message: 'What changed links the UI file web/page.tsx and Verification does not show the screen; attach a before and after screenshot or a video with gh --attach, because text output or a run link is not enough. If nothing on screen changed, add a Verification line "No visible change: <reason>" with a reason of at least 4 words.' }],
    },
    {
      why: 'a No visible change line beside a linked stylesheet',
      code: `## Why\n\nOne fact.\n\n## What changed\n\n![how the parts relate](https://example.com/change.png)\n\n- Edits [\`app.css\`](${BLOB}/web/app.css#L1).\n\n## Verification\n\n${TEMPL_TESTS}\n${NO_VISIBLE}`,
      findings: [{ ruleId: 'pr-body', message: "What changed links the UI file web/app.css and Verification does not show the screen; attach a before and after screenshot or a video with gh --attach, because text output or a run link is not enough. If nothing on screen changed, add a Verification line \"No visible change: <reason>\" with a reason of at least 4 words. That line is refused here because What changed links the style file web/app.css, and a style change is visible." }],
    },
    {
      why: 'a No visible change line beside a screenshot',
      code: `## Why\n\nOne fact.\n\n${TEMPL_CHANGED}\n\n## Verification\n\n${TEMPL_TESTS}\n- The page after the change. ![after](https://example.com/after.png)\n${NO_VISIBLE}`,
      findings: [{ ruleId: 'pr-body', message: 'What changed links the UI file internal/web/inbox.templ and Verification holds both an image or video and a "No visible change" line. A body cannot show the screen and claim there is nothing to show. Remove one of the two.' }],
    },
    {
      why: 'a No visible change line with a reason of one word',
      code: `## Why\n\nOne fact.\n\n${TEMPL_CHANGED}\n\n## Verification\n\n${TEMPL_TESTS}\n- No visible change: n/a`,
      findings: [
        { ruleId: 'pr-body', message: 'Verification bullet shows no evidence; add an image, a fenced output or a link to the run, or start it with "Not run." and say why' },
        { ruleId: 'pr-body', message: "What changed links the UI file internal/web/inbox.templ and Verification does not show the screen; attach a before and after screenshot or a video with gh --attach, because text output or a run link is not enough. If nothing on screen changed, add a Verification line \"No visible change: <reason>\" with a reason of at least 4 words." },
      ],
    },
    {
      why: 'a Scope heading',
      code: '## Why\n\nOne fact.\n\n' + REST + '\n\n## Scope\n\nOne file.',
      findings: [{ ruleId: 'pr-body', message: 'heading is not allowed; use one of Why, What changed, Verification, Blast Radius' }],
    },
    {
      why: 'a Review tier heading',
      code: '## Why\n\nOne fact.\n\n' + REST + '\n\n## Review tier\n\nProven by one real run.',
      findings: [{ ruleId: 'pr-body', message: 'heading is not allowed; use one of Why, What changed, Verification, Blast Radius' }],
    },
    {
      why: 'a Verification bullet that only claims a result',
      code: '## Why\n\nOne fact.\n\n' + CHANGED + '\n\n## Verification\n\n- Ran it once and it worked.',
      findings: [{ ruleId: 'pr-body', message: 'Verification bullet shows no evidence; add an image, a fenced output or a link to the run, or start it with "Not run." and say why' }],
    },
    {
      why: 'a PR body without the required Verification heading',
      code: '## Why\n\nOne fact.\n\n' + CHANGED,
      findings: [{ ruleId: 'pr-body', message: 'PR body has no "## Verification" heading' }],
    },
    {
      why: 'a What changed bullet without a commit-pinned file link',
      code: '## Why\n\nOne fact.\n\n## What changed\n\n![how the parts relate](https://example.com/change.png)\n\n- Edits the client.\n\n## Verification\n\n- ![the run](https://example.com/run.png)',
      findings: [{ ruleId: 'pr-body', message: 'What changed bullet has no commit-pinned file link; add [`file`](https://github.com/<owner>/<repo>/blob/<sha>/<file>)' }],
    },
    {
      why: 'a semicolon joins two clauses',
      code: '## Why\n\nThe log is followed; the frame is new.\n\n' + REST,
      findings: [{ ruleId: 'pr-body', message: 'a semicolon joins clauses; split it into two sentences' }],
    },
    {
      why: 'a colon joins clauses mid-sentence',
      code: '## Why\n\nOne test changed: the registry counts 26 kinds.\n\n' + REST,
      findings: [{ ruleId: 'pr-body', message: 'a colon joins clauses mid-sentence; split it into two sentences' }],
    },
    {
      why: 'a blob link pinned to a branch name',
      code: '## Why\n\nSee [the loop](https://github.com/o/r/blob/main/client.rs).\n\n' + REST,
      findings: [{ ruleId: 'pr-body', message: 'blob link ref "main" is not a commit sha (7-40 hex digits)' }],
    },
    {
      why: 'a PR body without the required What changed heading',
      code: '## Why\n\nThe client printed no output.\n\n## Verification\n\n- ![the run](https://example.com/run.png)',
      findings: [{ ruleId: 'pr-body', message: 'PR body has no "## What changed" heading' }],
    },
    {
      why: 'a Why section over 3 sentences',
      code: '## Why\n\nOne fact. Two facts. Three facts. Four facts.\n\n' + REST,
      findings: [{ ruleId: 'pr-body', message: 'section has 4 sentences; the limit is 1-3' }],
    },
    {
      why: 'a What changed section over 3 bullets',
      code: '## Why\n\nOne fact.\n\n## What changed\n\n![how the parts relate](https://example.com/change.png)\n\n- One [a](' + BLOB + '/a.ts).\n- Two [a](' + BLOB + '/a.ts).\n- Three [a](' + BLOB + '/a.ts).\n- Four [a](' + BLOB + '/a.ts).\n\n## Verification\n\n- ![the run](https://example.com/run.png)',
      findings: [{ ruleId: 'pr-body', message: 'section has 4 bullets; the limit is 1-3' }],
    },
    {
      why: 'a PR body over 200 words',
      code: `## Why\n\nOne fact.\n\n## What changed\n\n![how the parts relate](https://example.com/change.png)\n\n- Edits [\`a.ts\`](${BLOB}/a.ts#L1).\n\n## Verification\n\n- ![the run](https://example.com/run.png)\n\n## Blast Radius\n\n${'Twenty words sit in this one sentence so the body grows past the limit without breaking the sentence limit at all. '.repeat(10).trim()}`,
      findings: [{ ruleId: 'pr-body', message: 'body has 220 words; the limit is 200' }],
    },
  ],
};
