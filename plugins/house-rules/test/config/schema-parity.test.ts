import { describe, it, expect } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Ajv2020 } from "ajv/dist/2020.js";
import {
  ConfigError,
  PRESETS,
  RULE_ALIASES,
  RULE_IDS,
  RULE_OPTION_KEYS,
  RULE_SEVERITIES,
  TOP_LEVEL_KEYS,
  parseConfig,
} from "../../src/config/schema.mjs";

const schemaPath = join(import.meta.dir, "..", "..", "house-rules.schema.json");
const schema: any = JSON.parse(readFileSync(schemaPath, "utf8"));
const validate = new Ajv2020().compile(schema);

const sorted = (xs: readonly string[]) => [...xs].sort();
const ruleNodes: Record<string, any> = schema.properties.rules.properties;

function optionsNode(id: string): any {
  return ruleNodes[id].oneOf[1].prefixItems[1];
}

describe("schema constants parity", () => {
  it("top-level keys match TOP_LEVEL_KEYS", () => {
    expect(sorted(Object.keys(schema.properties))).toEqual(sorted(TOP_LEVEL_KEYS));
  });

  it("rule ids match RULE_IDS", () => {
    const aliases = Object.keys(RULE_ALIASES);
    expect(sorted(Object.keys(ruleNodes))).toEqual(sorted([...RULE_IDS, ...aliases]));
  });

  it("aliases point at canonical ids and mirror the canonical node", () => {
    expect(Object.keys(RULE_ALIASES).length).toBeGreaterThan(0);
    for (const [alias, canon] of Object.entries(RULE_ALIASES)) {
      expect(RULE_IDS).toContain(canon);
      expect(RULE_IDS).not.toContain(alias);
      expect(ruleNodes[alias]).toEqual(ruleNodes[canon]);
    }
  });

  it("additionalProperties is false at root and rules", () => {
    expect(schema.additionalProperties).toBe(false);
    expect(schema.properties.rules.additionalProperties).toBe(false);
  });

  it("walker visits every rule", () => {
    let visited = 0;
    for (const id of RULE_IDS) {
      expect(ruleNodes[id]).toBeDefined();
      expect(optionsNode(id)).toBeDefined();
      visited++;
    }
    expect(visited).toBe(RULE_IDS.length);
    expect(visited).toBeGreaterThan(0);
  });

  for (const id of RULE_IDS) {
    describe(id, () => {
      it("severity enums match RULE_SEVERITIES", () => {
        const expected = sorted(RULE_SEVERITIES[id]);
        expect(sorted(ruleNodes[id].oneOf[0].enum)).toEqual(expected);
        expect(sorted(ruleNodes[id].oneOf[1].prefixItems[0].enum)).toEqual(expected);
      });

      it("options object is closed with keys matching RULE_OPTION_KEYS", () => {
        const node = optionsNode(id);
        expect(node.additionalProperties).toBe(false);
        expect(sorted(Object.keys(node.properties))).toEqual(sorted(RULE_OPTION_KEYS[id]));
      });
    });
  }

  it("preset enum matches PRESETS", () => {
    const preset = optionsNode("commit-message").properties.preset;
    expect(preset.type).toBe("string");
    expect(sorted(preset.enum)).toEqual(sorted(PRESETS));
  });
});

const goodType = { tier: "working", generates: "{dir}/research/{name:kebab}.md", headings: ["A"] };

const validWhen = { property: "status", in: ["done"], headings: ["Outcome"] };
const badWhen = {
  "entry missing property": [{ in: ["done"], headings: ["Outcome"] }],
  "entry in is not an array": [{ ...validWhen, in: "done" }],
  "entry headings is empty": [{ ...validWhen, headings: [] }],
  "entry headings has a non-string": [{ ...validWhen, headings: [1] }],
  "entry has an unknown key": [{ ...validWhen, extra: 1 }],
  "is not an array": validWhen,
} satisfies Record<string, unknown>;
const badWhenErrors = {
  "entry missing property": ["/headingsWhen/0", "required"],
  "entry in is not an array": ["/headingsWhen/0/in", "type"],
  "entry headings is empty": ["/headingsWhen/0/headings", "minItems"],
  "entry headings has a non-string": ["/headingsWhen/0/headings/0", "type"],
  "entry has an unknown key": ["/headingsWhen/0", "additionalProperties"],
  "is not an array": ["/headingsWhen", "type"],
} satisfies Record<keyof typeof badWhen, [string, string]>;

