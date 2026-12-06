import { describe, it, expect } from "bun:test";
import {
  ConfigError,
  PRESETS,
  RULE_IDS,
  RULE_OPTION_KEYS,
  RULE_SEVERITIES,
  SEVERITIES,
  TIERS,
  TOP_LEVEL_KEYS,
  TYPE_KEYS,
  FORBIDDEN_KEYS,
  parseConfig,
} from "../../src/config/schema.mjs";

type Allowed = string[];

function allowedText(allowed: Allowed): string {
  return allowed.length === 0 ? "no options" : allowed.join(", ");
}

function capture(text: string): any {
  expect(() => parseConfig(text)).toThrow();
  try {
    parseConfig(text);
  } catch (err) {
    return err;
  }
  throw new Error("parseConfig did not throw");
}

function expectConfigError(
  text: string,
  path: string,
  allowed: Allowed,
  ...substrings: string[]
): void {
  const err = capture(text);
  expect(err instanceof ConfigError).toBe(true);
  expect(err.path).toBe(path);
  expect(err.allowed).toEqual(allowed);
  if (path !== "") expect(err.message).toContain(path);
  for (const a of allowed) expect(err.message).toContain(a);
  expect(err.message).toContain(`allowed: ${allowedText(allowed)}`);
  for (const s of substrings) expect(err.message).toContain(s);
}

const SEV = ["error"];
const SHAPE = ["severity string", "[severity]", "[severity, options]"];
const CD = 'rules["comment-density"]';
const CM = 'rules["commit-message"]';
const SA = 'rules["artifact-structure"]';
const WARN_IDS = ["type-escape-hatches", "no-module-mocking", "code-smells"] as const;

describe("warn-only rule ids", () => {
  it("accepts off, warn, and array forms", () => {
    for (const id of WARN_IDS) {
      for (const v of ['"off"', '"warn"', '["warn"]', '["off",{}]']) {
        const out = parseConfig(`{"rules":{"${id}":${v}}}`);
        const sev = v.includes("off") ? "off" : "warn";
        expect(out.rules[id]).toEqual({ severity: sev, options: {} });
      }
    }
  });

  it("rejects error severity", () => {
    for (const id of WARN_IDS) {
      const err = capture(`{"rules":{"${id}":"error"}}`);
      expect(err.path).toBe(`rules["${id}"]`);
      expect(err.message).toContain("invalid severity; allowed: off, warn");
      const arr = capture(`{"rules":{"${id}":["error"]}}`);
      expect(arr.path).toBe(`rules["${id}"][0]`);
      expect(arr.message).toContain("invalid severity; allowed: off, warn");
    }
  });

  it("rejects unknown options", () => {
    for (const id of WARN_IDS) {
      expectConfigError(
        `{"rules":{"${id}":["warn",{"foo":1}]}}`,
        `rules["${id}"][1].foo`,
        id === "type-escape-hatches" ? ["allowInTypeGuards"] : [],
        "unknown option",
      );
    }
  });

  it("includes ids in RULE_IDS", () => {
    for (const id of WARN_IDS) expect(RULE_IDS).toContain(id);
  });

  it("still accepts error on the original rules", () => {
    for (const id of (["commit-message", "comment-density", "artifact-structure"] as const)) {
      expect(parseConfig(`{"rules":{"${id}":"error"}}`).rules[id]?.severity).toBe("error");
    }
  });

  it("hints warn for a top-level new id", () => {
    for (const id of WARN_IDS) {
      const err = capture(`{"${id}":{}}`);
      expect(err.path).toBe(id);
      expect(err.message).toContain("warn");
    }
  });
});

describe("type-escape-hatches allowInTypeGuards option", () => {
  it("accepts boolean true and false", () => {
    for (const b of [true, false]) {
      const out = parseConfig(`{"rules":{"type-escape-hatches":["warn",{"allowInTypeGuards":${b}}]}}`);
      expect(out.rules["type-escape-hatches"]).toEqual({
        severity: "warn",
        options: { allowInTypeGuards: b },
      });
    }
  });

  it("rejects non-boolean values at the option path", () => {
    for (const v of ['"yes"', "1"]) {
      const err = capture(`{"rules":{"type-escape-hatches":["warn",{"allowInTypeGuards":${v}}]}}`);
      expect(err instanceof ConfigError).toBe(true);
      expect(err.path).toBe('rules["type-escape-hatches"][1].allowInTypeGuards');
    }
  });

  it("still rejects an unknown key beside it", () => {
    expectConfigError(
      '{"rules":{"type-escape-hatches":["warn",{"allowInTypeGuards":true,"foo":1}]}}',
      'rules["type-escape-hatches"][1].foo',
      ["allowInTypeGuards"],
      "unknown option",
    );
  });
});

