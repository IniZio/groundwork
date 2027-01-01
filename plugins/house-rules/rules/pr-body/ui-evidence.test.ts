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

const NVC = 'No visible change: only the sse-connect stream URL changed, the markup is the same.'
const uiFinding = (found: ReturnType<typeof check>) => found.find((f) => f.quote === '## Verification')

describe('a No visible change line in ## Verification excuses a UI file with no screen change', () => {
  test('a .templ link with test output and the line passes, as on the real PR', () => {
    const verification = '- Ran the handler tests.\n\n  ```\n  ok 12 tests\n  ```\n- ' + NVC
    expect(check('internal/web/inbox.templ', verification)).toEqual([])
  })

  test('a line of its own or after a fenced bullet passes, with a dash, a star or no marker', () => {
    for (const line of [`- ${NVC}`, `* ${NVC}`, NVC]) {
      expect(check('web/detail.jsp', `${FENCE}\n${line}`)).toEqual([])
    }
  })

  test('rule 1, a reason under 4 words does not satisfy', () => {
    for (const line of ['No visible change:', 'No visible change: n/a', 'No visible change: same markup here']) {
      const found = uiFinding(check('web/detail.jsp', `${FENCE}\n- ${line}`))
      expect(found?.reason).toContain('web/detail.jsp')
      expect(found?.reason).toContain('before and after screenshot')
    }
  })

  test('rule 1, a reason of exactly 4 words satisfies', () => {
    expect(check('web/detail.jsp', `${FENCE}\n- No visible change: the markup is unchanged`)).toEqual([])
  })

  test('rule 2, a linked stylesheet or style file refuses the line and the finding says why', () => {
    for (const style of ['web/app.css', 'web/app.scss', 'web/app.sass', 'web/app.less', 'web/app.styl', 'web/styles/main.ts', 'web/theme/colors.ts', 'web/APP.CSS']) {
      const found = uiFinding(check(['web/page.tsx', style], `${FENCE}\n- ${NVC}`))
      expect(found?.reason).toContain('web/page.tsx')
      expect(found?.reason).toContain('before and after screenshot')
      expect(found?.reason).toContain(`the style file ${style}`)
      expect(found?.reason).toContain('a style change is visible')
    }
  })

  test('rule 2, a path that only contains the word styles or theme is not a style file', () => {
    for (const other of ['web/mystyles/a.ts', 'web/themes.ts', 'web/theme-switcher.ts']) {
      expect(check(['web/page.tsx', other], `${FENCE}\n- ${NVC}`)).toEqual([])
    }
  })

  test('rule 2, a style link outside What changed does not refuse the line', () => {
    expect(check('web/page.tsx', `${FENCE}\n- ${NVC}\n- Read [the sheet](${BLOB}/web/app.css) and [the job](https://github.com/o/r/actions/runs/1).`)).toEqual([])
  })

  test('rule 3, an image, img, video, attachment or raw blob beside the line refuses it and says remove one', () => {
    const media = ['![after](https://example.com/after.png)', '<img src="https://example.com/a.png">', '<video src="https://example.com/a.mp4"></video>', 'https://github.com/user-attachments/assets/1b2c3d4e', `[after](${BLOB}/after.png?raw=true)`]
    for (const shot of media) {
      const found = uiFinding(check('web/detail.jsp', `${FENCE}\n- The page after the fix. ${shot}\n- ${NVC}`))
      expect(found?.reason).toContain('web/detail.jsp')
      expect(found?.reason).toContain('Remove one')
      expect(found?.reason).toContain('No visible change')
    }
  })

  test('rule 3, an image inside a fence does not conflict with the line', () => {
    expect(check('web/detail.jsp', `- Ran the page.\n\n  \`\`\`\n  ![after](https://example.com/after.png)\n  \`\`\`\n- ${NVC}`)).toEqual([])
  })

  test('rule 4, the same words under Why or What changed do not count', () => {
    const why = `## Why\n\n${NVC}\n\n## What changed\n\n![parts](https://example.com/change.png)\n\n- Edits [x](${BLOB}/web/detail.jsp).\n\n## Verification\n\n${FENCE}\n`
    expect(uiFinding(checkProse(why, { pr: true }))?.reason).toContain('web/detail.jsp')
    const changed = `## Why\n\nA.\n\n## What changed\n\n![parts](https://example.com/change.png)\n\n- Edits [x](${BLOB}/web/detail.jsp).\n  - ${NVC}\n\n## Verification\n\n${FENCE}\n`
    expect(uiFinding(checkProse(changed, { pr: true }))?.reason).toContain('web/detail.jsp')
  })

  test('rule 5, the words inside a sentence do not count', () => {
    for (const line of [`Ran it. ${NVC}`, `The page has ${NVC.toLowerCase()}`, `See the note: ${NVC}`, `> ${NVC}`, `  - ${NVC}`]) {
      expect(uiFinding(check('web/detail.jsp', `${FENCE}\n- ${line}`))?.reason).toContain('web/detail.jsp')
    }
  })

  test('rule 5, the three words match in any case', () => {
    for (const line of ['NO VISIBLE CHANGE: only the stream URL changed here.', 'no visible change: only the stream URL changed here.', 'No Visible Change: only the stream URL changed here.']) {
      expect(check('web/detail.jsp', `${FENCE}\n- ${line}`)).toEqual([])
    }
  })

  test('positive control, a UI file with text output and no such line still fires and names the line format', () => {
    const found = check('web/detail.jsp', FENCE)
    expectUiFinding(found, 'web/detail.jsp')
    expect(found[0]?.reason).toContain('"No visible change: <reason>"')
    expect(found[0]?.reason).toContain('at least 4 words')
  })

  test('positive control, a screenshot alone still passes', () => {
    expect(check('web/detail.jsp', '- The page after the fix. ![after](https://example.com/after.png)')).toEqual([])
  })

  test('the line excuses nothing when What changed links no UI file, so a bare bullet still needs evidence', () => {
    const found = check('src/a.ts', `- ${NVC}`)
    expect(found.map((f) => f.reason)).toEqual([expect.stringContaining('shows no evidence')])
  })
})
