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

  test('the opt-out covers one changed file, however often it is linked', () => {
    const optOut = '<!-- no picture: one part changed -->'
    const at = (path: string, label = 'x') => `- Edits [${label}](https://github.com/${path}).`
    const A = 'o/r/blob/6406f636/app/a.ts'
    const check2 = (...links: string[]) => check(`${optOut}\n\n${links.join('\n')}`)

    expect(check2(at(A))).toEqual([])
    expect(check2(at(`${A}#L1-L4`), at('o/r/blob/91e9cd9a/app/a.ts?plain=1#L9'))).toEqual([])
    expect(check2(at(A), '```', at('o/r/blob/6406f636/app/b.ts'), '```')).toEqual([])
    for (const other of ['o/r/blob/6406f636/app/b.ts', 'o/other/blob/6406f636/app/a.ts', 'o/r/blob/6406f636/app/(admin)/[id]/a.ts']) {
      const found = check2(at(A), at(other))
      expect(found).toHaveLength(1)
      expect(found[0]?.quote).toBe('## What changed')
      expect(found[0]?.reason).toContain('covers one changed file, and this section links 2')
      expect(found[0]?.reason).toContain('draw the diagram')
    }
    expect(check2(at('o/r/blob/6406f636/app/(admin)/a.ts'), at('o/r/blob/6406f636/app/(public)/a.ts'))).toHaveLength(1)
  })

  test('a failed Projections fetch excuses any number of files, and only in those exact words', () => {
    const two = `${BULLET}\n${BULLET.replace('/a.ts', '/b.ts')}`
    expect(check(`<!-- no picture: projections could not be fetched -->\n\n${two}`)).toEqual([])
    expect(check(`<!-- no picture: projections could not be fetched, and no screen changed -->\n\n${two}`)).toHaveLength(1)
  })

  test('the missing-picture text asks for a diagram and does not offer the opt-out', () => {
    expect(PICTURE_MISSING).toContain('diagram')
    expect(PICTURE_MISSING).toContain('Projections')
    expect(PICTURE_MISSING).toContain('references/pr-picture.md')
    expect(PICTURE_MISSING).toContain('not a screenshot')
    expect(PICTURE_MISSING).not.toMatch(/no picture:|<!--/)
  })

  test('a doc page needs none', () => {
    expect(checkProse(body(BULLET), { pr: false })).toEqual([])
  })
})
