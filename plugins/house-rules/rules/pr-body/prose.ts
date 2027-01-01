export interface Finding { quote: string; reason: string }
export interface ProseOptions { pr: boolean }

export const MAX_WORDS = 25;
export const MAX_PR_WORDS = 200;
export const NO_MARKDOWN_NOTICE = "house-rules pr-body: check skipped, this bun has no Bun.markdown (needs bun >= 1.3.14)";

type RenderCallbacks = Record<string, (content: string, meta?: { href?: string; level?: number }) => string>;
export type MarkdownHost = { Bun?: { markdown?: { render?: (s: string, cb: RenderCallbacks) => string } } };

/** `host` is a seam so a test can present a bun without Bun.markdown. */
export function markdownAvailable(host: MarkdownHost = globalThis): boolean {
  return host.Bun?.markdown?.render !== undefined;
}
export const PR_HEADINGS = ["Why", "What changed", "Verification", "Blast Radius"];
const REQUIRED_HEADINGS = ["Why", "What changed", "Verification"];
const MAX_SECTION_ITEMS = 3;

const CODE_OPEN = "\u0001";
const CODE_CLOSE = "\u0002";
const LABEL_OPEN = "\u0003";
const LABEL_CLOSE = "\u0004";
const CODE_SPAN = /\u0001([^\u0002]*)\u0002/g;
const LABEL = /\u0003[^\u0004]*\u0004/g;

const SOURCE_EXT = "rs|ts|tsx|js|jsx|mjs|cjs|py|go|java|kt|swift|rb|c|h|cpp|cs|php|md|json|yaml|yml|toml|sh|sql|html|css|lock";
const PATH_LINE = new RegExp(`(?<![\\w/.-])[\\w./-]*[\\w-]\\.(?:${SOURCE_EXT})(?:@[0-9a-f]{7,40})?:\\d+(?:-\\d+)?`, "i");
const CODE_PATH = new RegExp(`^(?:[\\w.@~-]+(?:/[\\w.@~-]+)+/|(?:[\\w.@~-]+/)*[\\w-][\\w.-]*\\.(?:${SOURCE_EXT}))$`, "i");
const GITHUB_BLOB = /https?:\/\/github\.com\/[^/\s)]+\/[^/\s)]+\/blob\/([^/\s?#)]+)/g;
const SHA = /^[0-9a-f]{7,40}$/i;
const SHA_BLOB_LINK = /\[[^\]]*\]\(\s*<?https?:\/\/github\.com\/[^/\s)]+\/[^/\s)]+\/blob\/[0-9a-f]{7,40}\/[^)\s]*/i;
const BASELINE_COMMAND = /\b(?:make (?:lint|test|check|ci)|cargo (?:test|clippy|fmt|check|nextest)|bun test|bun run typecheck|tsc|(?:npm|pnpm|yarn) (?:run )?(?:test|lint)|go (?:test|vet)|pytest|ruff|eslint)\b/;
const PASS_WORD = /\b(?:pass|passes|passed|green|clean|ok)\b|\u2705/i;

/** A `rendered` unit is reader-visible text the sentence checks skip: a table cell or raw HTML. */
interface Unit { kind: "prose" | "heading" | "bullet" | "rendered"; text: string; level: number; inDetails: boolean }

const segmenter = new Intl.Segmenter("en", { granularity: "sentence" });

function collect(markdown: string): { units: Unit[]; hrefs: string[] } | null {
  const render = (globalThis as MarkdownHost).Bun?.markdown?.render;
  if (render === undefined) return null;
  const units: Unit[] = [];
  const hrefs: string[] = [];
  let detailsDepth = 0;
  const push = (kind: Unit["kind"], text: string, level = 0) => {
    const flat = text.replace(/\s+/g, " ").trim();
    if (flat !== "") units.push({ kind, text: flat, level, inDetails: detailsDepth > 0 });
  };
  const renderedCell = (c: string) => (push("rendered", c), "");
  const children = (c: string) => c;
  const drop = () => "";
  render(markdown, {
    text: (c: string) => c.replace(/[\u0001-\u0004]/g, ""),
    codespan: (c: string) => CODE_OPEN + c + CODE_CLOSE,
    link: (c: string, meta?: { href?: string }) => {
      if (meta?.href) hrefs.push(meta.href);
      return LABEL_OPEN + c + LABEL_CLOSE;
    },
    image: drop,
    html: (c: string) => {
      const opens = c.match(/<details\b/gi)?.length ?? 0;
      const closes = c.match(/<\/details\s*>/gi)?.length ?? 0;
      detailsDepth = Math.max(0, detailsDepth + opens - closes);
      if (opens === 0 && closes === 0) push("rendered", c.replace(/<[^>]*>/g, " "));
      return "";
    },
    code: drop,
    table: drop,
    th: renderedCell,
    td: renderedCell,
    hr: drop,
    paragraph: (c: string) => (push("prose", c), ""),
    heading: (c: string, meta?: { level?: number }) => (push("heading", c, meta?.level ?? 0), ""),
    listItem: (c: string) => {
      units.push({ kind: "bullet", text: "", level: 0, inDetails: detailsDepth > 0 });
      push("prose", c);
      return "";
    },
    strong: children,
    emphasis: children,
    strikethrough: children,
    blockquote: children,
    list: children,
  });
  return { units, hrefs };
}

