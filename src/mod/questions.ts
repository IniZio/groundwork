export type AskedQuestion = { id?: number; question: string; recommend: string; options?: string[] }

const OPTION_BAR = /\s+\|\s+(?=(?:[^`]*`[^`]*`)*[^`]*$)/

const ASKED = /^(?:[-*]\s+|\d+[.)]\s+)?(?:#(\d+)(?:\s*\(still open\))?:?\s+)?(.*\?)[*_]*\s+Recommend:\s*(.+)$/

/** A reply line `[#N[:]] <question>? Recommend: <answer>[ | <option>]...`, the shape both the band and the Stop hook read. */
export function parseQuestion(line: string): AskedQuestion | null {
  const s = line.trim().replace(/\*\*/g, '')
  const m = ASKED.exec(s)
  if (m === null) return null
  const insideCode = (s.slice(0, s.length - m[3]!.length).match(/`/g)?.length ?? 0) % 2 === 1
  if (insideCode) return null
  const question = m[2]!.split(/(?<=[.!])\s+/).at(-1)!.trim()
  const [recommend = '', ...options] = m[3]!.split(OPTION_BAR).map(o => o.trim()).filter(o => o !== '')
  if (question === '?' || recommend === '') return null
  const asked: AskedQuestion = { question, recommend }
  if (m[1] !== undefined) asked.id = Number(m[1])
  if (options.length > 0) asked.options = options
  return asked
}

function unfencedLines(reply: string): string[] {
  let fenced = false
  return reply.split('\n').filter(line => {
    if (!line.trim().startsWith('```')) return !fenced
    fenced = !fenced
    return false
  })
}

export const askedQuestions = (reply: string): AskedQuestion[] =>
  unfencedLines(reply).map(parseQuestion).filter(q => q !== null)

const DISMISSED = /^(?:[-*]\s+)?Dismiss(?:ed)? #(\d+):\s*\S/i

/** Numbers named by `Dismiss #N: <reason>` lines. */
export const dismissedIds = (reply: string): number[] =>
  unfencedLines(reply).flatMap(line => {
    const m = DISMISSED.exec(line.trim().replace(/\*\*/g, ''))
    return m === null ? [] : [Number(m[1])]
  })
