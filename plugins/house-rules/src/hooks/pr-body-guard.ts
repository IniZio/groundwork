/**
 * PreToolUse Bash hook: denies `gh pr create`, `gh pr edit` and a `gh api` PR write when the body
 * breaks the prose rules, in a repo whose .house-rules.json turns on the pr-body rule.
 */

import { readFileSync } from "node:fs";
import type { Node } from "./lib/tree-sitter.js";
import { getParser } from "./lib/tree-sitter-loader.js";
import { readHookInput, type HookInput } from "./lib/hook-input.js";
import { findPrBodies, findPrComments, type BodyRef, type PrComment } from "./lib/gh-pr-body.js";
import { literal } from "./lib/shell-calls.js";
import { commentMarkers, prBodyEnabled } from "./lib/pr-body-enabled.js";
import { checkProse, formatFindings, markdownAvailable, NO_MARKDOWN_NOTICE, type MarkdownHost } from "../../rules/pr-body/prose.js";
import type { HookResult } from "./commit-guard.js";

const allow = (): HookResult => ({ stdout: "", stderr: "", exit: 0 });

/** null when an unquoted heredoc holds an expansion, because the body is not known until the shell runs. */
function heredocText(heredoc: Node): string | null {
  const redirect = heredoc.parent;
  const start = redirect?.namedChildren.find((c: Node | null) => c?.type === "heredoc_start")?.text ?? "";
  if (!/['"\\]/.test(start) && heredoc.namedChildren.some((c: Node | null) => c?.type !== "heredoc_content")) return null;
  return redirect?.text.startsWith("<<-") ? heredoc.text.replace(/^\t+/gm, "") : heredoc.text;
}

function payloadBody(payload: string): string | null {
  try {
    const body = (JSON.parse(payload) as { body?: unknown } | null)?.body;
    return body === undefined || body === null ? null : String(body);
  } catch {
    return null;
  }
}

function bodyText(ref: BodyRef): string | null {
  if (ref.kind === "file" || ref.kind === "json-file") {
    try {
      const text = readFileSync(ref.path, "utf8");
      return ref.kind === "file" ? text : payloadBody(text);
    } catch {
      return null;
    }
  }
  if (ref.kind === "json-stdin") {
    const payload = heredocText(ref.heredoc);
    return payload === null ? null : payloadBody(payload);
  }
  const heredoc = ref.kind === "stdin" ? ref.heredoc : ref.value.descendantsOfType("heredoc_body")[0];
  if (heredoc) return heredocText(heredoc);
  if (ref.kind === "stdin" || literal(ref.value) === null) return null;
  const q = ref.text[0];
  if (ref.text.length >= 2 && (q === `"` || q === "'") && ref.text.endsWith(q)) return ref.text.slice(1, -1);
  return ref.text;
}

function denyReason(findings: ReturnType<typeof checkProse>): string {
  return [
    "house-rules: this PR body breaks the pr-body prose rules:",
    ...formatFindings(findings),
    "Fix: split each long sentence into short ones with one fact each, replace `;` and mid-sentence `:` with a full stop, link files with a commit-sha URL, keep Why to 1-3 sentences and What changed to 1-3 bullets, keep the body within 200 words by moving proof into a <details> block, and link a commit-sha file URL in every What changed bullet (a fenced pseudo-code block and a diff link may follow it), open What changed with a diagram of how the changed parts relate drawn by Projections, show evidence in every Verification bullet (an image, a fenced output or a link to the run), attach a screenshot or a video there with `gh --attach` when a UI file changed, and use only the headings Why, What changed, Verification and Blast Radius (Why, What changed and Verification are required).",
  ].join("\n");
}

const COMMENT_REASON =
  "house-rules: a top-level PR comment is denied because proof and updates belong in the PR body. Edit the PR body with `gh pr edit <n> --body-file <file>`.";

const FILE_HINT =
  " If this comment's body comes from stdin or from a file the same command writes, the hook cannot read it. Write the body to a file in an earlier call, then pass it with `-F body=@<file>` or `--body-file <file>`.";

const escapeRegExp = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The literal start of an inline or heredoc body whose tail holds an expansion, such as the head sha in `"<!-- m sha=$SHA -->"`. */
function literalPrefix(ref: BodyRef): string | null {
  const known = bodyText(ref);
  if (known !== null) return known;
  if (ref.kind === "inline") return ref.text.replace(/^["']/, "").split(/[$`]/)[0] ?? "";
  const heredoc = ref.kind === "stdin" ? ref.heredoc : null;
  return heredoc ? heredoc.text.split(/[$`]/)[0] ?? "" : null;
}

/** Whether every body the comment was given starts with `<!-- <marker>` for an allowed marker. Only that start is checked, so an expansion after it is fine. */
function unreadableBody(comment: PrComment): boolean {
  return commentMarkers(comment.cwd).length > 0 && (comment.bodies.length === 0 || comment.bodies.some((ref) => literalPrefix(ref) === null));
}

function markedComment(comment: PrComment): boolean {
  const markers = commentMarkers(comment.cwd);
  if (markers.length === 0 || comment.bodies.length === 0) return false;
  const opener = new RegExp(`^\\s*<!--\\s*(?:${markers.map(escapeRegExp).join("|")})(?=\\s|-->)`);
  return comment.bodies.every((ref) => {
    const text = literalPrefix(ref);
    return text !== null && opener.test(text);
  });
}

interface PreToolUseOutput { hookEventName: string; permissionDecision?: "deny"; permissionDecisionReason?: string; additionalContext?: string }

const reply = (hookSpecificOutput: PreToolUseOutput): HookResult => ({ stdout: JSON.stringify({ hookSpecificOutput }) + "\n", stderr: "", exit: 0 });

/** `host` is a seam so a test can present a bun without Bun.markdown. */
export async function check(inp: HookInput, host: MarkdownHost = globalThis): Promise<HookResult> {
  try {
    const command = inp.tool_input?.command;
    if (inp.tool_name !== "Bash" || command === undefined || !/\bgh\b/.test(command) || !/\b(?:pr|api)\b/.test(command)) return allow();
    const parser = await getParser("bash");
    if (!parser.ok) return allow();
    const tree = parser.parser.parse(command);
    if (!tree) return allow();

    const cwd = inp.cwd ?? process.cwd();
    const parse = (source: string) => parser.parser.parse(source);
    let skipped = false;
    for (const ref of findPrBodies(tree.rootNode, command, cwd, parse)) {
      if (!prBodyEnabled(ref.cwd)) continue;
      const text = bodyText(ref);
      if (text === null) continue;
      if (!markdownAvailable(host)) {
        skipped = true;
        continue;
      }
      const findings = checkProse(text, { pr: true });
      if (findings.length === 0) continue;
      return reply({ hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: denyReason(findings) });
    }
    const refused = findPrComments(tree.rootNode, command, cwd, parse).find((c) => prBodyEnabled(c.cwd) && !markedComment(c));
    if (refused) {
      const reason = unreadableBody(refused) ? COMMENT_REASON + FILE_HINT : COMMENT_REASON;
      return reply({ hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: reason });
    }
    return skipped ? reply({ hookEventName: "PreToolUse", additionalContext: NO_MARKDOWN_NOTICE }) : allow();
  } catch {
    return allow();
  }
}

if (import.meta.main) {
  const r = await check(readHookInput(await Bun.stdin.text()));
  process.stdout.write(r.stdout);
  process.exit(r.exit);
}