describe("silent-early-return-in-test rule id", () => {
  it("accepts off, warn, and array forms", () => {
    for (const v of ['"off"', '"warn"', '["warn"]', '["off",{}]']) {
      const out = parseConfig(`{"rules":{"silent-early-return-in-test":${v}}}`);
      const sev = v.includes("off") ? "off" : "warn";
      expect(out.rules["silent-early-return-in-test"]).toEqual({ severity: sev, options: {} });
    }
  });

  it("rejects error severity", () => {
    const err = capture('{"rules":{"silent-early-return-in-test":"error"}}');
    expect(err.path).toBe('rules["silent-early-return-in-test"]');
    expect(err.message).toContain("invalid severity; allowed: off, warn");
    const arr = capture('{"rules":{"silent-early-return-in-test":["error"]}}');
    expect(arr.path).toBe('rules["silent-early-return-in-test"][0]');
    expect(arr.message).toContain("invalid severity; allowed: off, warn");
  });

  it("rejects options", () => {
    expectConfigError(
      '{"rules":{"silent-early-return-in-test":["warn",{"x":1}]}}',
      'rules["silent-early-return-in-test"][1].x',
      [],
      "unknown option",
    );
  });

  it("is included in RULE_IDS", () => {
    expect(RULE_IDS).toContain("silent-early-return-in-test");
  });
});

describe("effect rule id", () => {
  it("accepts off, warn, and array forms", () => {
    for (const v of ['"off"', '"warn"', '["warn"]', '["off",{}]']) {
      const out = parseConfig(`{"rules":{"effect":${v}}}`);
      const sev = v.includes("off") ? "off" : "warn";
      expect(out.rules["effect"]).toEqual({ severity: sev, options: {} });
    }
  });

  it("rejects error severity", () => {
    const err = capture('{"rules":{"effect":"error"}}');
    expect(err.path).toBe('rules["effect"]');
    expect(err.message).toContain("invalid severity; allowed: off, warn");
    const arr = capture('{"rules":{"effect":["error"]}}');
    expect(arr.path).toBe('rules["effect"][0]');
    expect(arr.message).toContain("invalid severity; allowed: off, warn");
  });

  it("rejects options", () => {
    expectConfigError(
      '{"rules":{"effect":["warn",{"x":1}]}}',
      'rules["effect"][1].x',
      [],
      "unknown option",
    );
  });

  it("is included in RULE_IDS", () => {
    expect(RULE_IDS).toContain("effect");
  });
});

describe("require-safety-comment-for-type-assertion rule id", () => {
  it("accepts off, warn, and array forms", () => {
    for (const v of ['"off"', '"warn"', '["warn"]', '["off",{}]']) {
      const out = parseConfig(`{"rules":{"require-safety-comment-for-type-assertion":${v}}}`);
      const sev = v.includes("off") ? "off" : "warn";
      expect(out.rules["require-safety-comment-for-type-assertion"]).toEqual({ severity: sev, options: {} });
    }
  });

  it("rejects error severity", () => {
    const err = capture('{"rules":{"require-safety-comment-for-type-assertion":"error"}}');
    expect(err.path).toBe('rules["require-safety-comment-for-type-assertion"]');
    expect(err.message).toContain("invalid severity; allowed: off, warn");
    const arr = capture('{"rules":{"require-safety-comment-for-type-assertion":["error"]}}');
    expect(arr.path).toBe('rules["require-safety-comment-for-type-assertion"][0]');
    expect(arr.message).toContain("invalid severity; allowed: off, warn");
  });

  it("rejects options", () => {
    expectConfigError(
      '{"rules":{"require-safety-comment-for-type-assertion":["warn",{"x":1}]}}',
      'rules["require-safety-comment-for-type-assertion"][1].x',
      [],
      "unknown option",
    );
  });

  it("is included in RULE_IDS", () => {
    expect(RULE_IDS).toContain("require-safety-comment-for-type-assertion");
  });
});

