import { atom, read, update } from 'claude-code'
import type { CoreEngineInterface, Register } from 'claude-code'

import type { Question, QuestionLedger } from '../../types'
import { askedQuestions, dismissedIds } from './questions'

const ledger = atom({ plugin: 'groundwork', key: 'ledger' } as const, { next: 1, open: [] } as QuestionLedger)

type Dollar = Pick<CoreEngineInterface, 'state'>

const change = ($: Dollar, fn: (l: QuestionLedger) => QuestionLedger) => update($, ledger, fn)

function answeredIds(prompt: string): number[] {
  return [...prompt.matchAll(/(?<![\w#])#(\d+) /g)].map(m => Number(m[1]))
}

const RULE = '(Don\'t ask these again. To reword one, start its line with its number: `#N <question>? Recommend: <answer>`. To drop one that no longer matters or was wrong, write the line `Dismiss #N: <reason>` at once, also mid-turn. Leave new questions unnumbered. Add other plausible answers as buttons: `Recommend: <answer> | <option> | <option>`.)'

const openLines = (open: Question[]): string[] =>
  open.length === 0 ? [] : [...open.map(q => `(#${q.id} still open: "${q.question}")`), RULE]

async function answer($: Dollar, prompt: string): Promise<string> {
  const ids = new Set(answeredIds(prompt))
  let closed: Question[] = []
  let open: Question[] = []
  await change($, l => {
    closed = l.open.filter(q => ids.has(q.id))
    open = l.open.filter(q => !ids.has(q.id))
    return closed.length === 0 ? l : close(l, closed)
  })
  return [
    prompt,
    ...closed.map(q => `(#${q.id} was: "${q.question}")`),
    ...openLines(open),
  ].join('\n')
}

const MODE_TYPED = /^[ \t]*(?:<pasted_content[^>]*>[ \t]*)?\/(?:groundwork:)?newman-mode(?![\w-])/m
const ROOT = new URL('../..', import.meta.url).pathname.replace(/\/$/, '')
const LOAD_MODE = [
  '(This prompt names /groundwork:newman-mode, but no command ran, so the skill is not loaded and the Skill tool cannot load it.',
  `Before anything else, read ${ROOT}/skills/newman-mode/SKILL.md in full.`,
  `Then run \`bun "${ROOT}/scripts/poteto-mode.ts" "${ROOT}"\` and read all of its output, which is the base that file layers on.`,
  'Follow both for the rest of this session.)',
].join(' ')

const withMode = (text: string): string => (MODE_TYPED.test(text) ? `${text}\n${LOAD_MODE}` : text)

function close(l: QuestionLedger, closed: Question[]): QuestionLedger {
  const ids = new Set(closed.map(q => q.id))
  const closedMidTurn = l.working === true ? [...(l.closedMidTurn ?? []), ...closed] : l.closedMidTurn
  return { ...l, open: l.open.filter(q => !ids.has(q.id)), closedMidTurn }
}

// Questions come from the reply, not a tool: a tool.call hook turns Code Mode off for the session.
function record(l: QuestionLedger, reply: string): QuestionLedger {
  const open = [...l.open]
  const stale = l.closedMidTurn ?? []
  const known = new Set(l.open.map(q => q.id))
  let next = l.next
  for (const { id, ...asked } of askedQuestions(reply)) {
    const { question } = asked
    if (stale.some(q => q.id === id || q.question === question)) continue
    const same = open.findIndex(q => q.question === question)
    const i = same !== -1 || id === undefined || !known.has(id) ? same : open.findIndex(q => q.id === id)
    if (i === -1) open.push({ id: next++, ...asked })
    else open[i] = { id: open[i]!.id, ...asked }
  }
  return { ...l, next, open }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const home = await $.env.get('HOME')
    if (home !== undefined) await $.fs.write(`${home}/.claude/groundwork/questions/${await $.session.id()}.json`, '{}')
    return next(e)
  })

  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) await change($, l => ({ ...l, working: true, closedMidTurn: [] }))
    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    if (e.agentId === undefined) {
      await change($, l => ({ ...(e.isAborted ? l : record(l, e.answer)), working: false, closedMidTurn: [] }))
    }
    return next(e)
  })

  on('session.append', { door: 'response' }, async ($, e, next) => {
    if (e.agentId === undefined) {
      const ids = dismissedIds(e.message.content.map(b => (b.type === 'text' ? b.text : '')).join('\n'))
      if (ids.length > 0) await change($, l => close(l, l.open.filter(q => ids.includes(q.id))))
    }
    return next(e)
  })

  // A precomputed summary comes back through a later compaction, which adds the list then.
  on('session.compact', async ($, e, next) => {
    const done = await next(e)
    if (e.agentId !== undefined || e.trigger === 'precompute' || done.messages === undefined) return done
    const lines = openLines((await read($, ledger)).open)
    if (lines.length === 0) return done
    const [summary, ...kept] = done.messages
    const list = { role: 'user', text: lines.join('\n'), toolUses: [] } as const
    return { ...done, messages: summary === undefined ? [list] : [summary, list, ...kept] }
  })

  on('prompt.submit', async ($, e, next) =>
    e.command !== undefined || e.isMeta === true ? next(e) : next({ ...e, text: withMode(await answer($, e.text)) }),
  )

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const { open } = await read($, ledger)
    if (e.props.hasSurvey || open.length === 0) return next(e)

    const { Box, Button, Text } = $.ui.resolve(e)
    const send = async (id: number, text: string) =>
      $.prompt.submit({ text: await answer($, `#${id} ${text}`), asUser: true, wait: false })
    const dismiss = (id: number) => change($, l => close(l, l.open.filter(q => q.id === id)))

    return (
      <Box flexDirection="column">
        {open.map(q => (
          <Box key={`q-${q.id}`} flexDirection="column">
            <Text>❓ #{q.id} {q.question}</Text>
            <Box flexWrap="wrap">
              <Button
                key={`rec-${q.id}`}
                label={q.options === undefined ? q.recommend : `${q.recommend} (recommended)`}
                onPress={() => send(q.id, q.recommend)}
              />
              {(q.options ?? []).map((option, i) => (
                <Button key={`opt-${q.id}-${i}`} label={option} onPress={() => send(q.id, option)} />
              ))}
              <Button key={`answer-${q.id}`} label="answer…" onPress={() => $.prompt.fill({ text: `#${q.id} `, mode: 'insert' })} />
              <Button key={`dismiss-${q.id}`} label="✕" onPress={() => dismiss(q.id)} />
            </Box>
          </Box>
        ))}
      </Box>
    )
  })
}