function manifestFixtures(): [string, unknown, boolean][] {
  const out: [string, unknown, boolean][] = [];
  for (const id of ["artifact-structure", "stray-artifacts"]) {
    const mk = (opts: unknown) => ({ rules: { [id]: ["error", opts] } });
    out.push(
      [`${id} valid manifest`, mk({
        govern: ["docs/**"],
        types: { research: { ...goodType, description: "d", instruction: "i", template: null, frontmatter: {} } },
        forbidden: [{ pattern: "**/scratch/**", redirect: "docs/{slug}.md" }],
      }), true],
      [`${id} unknown type key`, mk({ types: { research: { ...goodType, bogus: 1 } } }), false],
      [`${id} bad tier`, mk({ types: { research: { ...goodType, tier: "x" } } }), false],
      [`${id} type missing generates`, mk({ types: { research: { tier: "product" } } }), false],
      [`${id} headings not array`, mk({ types: { research: { ...goodType, headings: "A" } } }), false],
      [`${id} headingsWhen valid entry`, mk({ types: { research: { ...goodType, headingsWhen: [validWhen] } } }), true],
      ...Object.entries(badWhen).map(([k, v]): [string, unknown, boolean] => [`${id} headingsWhen ${k}`, mk({ types: { research: { ...goodType, headingsWhen: v } } }), false]),
      [`${id} forbidden missing redirect`, mk({ forbidden: [{ pattern: "a" }] }), false],
      [`${id} forbidden unknown key`, mk({ forbidden: [{ pattern: "a", redirect: "b", x: 1 }] }), false],
      [`${id} manifest unknown option`, mk({ types: {}, bogus: 1 }), false],
    );
  }
  return out;
}

function warnOnlyFixtures(): [string, unknown, boolean][] {
  const out: [string, unknown, boolean][] = [];
  for (const id of ["type-escape-hatches", "no-module-mocking", "code-smells", "effect", "require-safety-comment-for-type-assertion", "require-readable-spacing", "silent-early-return-in-test"]) {
    const mk = (v: unknown) => ({ rules: { [id]: v } });
    out.push(
      [`${id} warn`, mk("warn"), true],
      [`${id} off`, mk("off"), true],
      [`${id} [warn]`, mk(["warn"]), true],
      [`${id} [off, {}]`, mk(["off", {}]), true],
      [`${id} error`, mk("error"), false],
      [`${id} fatal`, mk("fatal"), false],
      [`${id} [warn, {x:1}]`, mk(["warn", { x: 1 }]), false],
    );
  }
  return out;
}

