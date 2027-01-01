/**
 * pr-body rule: prose limits for PR bodies and doc pages.
 *
 * checkProse() is pure. The PreToolUse hook pr-body-guard.ts denies a failing `gh pr create|edit` or `gh api` PR write,
 * and doc-prose-advisory.ts reports on doc writes. check() reports nothing because a PR body is not
 * part of the file tree.
 */

import type { Rule, RuleContext, Finding } from '../../src/engine/types.js'
export { checkProse, formatFindings, MAX_PR_WORDS, MAX_WORDS, PR_HEADINGS } from './prose.js'
export type { Finding as ProseFinding, ProseOptions } from './prose.js'

const rule: Rule = {
  id: 'pr-body',
  meta: {
    description:
      'Keeps PR bodies and doc pages readable. On by default; opt out with {"rules":{"pr-body":"off"}} in .house-rules.json. The only option is commentMarkers. ' +
      'Flags a sentence over 25 words, a semicolon or mid-sentence colon that joins clauses, a bare path:line or backticked path outside a link label, ' +
      'a github.com /blob/ link whose ref is not a commit sha, and, in a PR body, a sentence that reports a baseline command (make lint, cargo test, bun test, tsc and similar) as passing, because CI already shows it. A PR body must also have the Why, What changed and Verification headings and may use only the headings ' +
      'Why, What changed, Verification and Blast Radius. Why holds 1-3 sentences and What changed holds 1-3 bullets, counting each list item once whether nested or not. Every top-level What changed bullet needs a markdown link to a github.com /blob/<commit-sha>/ file; nested bullets and fenced code under it need none. What changed also needs a picture, which is a diagram of how the changed parts relate, given as an image or an img or video tag anywhere in the section; it is not a screenshot, so a change with no screen needs one too, and a fenced block or Mermaid is not a picture. A <!-- no picture: <reason> --> comment replaces it only when the section links at most one distinct commit-pinned file, or for any number of files when the reason is exactly projections could not be fetched. Every top-level Verification bullet needs evidence, which is an image, a non-empty fenced block, an img or video tag, or a link or URL that is not a github.com /blob/ or /tree/ source link (a /blob/ link with ?raw=true is an image), anywhere under it including inside a details block, or it must start with Not run followed by the reason. When What changed links a UI source file (jsp, jspf, tsx, jsx, vue, svelte, astro, htm, html, css, scss, sass, less, erb, ejs, hbs, twig, cshtml, templ or blade.php, except test, spec and stories files), Verification also needs an image, an img or video tag, or a /blob/ link with ?raw=true outside fences, unless every top-level bullet is a Not run with a reason. A Verification line that starts with No visible change: and gives a reason of at least 4 words also satisfies this, unless What changed links a style file (css, scss, sass, less, styl, or a path segment named styles or theme) or Verification also holds an image or video. The check sees only the PR body, so a stylesheet changed in the diff but not linked is not seen. A PR body holds at most 200 words of rendered prose, where fenced code, images, link URLs and <details> blocks do not count. A failing `gh pr create|edit` or `gh api` PATCH or POST to repos/<o>/<r>/pulls[/<n>] is denied. A body the hook cannot read before the command runs is denied too, with no prose finding. That is a value, path or unquoted heredoc with an expansion, a missing file, a pipe or other stdin that is not a heredoc, a file the same command writes first, or an --input payload that is not readable JSON, even when that payload might hold no body. Write the body to a file in an earlier call and pass --body-file <file>. Also denied is a top-level PR comment (`gh pr comment`, or a `gh api` POST to repos/<o>/<r>/issues/<n>/comments), because proof and updates belong in the PR body. A comment whose body starts with <!-- marker is allowed for a marker listed in the commentMarkers option or in the comma-separated HOUSE_RULES_PR_COMMENT_MARKERS env of the Claude process. Each is seen through a wrapper such as timeout, xargs or bash -c. If this bun has no Bun.markdown the prose check is skipped with a notice; a doc write under doc/, docs/ or README.md gets an advisory.',
  },
  async check(_ctx: RuleContext): Promise<Finding[]> {
    return []
  },
}

export default rule
