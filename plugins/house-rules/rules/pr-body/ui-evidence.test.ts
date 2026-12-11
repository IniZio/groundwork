import { describe, test, expect } from 'bun:test'
import { checkProse } from './prose.js'

const BLOB = 'https://github.com/o/r/blob/6406f6368908bd787d57cfaeaf95635c97149ae0'
const body = (files: string[], verification: string) =>
  `## Why\n\nA.\n\n## What changed\n\n![parts](https://example.com/change.png)\n\n${files.map((f) => `- Edits [x](${BLOB}/${f}).`).join('\n')}\n\n## Verification\n\n${verification}\n`
const check = (file: string | string[], verification: string, pr = true) => checkProse(body([file].flat(), verification), { pr })

const FENCE = '- Ran the page.\n\n  ```\n  before 1.23\n  after  1.234\n  ```'
const JOB = '- Ran it in [the job](https://github.com/o/r/actions/runs/123).'
const NOT_RUN = '- Not run. The staging host is down.'

const expectUiFinding = (found: ReturnType<typeof check>, file: string) => {
  expect(found).toHaveLength(1)
  expect(found[0]?.quote).toBe('## Verification')
  expect(found[0]?.reason).toContain(file)
  expect(found[0]?.reason).toContain('before and after screenshot')
  expect(found[0]?.reason).toContain('gh --attach')
  expect(found[0]?.reason).not.toMatch(/not run/i)
}

describe('a changed UI file needs a screenshot or a video in ## Verification', () => {
  test('a fence or a run link is not enough', () => {
    expectUiFinding(check('web/detail.jsp', FENCE), 'web/detail.jsp')
    expectUiFinding(check('web/detail.jsp#L4-L7', JOB), 'web/detail.jsp')
  })

  test('the finding names the first UI file', () => {
    expectUiFinding(check(['src/a.ts', 'web/b.css', 'web/c.vue'], FENCE), 'web/b.css')
  })

  test('each UI file type counts', () => {
    const names = 'jsp jspf tsx jsx vue svelte astro htm html css scss sass less erb ejs hbs twig cshtml templ blade.php'.split(' ').map((ext) => `web/page.${ext}`)
    for (const file of [...names, 'web/PAGE.JSP', 'app/(admin)/[id]/page.tsx']) expectUiFinding(check(file, FENCE), file)
  })

  test('an image, an img or video tag, or a raw blob link passes', () => {
    for (const shot of ['![after](https://example.com/after.png)', '<img src="https://example.com/a.png">', '<video src="https://example.com/a.mp4"></video>', `[after](${BLOB}/after.png?raw=true)`]) {
      expect(check('web/detail.jsp', `- The page after the fix. ${shot}`)).toEqual([])
      expect(check('web/detail.jsp', `${FENCE}\n- The page after the fix. ${shot}`)).toEqual([])
    }
  })

  test('an image inside a fence does not count', () => {
    expectUiFinding(check('web/detail.jsp', '- Ran the page.\n\n  ```\n  ![after](https://example.com/after.png)\n  ```'), 'web/detail.jsp')
  })

  test('all Not run passes, and one claim beside a Not run does not', () => {
    expect(check('web/detail.jsp', `${NOT_RUN}\n- Not run. No spec reads these cells.`)).toEqual([])
    expectUiFinding(check('web/detail.jsp', `${FENCE}\n${NOT_RUN}`), 'web/detail.jsp')
  })

  test('test, spec and stories files and other source files need no screenshot', () => {
    for (const file of ['web/a.test.tsx', 'web/a.spec.jsx', 'web/a.stories.tsx', 'src/a.ts', 'src/a.php', 'docs/jsp.md']) {
      expect(check(file, FENCE)).toEqual([])
    }
  })

  test('a UI file linked only outside What changed does not count', () => {
    expect(check('src/a.ts', `${FENCE}\n- Read [the page](${BLOB}/web/detail.jsp) in https://example.com/run.`)).toEqual([])
  })

  test('a doc page needs none', () => {
    expect(check('web/detail.jsp', FENCE, false)).toEqual([])
  })
})