const restore = (s: string) =>
  s.replace(CODE_SPAN, "`$1`").replace(/[\u0001-\u0004]/g, (ch) => (ch === LABEL_OPEN || ch === LABEL_CLOSE ? "" : "`"));

const wordCount = (s: string) =>
  s.replace(CODE_SPAN, "x").replace(/[\u0001-\u0004]/g, "").split(/\s+/).filter(Boolean).length;

/** The segmenter sees visible stand-ins for the markers, one character each, so offsets map back onto the marked text. An opening marker reads as an uppercase letter so a sentence can start with a code span. */
function sentences(text: string): string[] {
  const visible = text.replace(/[\u0001\u0003]/g, "A").replace(/[\u0002\u0004]/g, "a");
  return [...segmenter.segment(visible)].map(({ index, segment }) => text.slice(index, index + segment.length));
}

function sentenceFindings(sentence: string, pr: boolean, excuseLine = false): Finding[] {
  const out: Finding[] = [];
  const quote = restore(sentence).trim();
  const noCode = sentence.replace(CODE_SPAN, "x");
  const words = wordCount(sentence);
  if (words > MAX_WORDS) out.push({ quote, reason: `sentence has ${words} words; the limit is ${MAX_WORDS} (ASD-STE100)` });
  if (noCode.includes(";")) out.push({ quote, reason: "a semicolon joins clauses; split it into two sentences" });
  if (/:\s+\S/.test(excuseLine ? noCode.replace(NO_VISIBLE_CHANGE_HEAD, "") : noCode)) out.push({ quote, reason: "a colon joins clauses mid-sentence; split it into two sentences" });

  if (pr) {
    const plain = restore(sentence);
    if (BASELINE_COMMAND.test(plain) && PASS_WORD.test(plain)) {
      out.push({ quote, reason: "reports a baseline check as passing; CI already shows baseline checks; name only runs CI does not show" });
    }
  }

  const linkless = sentence.replace(LABEL, "");
  const visible = linkless.replace(/[\u0001\u0002]/g, "");
  const pathLine = PATH_LINE.exec(visible);
  if (pathLine) out.push({ quote: pathLine[0], reason: "bare path:line; link it as [`file`](https://github.com/<owner>/<repo>/blob/<sha>/<file>#L<n>)" });
  for (const m of linkless.matchAll(CODE_SPAN)) {
    if (CODE_PATH.test(m[1] ?? "")) out.push({ quote: `\`${m[1]}\``, reason: "backticked path outside a link label; put it in the label of a commit-sha link" });
  }
  return out;
}

function blobFindings(texts: string[], hrefs: string[]): Finding[] {
  const out: Finding[] = [];
  for (const source of [...hrefs, ...texts]) {
    for (const m of source.matchAll(GITHUB_BLOB)) {
      if (!SHA.test(m[1] ?? "")) out.push({ quote: m[0], reason: `blob link ref "${m[1]}" is not a commit sha (7-40 hex digits)` });
    }
  }
  return out;
}

function headingFindings(units: Unit[]): Finding[] {
  const titles = units.flatMap((u) => (u.kind === "heading" && u.level === 2 ? [restore(u.text)] : []));
  const allowed = new Set(PR_HEADINGS.map((h) => h.toLowerCase()));
  const present = new Set(titles.map((t) => t.toLowerCase()));
  const out: Finding[] = [];
  for (const name of REQUIRED_HEADINGS) {
    if (!present.has(name.toLowerCase())) out.push({ quote: `## ${name}`, reason: `PR body has no "## ${name}" heading` });
  }
  for (const t of titles) {
    if (!allowed.has(t.toLowerCase())) out.push({ quote: `## ${t}`, reason: `heading is not allowed; use one of ${PR_HEADINGS.join(", ")}` });
  }
  return out;
}