describe("require-readable-spacing rule id", () => {
  it("accepts off, warn, and array forms", () => {
    for (const v of ['"off"', '"warn"', '["warn"]', '["off",{}]']) {
      const out = parseConfig(`{"rules":{"require-readable-spacing":${v}}}`);
      const sev = v.includes("off") ? "off" : "warn";
      expect(out.rules["require-readable-spacing"]).toEqual({ severity: sev, options: {} });
    }
  });

  it("rejects error severity", () => {
    const err = capture('{"rules":{"require-readable-spacing":"error"}}');
    expect(err.path).toBe('rules["require-readable-spacing"]');
    expect(err.message).toContain("invalid severity; allowed: off, warn");
    const arr = capture('{"rules":{"require-readable-spacing":["error"]}}');
    expect(arr.path).toBe('rules["require-readable-spacing"][0]');
    expect(arr.message).toContain("invalid severity; allowed: off, warn");
  });

  it("rejects options", () => {
    expectConfigError(
      '{"rules":{"require-readable-spacing":["warn",{"x":1}]}}',
      'rules["require-readable-spacing"][1].x',
      [],
      "unknown option",
    );
  });

  it("is included in RULE_IDS", () => {
    expect(RULE_IDS).toContain("require-readable-spacing");
  });
});

describe("parseConfig valid input", () => {
  it("normalizes the full shape", () => {
    const text = JSON.stringify({
      $schema: "https://x",
      rules: {
        "commit-message": ["error", { preset: "conventional" }],
        "comment-density": "error",
        "artifact-structure": "error",
      },
    });
    expect(parseConfig(text)).toEqual({
      rules: {
        "commit-message": { severity: "error", options: { preset: "conventional" } },
        "comment-density": { severity: "error", options: {} },
        "artifact-structure": { severity: "error", options: {} },
      },
    });
  });

  it("leaves absent rules absent", () => {
    const out = parseConfig('{"rules":{"comment-density":"error"}}');
    expect(out).toEqual({
      rules: { "comment-density": { severity: "error", options: {} } },
    });
  });

  it("accepts the single-element array form", () => {
    expect(parseConfig('{"rules":{"artifact-structure":["error"]}}')).toEqual({
      rules: { "artifact-structure": { severity: "error", options: {} } },
    });
  });

  it("accepts the old stray-artifacts id as an alias key", () => {
    expect(parseConfig('{"rules":{"stray-artifacts":"error"}}')).toEqual({
      rules: { "stray-artifacts": { severity: "error", options: {} } },
    });
  });

  it("accepts the new artifact-structure id alone", () => {
    expect(parseConfig('{"rules":{"artifact-structure":"error"}}')).toEqual({
      rules: { "artifact-structure": { severity: "error", options: {} } },
    });
  });

  it("accepts both alias and canonical keys at parse level", () => {
    const out = parseConfig('{"rules":{"stray-artifacts":"error","artifact-structure":"error"}}');
    expect(Object.keys(out.rules).sort()).toEqual(["artifact-structure", "stray-artifacts"]);
  });

  it("accepts an empty object", () => {
    expect(parseConfig("{}")).toEqual({ rules: {} });
  });

  it("accepts every preset", () => {
    for (const preset of PRESETS) {
      const out = parseConfig(`{"rules":{"commit-message":["error",{"preset":"${preset}"}]}}`);
      expect(out.rules["commit-message"]).toEqual({ severity: "error", options: { preset } });
    }
  });
});

