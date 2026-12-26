import { describe, expect, test } from "bun:test";
import {
  ConflictError,
  ValidationError,
  createLink,
  isExpired,
  parseCreateInput,
  purgeExpired,
  resolveLink,
  validateSlug,
} from "../src/links";
import { LinkStore } from "../src/store";
import { tmpStorePath } from "./helpers";

const opts = { slugLength: 6, defaultTtlDays: 0 };

describe("parseCreateInput", () => {
  test("returns the normalised fields", () => {
    expect(parseCreateInput({ target: "https://example.com", slug: "docs", ttlDays: 7 })).toEqual({
      target: "https://example.com/",
      slug: "docs",
      ttlDays: 7,
    });
    expect(parseCreateInput({ target: "http://example.com/a?b=1" })).toEqual({ target: "http://example.com/a?b=1" });
  });

  test("rejects empty, non-string and unparseable targets", () => {
    for (const target of ["", "   ", undefined, 42, "not a url"]) {
      expect(() => parseCreateInput({ target })).toThrow(ValidationError);
    }
  });

  test("rejects very long targets", () => {
    expect(() => parseCreateInput({ target: "https://example.com/" + "a".repeat(2048) })).toThrow("longer than");
  });

  test("rejects bad slugs and ttls", () => {
    expect(() => parseCreateInput({ target: "https://example.com/x", slug: "api" })).toThrow(ValidationError);
    for (const ttlDays of [-1, 1.5, 3651, "7"]) {
      expect(() => parseCreateInput({ target: "https://example.com/x", ttlDays })).toThrow(ValidationError);
    }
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
});

describe("expiry", () => {
  const now = new Date("2026-03-01T00:00:00.000Z");

  test("links never expire when the ttl is 0", () => {
    const store = LinkStore.open(tmpStorePath());
    expect(createLink(store, { target: "https://example.com/x" }, { ...opts, now }).expiresAt).toBeNull();
    expect(createLink(store, { target: "https://example.com/x", ttlDays: 0 }, { ...opts, defaultTtlDays: 9, now }).expiresAt).toBeNull();
  });

  test("ttlDays sets expiresAt from the creation time", () => {
    const store = LinkStore.open(tmpStorePath());
    const link = createLink(store, { target: "https://example.com/x", ttlDays: 2 }, { ...opts, now });
    expect(link.expiresAt).toBe("2026-03-03T00:00:00.000Z");
  });

  test("the configured default applies when ttlDays is omitted", () => {
    const store = LinkStore.open(tmpStorePath());
    const link = createLink(store, { target: "https://example.com/x" }, { ...opts, defaultTtlDays: 10, now });
    expect(link.expiresAt).toBe("2026-03-11T00:00:00.000Z");
  });

  test("isExpired compares against the given time", () => {
    const store = LinkStore.open(tmpStorePath());
    const link = createLink(store, { target: "https://example.com/x", ttlDays: 1 }, { ...opts, now });
    expect(isExpired(link, new Date("2026-03-01T23:59:59.000Z"))).toBe(false);
    expect(isExpired(link, new Date("2026-03-02T00:00:00.000Z"))).toBe(true);
  });
});

describe("resolveLink", () => {
  test("returns the link and counts a hit", () => {
    const store = LinkStore.open(tmpStorePath());
    createLink(store, { target: "https://example.com/x", slug: "docs" }, opts);
    const result = resolveLink(store, "docs");
    expect(result.status).toBe("found");
    expect(store.get("docs")?.hits).toBe(1);
  });

  test("reports unknown slugs as missing", () => {
    expect(resolveLink(LinkStore.open(tmpStorePath()), "nope")).toEqual({ status: "missing" });
  });

  test("reports expired links without counting a hit", () => {
    const store = LinkStore.open(tmpStorePath());
    createLink(store, { target: "https://example.com/x", slug: "old", ttlDays: 1 }, { ...opts, now: new Date("2026-01-01T00:00:00.000Z") });
    expect(resolveLink(store, "old", new Date("2026-02-01T00:00:00.000Z")).status).toBe("expired");
    expect(store.get("old")?.hits).toBe(0);
  });
});

describe("purgeExpired", () => {
  test("removes only the links that have expired", () => {
    const store = LinkStore.open(tmpStorePath());
    const created = new Date("2026-01-01T00:00:00.000Z");
    createLink(store, { target: "https://example.com/a", slug: "short", ttlDays: 1 }, { ...opts, now: created });
    createLink(store, { target: "https://example.com/b", slug: "long", ttlDays: 90 }, { ...opts, now: created });
    createLink(store, { target: "https://example.com/c", slug: "forever" }, { ...opts, now: created });
    expect(purgeExpired(store, new Date("2026-01-10T00:00:00.000Z"))).toBe(1);
    expect(store.all().map((link) => link.slug).sort()).toEqual(["forever", "long"]);
  });
});
