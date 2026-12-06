/** Pure branch-name checks. The PreToolUse hook src/hooks/branch-guard.ts finds the names in a Bash command and calls these. */

const EXEMPT_PREFIX = "hotfix/";

/** True for a new branch name that has a "/" and is not hotfix/<issue>. */
export function hasSlashViolation(name: string): boolean {
  return name.includes("/") && !name.startsWith(EXEMPT_PREFIX);
}

/** The dash-only name to use instead: the first segment is dropped and the rest joined with dashes. */
export function dashName(name: string): string {
  const parts = name.split("/").filter((p) => p !== "");
  const rest = parts.length > 1 ? parts.slice(1) : parts;
  return rest.join("-");
}

export function denyReason(name: string): string {
  const fix = dashName(name);
  return [
    `house-rules branch-name: branch "${name}" has a "/" in it, but Oursky branch names use dashes only (hotfix/<issue> is the one exception).`,
    `Use "${fix}" instead (for an existing branch: git branch -m ${fix}), and do not reuse Linear's suggested branch name.`,
  ].join(" ");
}