describe("parseConfig invalid input", () => {
  it("rejects invalid JSON", () => {
    expectConfigError("{not json", "", ["valid JSON"], "invalid JSON");
  });

  it("rejects a non-object root", () => {
    expectConfigError("[]", "", ["object"]);
    expectConfigError("null", "", ["object"]);
  });

  it("rejects an unknown top-level key", () => {
    expectConfigError('{"foo":1}', "foo", ["$schema", "rules"], "unknown key");
  });

  it("rejects a non-string $schema", () => {
    expectConfigError('{"$schema":1}', "$schema", ["string"]);
  });

  it("rejects non-object rules", () => {
    expectConfigError('{"rules":[]}', "rules", ["object"]);
  });

  it("rejects the old flat shape with a migration hint", () => {
    expectConfigError(
      '{"commit-message":{"preset":"handbook"}}',
      "commit-message",
      ["$schema", "rules"],
      '{"rules":{"commit-message":["error",{"preset":"handbook"}]}}',
    );
  });

  it("rejects an unknown rule", () => {
    expectConfigError('{"rules":{"foo":"error"}}', 'rules["foo"]', [...RULE_IDS], "unknown rule");
  });

  it("rejects a bad value shape", () => {
    for (const v of ["1", "[]", '["error",{},1]']) {
      expectConfigError(`{"rules":{"artifact-structure":${v}}}`, SA, SHAPE);
    }
  });

  it("rejects a bad severity string", () => {
    expectConfigError('{"rules":{"artifact-structure":"fatal"}}', SA, SEV);
  });

  it("rejects off and warn severities for every error-only rule", () => {
    for (const rule of [CD, SA]) {
      for (const sev of ["off", "warn"]) {
        const err = capture(`{"rules":{${JSON.stringify(rule.slice(7, -2))}:"${sev}"}}`);
        expect(err.path).toBe(rule);
        expect(err.message).toContain("invalid severity; allowed: error");
        const arr = capture(`{"rules":{${JSON.stringify(rule.slice(7, -2))}:["${sev}"]}}`);
        expect(arr.path).toBe(`${rule}[0]`);
        expect(arr.message).toContain("invalid severity; allowed: error");
      }
    }
    const off = capture('{"rules":{"artifact-structure":"off"}}');
    expect(off.path).toBe(SA);
    expect(off.message).toContain("allowed: error");
  });

  it("rejects a bad severity in array form", () => {
    expectConfigError('{"rules":{"comment-density":["loud"]}}', `${CD}[0]`, SEV);
  });

  it("restricts commit-message severity to off or error", () => {
    expectConfigError('{"rules":{"commit-message":"warn"}}', CM, ["off", "error"]);
    expectConfigError('{"rules":{"commit-message":["warn"]}}', `${CM}[0]`, ["off", "error"]);
    expect(parseConfig('{"rules":{"commit-message":"off"}}').rules["commit-message"]?.severity).toBe("off");
  });

  it("rejects non-object options", () => {
    expectConfigError('{"rules":{"comment-density":["error","x"]}}', `${CD}[1]`, ["object"]);
  });

  it("rejects unknown options", () => {
    expectConfigError(
      '{"rules":{"comment-density":["error",{"foo":1}]}}',
      `${CD}[1].foo`,
      [],
      "unknown option",
    );
    expectConfigError('{"rules":{"artifact-structure":["error",{"x":1}]}}', `${SA}[1].x`, [
      "govern",
      "types",
      "forbidden",
    ]);
  });

  it("rejects a bad preset", () => {
    expectConfigError(
      '{"rules":{"commit-message":["error",{"preset":"angular"}]}}',
      `${CM}[1].preset`,
      [...PRESETS],
    );
  });

  it("rejects max_per_100 as an unknown option", () => {
    for (const v of ["5", "0", "100", "101", "5.5", '"5"']) {
      const err = capture(`{"rules":{"comment-density":["error",{"max_per_100":${v}}]}}`);
      expect(err.path).toBe(`${CD}[1].max_per_100`);
      expect(err.allowed).toEqual([]);
      expect(err.message).toContain("unknown option; allowed: no options");
    }
  });

  it("never mentions env vars or bypasses in messages", () => {
    const samples = [
      "{not json",
      "[]",
      '{"foo":1}',
      '{"$schema":1}',
      '{"rules":[]}',
      '{"commit-message":{"preset":"handbook"}}',
      '{"rules":{"foo":"error"}}',
      '{"rules":{"artifact-structure":1}}',
      '{"rules":{"artifact-structure":"fatal"}}',
      '{"rules":{"comment-density":["loud"]}}',
      '{"rules":{"commit-message":"warn"}}',
      '{"rules":{"comment-density":["error","x"]}}',
      '{"rules":{"comment-density":["error",{"foo":1}]}}',
      '{"rules":{"commit-message":["error",{"preset":"angular"}]}}',
      '{"rules":{"comment-density":["error",{"max_per_100":101}]}}',
    ];
    for (const s of samples) {
      const err = capture(s);
      expect(err.message).not.toMatch(/env|HOUSE_RULES_|kill.?switch|bypass/i);
    }
  });
});