const fixtures: [string, unknown, boolean][] = [
  ["empty object", {}, true],
  ...warnOnlyFixtures(),
  ["$schema string", { $schema: "x" }, true],
  ["empty rules", { rules: {} }, true],
  ["comment-density error string", { rules: { "comment-density": "error" } }, true],
  ["artifact-structure error string", { rules: { "artifact-structure": "error" } }, true],
  ["stray-artifacts alias error string", { rules: { "stray-artifacts": "error" } }, true],
  ["stray-artifacts alias [error, {}]", { rules: { "stray-artifacts": ["error", {}] } }, true],
  ["stray-artifacts alias warn", { rules: { "stray-artifacts": "warn" } }, false],
  ["stray-artifacts alias unknown option", { rules: { "stray-artifacts": ["error", { x: 1 }] } }, false],
  ["commit-message error string", { rules: { "commit-message": "error" } }, true],
  ["comment-density [error]", { rules: { "comment-density": ["error"] } }, true],
  ["artifact-structure [error]", { rules: { "artifact-structure": ["error"] } }, true],
  ["commit-message [error]", { rules: { "commit-message": ["error"] } }, true],
  ["preset handbook", { rules: { "commit-message": ["error", { preset: "handbook" }] } }, true],
  ["preset conventional", { rules: { "commit-message": ["error", { preset: "conventional" }] } }, true],
  ["preset subject-only", { rules: { "commit-message": ["error", { preset: "subject-only" }] } }, true],
  ["preset scoped", { rules: { "commit-message": ["error", { preset: "scoped" }] } }, true],
  ["comment-density empty options", { rules: { "comment-density": ["error", {}] } }, true],
  ["artifact-structure empty options", { rules: { "artifact-structure": ["error", {}] } }, true],
  ["comment-density warn", { rules: { "comment-density": "warn" } }, false],
  ["comment-density off", { rules: { "comment-density": "off" } }, false],
  ["comment-density [warn]", { rules: { "comment-density": ["warn"] } }, false],
  ["artifact-structure warn", { rules: { "artifact-structure": "warn" } }, false],
  ["artifact-structure off", { rules: { "artifact-structure": "off" } }, false],
  ["artifact-structure [warn, {}]", { rules: { "artifact-structure": ["warn", {}] } }, false],
  ["comment-density max_per_100", { rules: { "comment-density": ["error", { max_per_100: 5 }] } }, false],
  ["comment-density max_per_100 empty-ish", { rules: { "comment-density": ["error", { max_per_100: 0 }] } }, false],
  ["unknown top-level key", { extra: 1 }, false],
  ["unknown rule", { rules: { nope: "warn" } }, false],
  ["comment-density preset option", { rules: { "comment-density": ["error", { preset: "handbook" }] } }, false],
  ["artifact-structure unknown option", { rules: { "artifact-structure": ["error", { x: 1 }] } }, false],
  ...manifestFixtures(),
  ["type-escape-hatches allowInTypeGuards true", { rules: { "type-escape-hatches": ["warn", { allowInTypeGuards: true }] } }, true],
  ["type-escape-hatches allowInTypeGuards false", { rules: { "type-escape-hatches": ["off", { allowInTypeGuards: false }] } }, true],
  ["type-escape-hatches allowInTypeGuards string", { rules: { "type-escape-hatches": ["warn", { allowInTypeGuards: "yes" }] } }, false],
  ["type-escape-hatches allowInTypeGuards number", { rules: { "type-escape-hatches": ["warn", { allowInTypeGuards: 1 }] } }, false],
  ["type-escape-hatches allowInTypeGuards plus unknown", { rules: { "type-escape-hatches": ["warn", { allowInTypeGuards: true, x: 1 }] } }, false],
  ["require-readable-spacing allowInTypeGuards", { rules: { "require-readable-spacing": ["warn", { allowInTypeGuards: true }] } }, false],
  ["bad severity fatal", { rules: { "comment-density": "fatal" } }, false],
  ["commit-message warn", { rules: { "commit-message": "warn" } }, false],
  ["commit-message off", { rules: { "commit-message": "off" } }, true],
  ["commit-message [warn]", { rules: { "commit-message": ["warn"] } }, false],
  ["bad preset", { rules: { "commit-message": ["error", { preset: "bogus" }] } }, false],
  ["empty tuple", { rules: { "comment-density": [] } }, false],
  ["three-element tuple", { rules: { "comment-density": ["error", {}, {}] } }, false],
  ["tuple string options", { rules: { "comment-density": ["error", "x"] } }, false],
  ["tuple null options", { rules: { "comment-density": ["error", null] } }, false],
  ["old shape preset object", { "commit-message": { preset: "handbook" } }, false],
  ["$schema number", { $schema: 1 }, false],
  ["rules as array", { rules: [] }, false],
  ["root as array", [], false],
];

describe("headingsWhen schema errors", () => {
  for (const id of ["artifact-structure", "stray-artifacts"]) {
    for (const [label, value] of Object.entries(badWhen)) {
      it(`${id}: headingsWhen ${label} is reported at the right path`, () => {
        const cfg = { rules: { [id]: ["error", { types: { research: { ...goodType, headingsWhen: value } } }] } };
        expect(validate(cfg)).toBe(false);
        const base = `/rules/${id}/1/types/research`;
        const [path, keyword] = badWhenErrors[label as keyof typeof badWhen];
        const hit = (validate.errors ?? []).some((e) => e.instancePath === base + path && e.keyword === keyword);
        expect(hit).toBe(true);
      });
    }
  }
});

describe("ajv and parseConfig agree", () => {
  it("has enough fixtures", () => {
    expect(fixtures.length).toBeGreaterThanOrEqual(15);
  });

  it.each(fixtures)("%s", (_label, value, expected) => {
    const ajvValid = validate(value);
    let parseOk = true;
    try {
      parseConfig(JSON.stringify(value));
    } catch (err) {
      expect(err).toBeInstanceOf(ConfigError);
      parseOk = false;
    }
    expect(ajvValid).toBe(expected);
    expect(parseOk).toBe(expected);
  });
});
