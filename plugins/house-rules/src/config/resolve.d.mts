import type { Preset, RuleId, Severity } from './schema.mjs'
import type { PresetSource } from './detect.mjs'
import type { RuleOptions } from '../engine/types.js'

export type Source = 'explicit' | PresetSource

export interface ResolvedConfig {
  file: string | null
  rules: {
    'commit-message': {
      severity: Severity
      options: { preset: Preset }
      sources: { severity: Source; preset: Source }
    }
    'comment-density': {
      severity: Severity
      options: Record<string, never>
      sources: { severity: Source }
    }
    'artifact-structure': {
      severity: Severity
      options: ManifestOptions
      sources: { severity: Source }
    }
    'type-escape-hatches': {
      severity: Severity
      options: { allowInTypeGuards?: boolean }
      sources: { severity: Source }
    }
    'no-module-mocking': {
      severity: Severity
      options: Record<string, never>
      sources: { severity: Source }
    }
    'code-smells': {
      severity: Severity
      options: Record<string, never>
      sources: { severity: Source }
    }
    effect: {
      severity: Severity
      options: Record<string, never>
      sources: { severity: Source }
    }
    'require-safety-comment-for-type-assertion': {
      severity: Severity
      options: Record<string, never>
      sources: { severity: Source }
    }
    'require-readable-spacing': {
      severity: Severity
      options: Record<string, never>
      sources: { severity: Source }
    }
    'silent-early-return-in-test': {
      severity: Severity
      options: Record<string, never>
      sources: { severity: Source }
    }
    'pr-body': {
      severity: Severity
      options: { commentMarkers: readonly string[] }
      sources: { severity: Source }
    }
    'branch-name': {
      severity: Severity
      options: Record<string, never>
      sources: { severity: Source }
    }
  }
}

export interface ManifestType {
  tier: 'product' | 'working' | 'ephemeral'
  generates: string
  description?: string
  instruction?: string
  template?: string | null
  frontmatter?: Record<string, unknown>
  headings?: string[]
  headingsWhen?: { property: string; in: string[]; headings: string[] }[]
}

export interface ManifestOptions {
  govern?: string[]
  types?: Record<string, ManifestType>
  forbidden?: { pattern: string; redirect: string }[]
}

export declare const DEFAULT_SEVERITY: 'error'

export declare function resolveConfig(repoRoot: string): ResolvedConfig
export declare function resolveConfigText(repoRoot: string, text: string | null): ResolvedConfig
/** Options configured for `ruleId`; `{}` for an id the config does not know. */
export declare function optionsFor(resolved: ResolvedConfig, ruleId: string): RuleOptions
export declare function pointer(resolved: ResolvedConfig, ruleId: RuleId, key: string): string