describe("exported constants", () => {
  it("pins exact values", () => {
    expect(RULE_IDS).toEqual([
      "commit-message",
      "comment-density",
      "artifact-structure",
      ...WARN_IDS,
      "effect",
      "require-safety-comment-for-type-assertion",
      "require-readable-spacing",
      "silent-early-return-in-test",
      "pr-body",
      "branch-name",
    ]);
    expect(SEVERITIES).toEqual(["error"]);
    expect(RULE_SEVERITIES).toEqual({
      "commit-message": ["off", "error"],
      "comment-density": ["error"],
      "artifact-structure": ["error"],
      "type-escape-hatches": ["off", "warn"],
      "no-module-mocking": ["off", "warn"],
      "code-smells": ["off", "warn"],
      "effect": ["off", "warn"],
      "require-safety-comment-for-type-assertion": ["off", "warn"],
      "require-readable-spacing": ["off", "warn"],
      "silent-early-return-in-test": ["off", "warn"],
      "pr-body": ["off", "error"],
      "branch-name": ["off", "error"],
    });
    expect(PRESETS).toEqual(["handbook", "conventional", "subject-only", "scoped"]);
    expect(RULE_OPTION_KEYS).toEqual({
      "commit-message": ["preset"],
      "comment-density": [],
      "artifact-structure": ["govern", "types", "forbidden"],
      "type-escape-hatches": ["allowInTypeGuards"],
      "no-module-mocking": [],
      "code-smells": [],
      "effect": [],
      "require-safety-comment-for-type-assertion": [],
      "require-readable-spacing": [],
      "silent-early-return-in-test": [],
      "pr-body": ["commentMarkers"],
      "branch-name": [],
    });
    expect(TIERS).toEqual(["product", "working", "ephemeral"]);
    expect(TYPE_KEYS).toEqual([
      "tier",
      "generates",
      "description",
      "instruction",
      "template",
      "frontmatter",
      "headings",
      "headingsWhen",
    ]);
    expect(FORBIDDEN_KEYS).toEqual(["pattern", "redirect"]);
    expect(TOP_LEVEL_KEYS).toEqual(["$schema", "rules"]);
  });
});

const fullType: any = {
  tier: "working",
  generates: "{dir}/research/{name:kebab}.md",
  description: "Research note",
  instruction: "Write findings",
  template: "# {title}\n",
  frontmatter: { type: "object", properties: { title: { type: "string" } } },
  headings: ["Summary", "Sources"],
  headingsWhen: [{ property: "status", in: ["done", "closed"], headings: ["Outcome"] }],
};
const manifest: any = {
  govern: ["docs/**"],
  types: { research: fullType, plain: { tier: "product", generates: "docs/{name}.md" } },
  forbidden: [{ pattern: "**/scratch/**", redirect: "docs/{slug}.md" }],
};
const withOpts = (id: string, opts: unknown) =>
  JSON.stringify({ rules: { [id]: ["error", opts] } });

