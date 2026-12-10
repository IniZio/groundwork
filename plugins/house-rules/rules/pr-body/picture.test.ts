import { describe, test, expect } from 'bun:test'
import { checkProse, PICTURE_MISSING } from './prose.js'

const BULLET = '- Edits [a](https://github.com/o/r/blob/6406f6368908bd787d57cfaeaf95635c97149ae0/a.ts).'
const body = (changed: string) =>
  `## Why\n\nA.\n\n## What changed\n\n${changed}\n\n## Verification\n\n- ![run](https://example.com/run.png)\n`
const check = (changed: string) => checkProse(body(changed), { pr: true })
const missing = [{ quote: '## What changed', reason: PICTURE_MISSING }]

describe('## What changed opens with a picture', () => {
  test('a local image, an uploaded image and an img tag pass', () => {
    for (const image of ['![parts](./change.png)', '![parts](https://github.com/user-attachments/assets/1)', '<img src="https://example.com/a.png" alt="parts">']) {
      expect(check(`${image}\n\n${BULLET}`)).toEqual([])
    }
  })

  test('code blocks and Mermaid are not a picture, and the Verification image does not count', () => {
    expect(check(BULLET)).toEqual(missing)
    expect(check(`${BULLET}\n\n  \`\`\`go\n  - func a()\n  + func b()\n  \`\`\``)).toEqual(missing)
    expect(check(`\`\`\`mermaid\nflowchart LR\n  a --> b\n\`\`\`\n\n${BULLET}`)).toEqual(missing)
    expect(check(`\`\`\`\n![parts](./change.png)\n\`\`\`\n\n${BULLET}`)).toEqual(missing)
  })

  test('an opt-out needs a reason', () => {
    expect(check(`<!-- no picture: one part changed -->\n\n${BULLET}`)).toEqual([])
    expect(check(`<!-- no picture: -->\n\n${BULLET}`)).toEqual(missing)
    expect(check(`<!-- no picture -->\n\n${BULLET}`)).toEqual(missing)
  })

  test('a doc page needs none', () => {
    expect(checkProse(body(BULLET), { pr: false })).toEqual([])
  })
})