/** Counts each list item once, nested or not, because the parser flattens nesting. A loose item's text reaches `collect` as a paragraph, which is why bullets are their own unit. */
function sectionFindings(units: Unit[]): Finding[] {
  const counts = { why: 0, whatChanged: 0 };
  const seen = { why: false, whatChanged: false };
  let section: keyof typeof counts | null = null;
  for (const unit of units) {
    if (unit.kind === "heading" && unit.level <= 2) {
      const title = restore(unit.text).toLowerCase();
      section = title === "why" ? "why" : title === "what changed" ? "whatChanged" : null;
      if (section) seen[section] = true;
    } else if (section === "why" && unit.kind === "prose") counts.why += sentences(unit.text).length;
    else if (section === "whatChanged" && unit.kind === "bullet") counts.whatChanged++;
  }
  const out: Finding[] = [];
  const report = (key: keyof typeof counts, heading: string, noun: string) => {
    if (!seen[key] || (counts[key] >= 1 && counts[key] <= MAX_SECTION_ITEMS)) return;
    out.push({ quote: `## ${heading}`, reason: `section has ${counts[key]} ${noun}; the limit is 1-${MAX_SECTION_ITEMS}` });
  };
  report("why", "Why", "sentences");
  report("whatChanged", "What changed", "bullets");
  return out;
}

const BULLET_MARK = /^(?:[-*+]|\d+[.)])\s/;

/** `lines` holds the bullet's own text outside fences. `fences` holds each fenced block's inner lines. */
interface Bullet { first: string; lines: string[]; fences: string[][] }

/** `text` is everything in the section outside fences, bullets included. */
interface Section { seen: boolean; text: string; bullets: Bullet[] }