describe("AC1 artifact-structure manifest options", () => {
  for (const id of ["artifact-structure", "stray-artifacts"]) {
    it(`AC1: accepts ["error",{govern,types,forbidden}] with every type key (${id})`, () => {
      expect(TYPE_KEYS.every((k: string) => k in fullType)).toBe(true);
      const out: any = parseConfig(withOpts(id, manifest));
      expect(out.rules[id]).toEqual({ severity: "error", options: manifest });
    });

    it(`AC1: unknown type key throws ConfigError with exact path (${id})`, () => {
      const bad = { types: { research: { ...fullType, bogus: 1 } } };
      const err = capture(withOpts(id, bad));
      expect(err instanceof ConfigError).toBe(true);
      expect(err.path).toBe(`rules["${id}"][1].types.research.bogus`);
      expect(err.allowed).toEqual([...TYPE_KEYS]);
    });
  }

  it('AC1: unknown type key path is exactly rules["artifact-structure"][1].types.research.bogus', () => {
    const err = capture(withOpts("artifact-structure", { types: { research: { ...fullType, bogus: 1 } } }));
    expect(err.path).toBe('rules["artifact-structure"][1].types.research.bogus');
  });

  it("AC1: forbidden entry unknown key throws with path", () => {
    const err = capture(
      withOpts("artifact-structure", { forbidden: [{ pattern: "a", redirect: "b", bogus: 1 }] }),
    );
    expect(err instanceof ConfigError).toBe(true);
    expect(err.path).toBe(`${SA}[1].forbidden[0].bogus`);
    expect(err.allowed).toEqual([...FORBIDDEN_KEYS]);
  });

  it("AC1: forbidden entry missing redirect throws", () => {
    const err = capture(withOpts("artifact-structure", { forbidden: [{ pattern: "a" }] }));
    expect(err.path).toBe(`${SA}[1].forbidden[0].redirect`);
  });

  it("AC1: rejects a bad tier", () => {
    const err = capture(withOpts("artifact-structure", { types: { r: { tier: "x", generates: "a" } } }));
    expect(err.path).toBe(`${SA}[1].types.r.tier`);
    expect(err.allowed).toEqual([...TIERS]);
  });

  it("AC1: rejects headings that is not an array", () => {
    const err = capture(
      withOpts("artifact-structure", { types: { r: { tier: "product", generates: "a", headings: "H" } } }),
    );
    expect(err.path).toBe(`${SA}[1].types.r.headings`);
    expect(err.allowed).toEqual(["string[]"]);
  });

  describe("headingsWhen", () => {
    const base = { tier: "product", generates: "a" };
    const entry = { property: "status", in: ["done"], headings: ["Outcome"] };
    const withWhen = (headingsWhen: unknown) =>
      withOpts("artifact-structure", { types: { r: { ...base, headingsWhen } } });
    const P = `${SA}[1].types.r.headingsWhen`;

    it("accepts a valid headingsWhen and keeps it unchanged", () => {
      const out: any = parseConfig(withWhen([entry]));
      expect(out.rules["artifact-structure"].options.types.r.headingsWhen).toEqual([entry]);
    });

    it("rejects headingsWhen that is not an array", () => {
      const err = capture(withWhen("status"));
      expect(err.path).toBe(P);
      expect(err.message).toBe(`${P}: must be an array; allowed: array`);
    });

    it("rejects an entry that is not an object", () => {
      const err = capture(withWhen(["x"]));
      expect(err.path).toBe(`${P}[0]`);
      expect(err.message).toBe(`${P}[0]: must be an object; allowed: object`);
    });

    it("rejects an entry missing property", () => {
      const err = capture(withWhen([{ in: ["done"], headings: ["Outcome"] }]));
      expect(err.path).toBe(`${P}[0].property`);
      expect(err.message).toBe(`${P}[0].property: required; allowed: string`);
    });

    it("rejects an entry with an empty property", () => {
      const err = capture(withWhen([{ ...entry, property: "" }]));
      expect(err.path).toBe(`${P}[0].property`);
      expect(err.message).toBe(`${P}[0].property: must be a non-empty string; allowed: string`);
    });

    it("rejects an entry where in is not an array", () => {
      const err = capture(withWhen([{ ...entry, in: "done" }]));
      expect(err.path).toBe(`${P}[0].in`);
      expect(err.message).toBe(`${P}[0].in: must be a non-empty array of strings; allowed: string[]`);
    });

    it("rejects an entry with empty headings", () => {
      const err = capture(withWhen([{ ...entry, headings: [] }]));
      expect(err.path).toBe(`${P}[0].headings`);
      expect(err.message).toBe(`${P}[0].headings: must be a non-empty array of strings; allowed: string[]`);
    });

    it("rejects an entry whose headings contain a non-string", () => {
      const err = capture(withWhen([entry, { ...entry, headings: ["Outcome", 3] }]));
      expect(err.path).toBe(`${P}[1].headings`);
      expect(err.message).toBe(`${P}[1].headings: must be a non-empty array of strings; allowed: string[]`);
    });

    it("rejects an unknown key inside an entry", () => {
      const err = capture(withWhen([{ ...entry, bogus: 1 }]));
      expect(err.path).toBe(`${P}[0].bogus`);
      expect(err.allowed).toEqual(["property", "in", "headings"]);
      expect(err.message).toBe(`${P}[0].bogus: unknown key; allowed: property, in, headings`);
    });
  });

  it("AC1: rejects a type missing generates", () => {
    const err = capture(withOpts("artifact-structure", { types: { r: { tier: "product" } } }));
    expect(err.path).toBe(`${SA}[1].types.r.generates`);
    expect(err.message).toContain("required");
  });

  it("AC1: rejects a type missing tier", () => {
    const err = capture(withOpts("artifact-structure", { types: { r: { generates: "a" } } }));
    expect(err.path).toBe(`${SA}[1].types.r.tier`);
  });
});

describe("AC2 legacy shapes keep options empty", () => {
  for (const id of ["artifact-structure", "stray-artifacts"]) {
    for (const v of ['"error"', '["error"]', '["error",{}]']) {
      it(`AC2: ${id} ${v} parses with options {} and no types key`, () => {
        const rule = (parseConfig(`{"rules":{"${id}":${v}}}`) as any).rules[id];
        expect(rule).toEqual({ severity: "error", options: {} });
        expect(Object.hasOwn(rule.options, "types")).toBe(false);
      });
    }
  }
});
