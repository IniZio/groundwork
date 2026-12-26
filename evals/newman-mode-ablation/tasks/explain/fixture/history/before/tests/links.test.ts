import { describe, expect, test } from "bun:test";
import { ConflictError, ValidationError, createLink, resolveLink, validateSlug, validateTarget } from "../src/links";
import { LinkStore } from "../src/store";
import { tmpStorePath } from "./helpers";

const opts = { slugLength: 6 };

describe("validateTarget", () => {
  test("accepts http and https and normalises", () => {
    expect(validateTarget("https://example.com")).toBe("https://example.com/");
    expect(validateTarget("http://example.com/a?b=1")).toBe("http://example.com/a?b=1");
  });

  test("rejects anything that is not http(s)", () => {
    for (const target of ["javascript:alert(1)", "data:text/html,hi", "file:///etc/passwd", "ftp://example.com/x"]) {
      expect(() => validateTarget(target)).toThrow("http or https");
    }
  });

  test("rejects empty, non-string and unparseable targets", () => {
    for (const target of ["", "   ", undefined, 42, "not a url"]) {
      expect(() => validateTarget(target)).toThrow(ValidationError);
    }
  });

  test("rejects very long targets", () => {
    expect(() => validateTarget("https://example.com/" + "a".repeat(2048))).toThrow("longer than");
  });
});

describe("validateSlug", () => {
  test("accepts lowercase letters, digits and dashes", () => {
    expect(validateSlug("docs-2026")).toBe("docs-2026");
  });

  test("rejects bad shapes and reserved words", () => {
    for (const slug of ["ab", "Docs", "-abc", "a b c", "a".repeat(33), 7, "api", "health"]) {
      expect(() => validateSlug(slug)).toThrow(ValidationError);
    }
  });
});

describe("createLink", () => {
  test("generates a slug of the configured length", () => {
    const store = LinkStore.open(tmpStorePath());
    const link = createLink(store, { target: "https://example.com/x" }, { ...opts, slugLength: 9 });
    expect(link.slug).toMatch(/^[a-z0-9]{9}$/);
    expect(link.hits).toBe(0);
    expect(store.get(link.slug)?.target).toBe("https://example.com/x");
  });

  test("uses a custom slug", () => {
    const store = LinkStore.open(tmpStorePath());
    expect(createLink(store, { target: "https://example.com/x", slug: "docs" }, opts).slug).toBe("docs");
  });

  test("refuses a slug that is taken", () => {
    const store = LinkStore.open(tmpStorePath());
    createLink(store, { target: "https://example.com/x", slug: "docs" }, opts);
    expect(() => createLink(store, { target: "https://example.com/y", slug: "docs" }, opts)).toThrow(ConflictError);
  });

  test("rejects an invalid target", () => {
    const store = LinkStore.open(tmpStorePath());
    expect(() => createLink(store, { target: "javascript:alert(1)" }, opts)).toThrow(ValidationError);
    expect(store.count()).toBe(0);
  });
});

describe("resolveLink", () => {
  test("returns the link and counts a hit", () => {
    const store = LinkStore.open(tmpStorePath());
    createLink(store, { target: "https://example.com/x", slug: "docs" }, opts);
    expect(resolveLink(store, "docs")?.target).toBe("https://example.com/x");
    expect(store.get("docs")?.hits).toBe(1);
  });

  test("returns undefined for an unknown slug", () => {
    expect(resolveLink(LinkStore.open(tmpStorePath()), "nope")).toBeUndefined();
  });
});