/** Top-level bullets of a level 1-2 section, read from the raw text because the parser flattens nesting. A bullet runs to the next top-level bullet or level 1-2 heading, so nested bullets, fenced code and a following block at column 0 belong to it. `seen` says whether the section heading exists. */
function topLevelBullets(markdown: string, title: string): Section {
  const bullets: Bullet[] = [];
  const text: string[] = [];
  let seen = false;
  let fence: string | null = null;
  let inSection = false;
  let bullet: Bullet | null = null;
  for (const line of markdown.split(/\r?\n/)) {
    const mark = /^\s*(`{3,}|~{3,})\s*(.*)$/.exec(line);
    if (fence !== null) {
      const closes = mark?.[1]?.startsWith(fence) && mark[2] === "";
      if (closes) fence = null;
      else bullet?.fences.at(-1)?.push(line);
      continue;
    }
    if (mark) {
      fence = mark[1] ?? null;
      bullet?.fences.push([]);
      continue;
    }
    const heading = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line);
    if (heading && (heading[1]?.length ?? 9) <= 2) {
      bullet = null;
      inSection = (heading[2] ?? "").toLowerCase() === title;
      seen ||= inSection;
      continue;
    }
    if (!inSection) continue;
    text.push(line);
    if (BULLET_MARK.test(line)) {
      bullet = { first: line.replace(BULLET_MARK, "").trim().slice(0, 60), lines: [], fences: [] };
      bullets.push(bullet);
    }
    bullet?.lines.push(line);
  }
  return { seen, text: text.join("\n"), bullets };
}

/** Each top-level bullet under `## What changed` needs a commit-pinned file link. */
function bulletLinkFindings(markdown: string): Finding[] {
  return topLevelBullets(markdown, "what changed")
    .bullets.filter((b) => !b.lines.some((line) => SHA_BLOB_LINK.test(line)))
    .map((b) => ({ quote: b.first, reason: "What changed bullet has no commit-pinned file link; add [`file`](https://github.com/<owner>/<repo>/blob/<sha>/<file>)" }));
}

const IMAGE = /!\[[^\]]*\]\([^)]*\)/;
const MEDIA_TAG = /<(?:img|video)\b/i;
const URL_ANYWHERE = /https?:\/\/[^\s)<>"'\]]+/gi;
const SOURCE_LINK = /^https?:\/\/(?:www\.)?github\.com\/[^/\s]+\/[^/\s]+\/(?:blob|tree)\//i;
const RAW_TRUE = /[?&]raw=true\b/;
const NOT_RUN = /^[*_]*not run\b(.*)$/is;
const NO_EVIDENCE =
  'Verification bullet shows no evidence; add an image, a fenced output or a link to the run, or start it with "Not run." and say why';

/** A link to source code is not evidence, but a blob link with `?raw=true` serves an image. */
function hasEvidence(b: Bullet): boolean {
  const text = b.lines.join("\n");
  return (
    b.fences.some((fence) => fence.some((line) => line.trim() !== "")) ||
    IMAGE.test(text) ||
    MEDIA_TAG.test(text) ||
    [...text.matchAll(URL_ANYWHERE)].some(([url]) => !SOURCE_LINK.test(url) || RAW_TRUE.test(url))
  );
}

const PICTURE_HOWTO = "with Projections (groundwork newman-mode, references/pr-picture.md) and put the image above the bullets";
export const PICTURE_MISSING =
  `What changed shows no diagram of how the changed parts relate; draw it ${PICTURE_HOWTO}. It is not a screenshot, so a change with no screen needs one too`;
const NO_PICTURE = /<!--\s*no picture:\s*([^\s-][^]*?)\s*-->/i;
const FETCH_FAILED = "projections could not be fetched";
/** Brackets in the path are matched in pairs because a route folder such as `(admin)` or `[id]` holds them and a markdown link ends at a lone one. */
const SHA_BLOB_FILE = /https?:\/\/github\.com\/([^/\s)]+\/[^/\s)]+)\/blob\/[0-9a-f]{7,40}\/((?:\([^\s()]*\)|\[[^\s[\]]*\]|[^\s()[\]<>"'`?#])+)/gi;

/** Commit-pinned files linked in `text`, once per repo and path, in order. */
function linkedFiles(text: string): string[] {
  const files = new Map([...text.matchAll(SHA_BLOB_FILE)].map(([, repo, path = ""]) => [`${repo}/${path}`, path]));
  return [...files.values()];
}

/** `## What changed` shows an image. A comment only an editor of the body sees excuses one changed file, or any number when the renderer could not be fetched. A Mermaid fence is not a picture, so every PR uses the same renderer. */
function pictureFindings(markdown: string): Finding[] {
  const { seen, text } = topLevelBullets(markdown, "what changed");
  if (!seen || IMAGE.test(text) || MEDIA_TAG.test(text)) return [];
  const quote = "## What changed";
  const excuse = NO_PICTURE.exec(text)?.[1];
  if (excuse === undefined) return [{ quote, reason: PICTURE_MISSING }];
  const count = linkedFiles(text).length;
  if (count <= 1 || excuse === FETCH_FAILED) return [];
  return [{ quote, reason: `the no-picture comment covers one changed file, and this section links ${count}; draw the diagram of how they relate ${PICTURE_HOWTO}` }];
}

/** An explicit gap starts with "Not run" and gives a reason in more words. */
function isGap(b: Bullet): boolean {
  const rest = NOT_RUN.exec(b.lines.join(" ").replace(BULLET_MARK, "").trim())?.[1];
  return rest !== undefined && /[\p{L}\p{N}]/u.test(rest);
}

/** Each top-level bullet under `## Verification` shows evidence or is an explicit gap. A missing heading is reported by headingFindings. */
function verificationFindings(markdown: string): Finding[] {
  const { seen, bullets } = topLevelBullets(markdown, "verification");
  if (!seen) return [];
  if (bullets.length === 0) return [{ quote: "## Verification", reason: "section has 0 bullets; it needs at least 1" }];
  const excused = linkedUiFile(markdown) !== undefined;
  return bullets.filter((b) => !hasEvidence(b) && !isGap(b) && !(excused && hasExcuse(b.lines))).map((b) => ({ quote: b.first, reason: NO_EVIDENCE }));
}

const UI_FILE = /\.(?:jspf?|[tj]sx|vue|svelte|astro|html?|s?css|sass|less|erb|ejs|hbs|twig|cshtml|templ|blade\.php)$/i;
const UI_TEST_FILE = /\.(?:test|spec|stories)\.[^/]+$/i;
const RAW_BLOB = /github\.com\/[^\s)]+\/blob\/[^\s)]*[?&]raw=true\b/i;

const STYLE_FILE = /\.(?:css|scss|sass|less|styl)$|(?:^|\/)(?:styles|theme)\//i;
const ATTACHMENT = /github\.com\/user-attachments\//i;
const NO_VISIBLE_CHANGE_HEAD = /^\s*no visible change:/i;
const NO_VISIBLE_CHANGE_LINE = /^(?:[-*]\s+)?no visible change:(.*)$/i;
const MIN_EXCUSE_WORDS = 4;

/** A `No visible change: <reason>` line starts a line, with an optional dash or star, and gives a reason of at least 4 words. */
function hasExcuse(lines: string[]): boolean {
  return lines.some((line) => {
    const reason = NO_VISIBLE_CHANGE_LINE.exec(line)?.[1] ?? "";
    return reason.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length >= MIN_EXCUSE_WORDS;
  });
}

function linkedUiFile(markdown: string): string | undefined {
  return linkedFiles(topLevelBullets(markdown, "what changed").text).find((f) => UI_FILE.test(f) && !UI_TEST_FILE.test(f));
}

const SCREEN_MISSING = (file: string) => `What changed links the UI file ${file} and Verification does not show the screen; attach a before and after screenshot or a video with gh --attach, because text output or a run link is not enough`;
const EXCUSE_HOWTO = 'If nothing on screen changed, add a Verification line "No visible change: <reason>" with a reason of at least 4 words.';

/** A changed screen is shown in `## Verification`, because text output can't show a reviewer how it looks. A `No visible change` line is the honest exit for a UI file with nothing to show, unless a style file is linked or the section also shows the screen. The rule sees only the body, so a stylesheet changed in the diff but not linked is not seen. */
function uiEvidenceFindings(markdown: string): Finding[] {
  const { text, bullets } = topLevelBullets(markdown, "verification");
  const file = linkedUiFile(markdown);
  if (file === undefined || bullets.every(isGap)) return [];
  const shown = IMAGE.test(text) || MEDIA_TAG.test(text) || RAW_BLOB.test(text) || ATTACHMENT.test(text);
  const excused = hasExcuse(text.split("\n"));
  const quote = "## Verification";
  if (excused && shown) return [{ quote, reason: `What changed links the UI file ${file} and Verification holds both an image or video and a "No visible change" line. A body cannot show the screen and claim there is nothing to show. Remove one of the two.` }];
  if (shown) return [];
  const style = linkedFiles(topLevelBullets(markdown, "what changed").text).find((f) => STYLE_FILE.test(f));
  if (excused && style === undefined) return [];
  const refusal = excused ? ` That line is refused here because What changed links the style file ${style}, and a style change is visible.` : "";
  return [{ quote, reason: `${SCREEN_MISSING(file)}. ${EXCUSE_HOWTO}${refusal}` }];
}

/** Counts what a reader sees on the open page, so fenced code, images, link URLs and `<details>` content are free. A code span counts as one word. */
function wordCapFindings(units: Unit[]): Finding[] {
  const words = units.reduce((sum, u) => (u.inDetails ? sum : sum + wordCount(u.text)), 0);
  return words > MAX_PR_WORDS ? [{ quote: "PR body", reason: `body has ${words} words; the limit is ${MAX_PR_WORDS}` }] : [];
}

/** Parse failures and a missing Bun.markdown return no findings, so a hook that calls this fails open. */
export function checkProse(markdown: string, opts: ProseOptions): Finding[] {
  let parsed: ReturnType<typeof collect>;
  try {
    parsed = collect(markdown);
  } catch {
    return [];
  }
  if (!parsed) return [];
  const findings: Finding[] = [];
  let title = "";
  for (const unit of parsed.units) {
    if (unit.kind === "heading" && unit.level <= 2) title = restore(unit.text).toLowerCase();
    if (unit.kind !== "prose") continue;
    sentences(unit.text).forEach((sentence, i) => findings.push(...sentenceFindings(sentence, opts.pr, opts.pr && i === 0 && title === "verification")));
  }
  findings.push(...blobFindings(parsed.units.filter((u) => u.kind === "prose").map((u) => restore(u.text)), parsed.hrefs));
  if (opts.pr) findings.push(...headingFindings(parsed.units), ...sectionFindings(parsed.units), ...bulletLinkFindings(markdown), ...pictureFindings(markdown), ...verificationFindings(markdown), ...uiEvidenceFindings(markdown), ...wordCapFindings(parsed.units));

  const seen = new Set<string>();
  return findings.filter((f) => {
    const key = `${f.quote}\u0000${f.reason}`;
    return seen.has(key) ? false : (seen.add(key), true);
  });
}

export function formatFindings(findings: Finding[]): string[] {
  return findings.map((f) => `- "${f.quote}" — ${f.reason}`);
}
