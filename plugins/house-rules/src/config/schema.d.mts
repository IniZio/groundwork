import type { RuleOptions } from "../engine/types.js";
export type RuleId =
  | "commit-message"
  | "comment-density"
  | "artifact-structure"
  | "type-escape-hatches"
  | "no-module-mocking"
  | "code-smells"
  | "effect"
  | "require-safety-comment-for-type-assertion"
  | "require-readable-spacing"
  | "silent-early-return-in-test"
  | "pr-body"
  | "branch-name";
export type RuleAlias = "stray-artifacts";
export type Severity = "off" | "warn" | "error";
export type Preset = "handbook" | "conventional" | "subject-only" | "scoped";

export const RULE_IDS: readonly [
  "commit-message",
  "comment-density",
  "artifact-structure",
  "type-escape-hatches",
  "no-module-mocking",
  "code-smells",
  "effect",
  "require-safety-comment-for-type-assertion",
  "require-readable-spacing",
  "silent-early-return-in-test",
  "pr-body",
  "branch-name",
];
export const RULE_ALIASES: { readonly "stray-artifacts": "artifact-structure" };
export const SEVERITIES: readonly ["error"];
export const WARN_SEVERITIES: readonly ["off", "warn"];
export const OPT_IN_SEVERITIES: readonly ["off", "error"];
export const RULE_SEVERITIES: {
  readonly "commit-message": readonly ["off", "error"];
  readonly "comment-density": readonly ["error"];
  readonly "artifact-structure": readonly ["error"];
  readonly "type-escape-hatches": readonly ["off", "warn"];
  readonly "no-module-mocking": readonly ["off", "warn"];
  readonly "code-smells": readonly ["off", "warn"];
  readonly "effect": readonly ["off", "warn"];
  readonly "require-safety-comment-for-type-assertion": readonly ["off", "warn"];
  readonly "require-readable-spacing": readonly ["off", "warn"];
  readonly "silent-early-return-in-test": readonly ["off", "warn"];
  readonly "pr-body": readonly ["off", "error"];
  readonly "branch-name": readonly ["off", "error"];
};
export const PRESETS: readonly ["handbook", "conventional", "subject-only", "scoped"];
export const RULE_OPTION_KEYS: {
  readonly "commit-message": readonly ["preset"];
  readonly "comment-density": readonly [];
  readonly "artifact-structure": readonly ["govern", "types", "forbidden"];
  readonly "type-escape-hatches": readonly ["allowInTypeGuards"];
  readonly "no-module-mocking": readonly [];
  readonly "code-smells": readonly [];
  readonly "effect": readonly [];
  readonly "require-safety-comment-for-type-assertion": readonly [];
  readonly "require-readable-spacing": readonly [];
  readonly "silent-early-return-in-test": readonly [];
  readonly "pr-body": readonly ["commentMarkers"];
  readonly "branch-name": readonly [];
};
export type Tier = "product" | "working" | "ephemeral";
export const TIERS: readonly ["product", "working", "ephemeral"];
export const TYPE_KEYS: readonly [
  "tier",
  "generates",
  "description",
  "instruction",
  "template",
  "frontmatter",
  "headings",
  "headingsWhen",
];
export const FORBIDDEN_KEYS: readonly ["pattern", "redirect"];

export interface HeadingsWhen {
  property: string;
  in: string[];
  headings: string[];
}

export interface ManifestType {
  tier: Tier;
  generates: string;
  description?: string;
  instruction?: string;
  template?: string | null;
  frontmatter?: Record<string, unknown>;
  headings?: string[];
  headingsWhen?: HeadingsWhen[];
}

export interface ManifestForbidden {
  pattern: string;
  redirect: string;
}

export interface ManifestOptions {
  govern?: string[];
  types?: { [typeId: string]: ManifestType };
  forbidden?: ManifestForbidden[];
}
export const TOP_LEVEL_KEYS: readonly ["$schema", "rules"];

export class ConfigError extends Error {
  constructor(path: string, problem: string, allowed: readonly string[]);
  path: string;
  file?: string;
  allowed: readonly string[];
}

/** A `.house-rules.json` rule value as written: a severity string, `[severity]`, or `[severity, options]`. */
export type RawRuleValue = Severity | [Severity] | [Severity, RuleOptions];

/** `.house-rules.json` as it passes `house-rules.schema.json`, before parseConfig normalises it. */
export interface RawConfig {
  $schema?: string;
  rules?: { [id in RuleId | RuleAlias]?: RawRuleValue };
}

export interface ParsedRule {
  severity: Severity;
  options: RuleOptions;
}

export interface ParsedConfig {
  rules: { [id in RuleId | RuleAlias]?: ParsedRule };
}

export function parseConfig(text: string): ParsedConfig;
