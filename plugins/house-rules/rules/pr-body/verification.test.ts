import { describe, test, expect } from 'bun:test'
import { checkProse } from './prose.js'

const BLOB = 'https://github.com/o/r/blob/6406f6368908bd787d57cfaeaf95635c97149ae0'
const HEAD = `## Why\n\nA.\n\n## What changed\n\n<!-- no picture: one part changed -->\n\n- Edits [a](${BLOB}/a.ts).\n\n`
const body = (verification: string) => `${HEAD}## Verification\n\n${verification}\n`
const check = (md: string, pr = true) => checkProse(md, { pr })
const NO_EVIDENCE =
  'Verification bullet shows no evidence; add an image, a fenced output or a link to the run, or start it with "Not run." and say why'
const bare = (quote: string) => ({ quote, reason: NO_EVIDENCE })

describe('## Verification needs evidence in each top-level bullet', () => {
  test('an image passes', () => {
    expect(check(body('- ![the pane](https://example.com/pane.png)'))).toEqual([])
    expect(check(body('- Pane after the fix.\n\n  ![the pane](https://example.com/pane.png)'))).toEqual([])
  })

  test('a raw img or video tag passes', () => {
    expect(check(body('- <img src="https://example.com/a.png" width="300">'))).toEqual([])
    expect(check(body('- <video src="https://example.com/a.mp4"></video>'))).toEqual([])
  })

  test('a non-empty fenced block passes, indented or at column 0', () => {
    expect(check(body('- Output of the run.\n\n  ```\n  ok 3 tests\n  ```'))).toEqual([])
    expect(check(body('- Output of the run.\n\n```\nok 3 tests\n```'))).toEqual([])
  })

  test('a link to the run or a bare URL passes', () => {
    expect(check(body('- Ran it in [the job](https://github.com/o/r/actions/runs/123).'))).toEqual([])
    expect(check(body('- Ran it in https://github.com/o/r/actions/runs/123 once.'))).toEqual([])
    expect(check(body('- Ran it in [the log](https://example.com/logs/1).'))).toEqual([])
  })

  test('evidence inside a details block under the bullet passes', () => {
    expect(check(body('- Ran the check.\n\n<details>\n<summary>Log</summary>\n\n```\nok\n```\n\n</details>'))).toEqual([])
    expect(check(body('- Ran the check.\n\n<details>\n\n[log](https://example.com/log)\n\n</details>'))).toEqual([])
  })

  test('a bare claim fails and quotes its first 60 characters', () => {
    expect(check(body('- Ran it once and it worked.'))).toEqual([bare('Ran it once and it worked.')])
    expect(check(body(`- ${'a'.repeat(80)}`))).toEqual([bare('a'.repeat(60))])
  })

  test('a claim whose only link is a source blob or tree link fails', () => {
    expect(check(body(`- Ran [the code](${BLOB}/a.ts#L1).`))).toEqual([bare(`Ran [the code](${BLOB}/a.ts#L1).`.slice(0, 60))])
    expect(check(body('- Ran [the dir](https://github.com/o/r/tree/6406f6368908bd787d57cfaeaf95635c97149ae0/src).')).map((f) => f.reason)).toEqual([NO_EVIDENCE])
  })

  test('a blob link with ?raw=true is an image and passes', () => {
    expect(check(body(`- Ran [the shot](${BLOB}/shot.png?raw=true).`))).toEqual([])
  })

  test('an empty details block fails', () => {
    expect(check(body('- Ran it.\n\n<details>\n<summary>Log</summary>\n\nIt passed.\n\n</details>')).map((f) => f.reason)).toEqual([NO_EVIDENCE])
  })

  test('an empty fenced block fails', () => {
    expect(check(body('- Ran it.\n\n  ```\n  ```')).map((f) => f.reason)).toEqual([NO_EVIDENCE])
    expect(check(body('- Ran it.\n\n  ```\n\n  ```')).map((f) => f.reason)).toEqual([NO_EVIDENCE])
  })

  test('"Not run" with a reason passes and "Not run." alone fails', () => {
    expect(check(body('- Not run. The staging host is down.'))).toEqual([])
    expect(check(body('- not run because the staging host is down.'))).toEqual([])
    expect(check(body('- Not run.')).map((f) => f.reason)).toEqual([NO_EVIDENCE])
    expect(check(body('- Not run'))).toEqual([bare('Not run')])
  })

  test('a second bare bullet fails and is the one quoted', () => {
    expect(check(body('- ![a](https://example.com/a.png)\n- Ran the other one.'))).toEqual([bare('Ran the other one.')])
  })

  test('evidence in another section does not satisfy Verification', () => {
    const md = `## Why\n\nA.\n\n## What changed\n\n<!-- no picture: one part changed -->\n\n- Edits [a](${BLOB}/a.ts).\n\n  ![shot](https://example.com/a.png)\n\n## Verification\n\n- Ran it.\n\n## Blast Radius\n\n- ![shot](https://example.com/a.png)\n`
    expect(check(md)).toEqual([bare('Ran it.')])
  })

  test('evidence after the next level-2 heading is not the bullet\'s', () => {
    expect(check(`${HEAD}## Verification\n\n- Ran it.\n\n## Blast Radius\n\n\`\`\`\nok\n\`\`\`\n`)).toEqual([bare('Ran it.')])
  })

  test('a section with no bullet fails', () => {
    expect(check(body('Ran it and it worked.'))).toEqual([{ quote: '## Verification', reason: 'section has 0 bullets; it needs at least 1' }])
  })

  test('a missing heading fails once', () => {
    expect(check(HEAD)).toEqual([{ quote: '## Verification', reason: 'PR body has no "## Verification" heading' }])
  })

  test('a longer fence that wraps a fence counts as one fence with content', () => {
    expect(check(body('- Rendered it.\n\n  ````\n  ```\n  ok\n  ```\n  ````'))).toEqual([])
    expect(check(body('- Rendered it.\n\n  ````\n  ````'))).toHaveLength(1)
  })

  test('a Review tier heading is not allowed, a Verification heading is', () => {
    const md = `${body('- ![a](https://example.com/a.png)')}\n## Review tier\n\nE.`
    expect(check(md)).toEqual([{ quote: '## Review tier', reason: 'heading is not allowed; use one of Why, What changed, Verification, Blast Radius' }])
    expect(check(`${body('- ![a](https://example.com/a.png)')}\n## Blast Radius\n\nD.`)).toEqual([])
  })

  test('nothing about Verification fires without pr: true', () => {
    expect(check(HEAD, false)).toEqual([])
    expect(check(body('- Ran it once and it worked.'), false)).toEqual([])
    expect(check('## Review tier\n\nA.', false)).toEqual([])
  })
})
