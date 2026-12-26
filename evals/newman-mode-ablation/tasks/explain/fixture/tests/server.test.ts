import { describe, expect, test } from "bun:test";
import type { Config } from "../src/config";
import { createLink } from "../src/links";
import { handle } from "../src/server";
import { LinkStore } from "../src/store";
import { tmpStorePath } from "./helpers";

function context(overrides: Partial<Config> = {}) {
  const config: Config = {
    storePath: tmpStorePath(),
    port: 0,
    slugLength: 6,
    redirectStatus: 301,
    defaultTtlDays: 0,
    ...overrides,
  };
  return { store: LinkStore.open(config.storePath), config };
}

function post(body: unknown): Request {
  return new Request("http://hop.test/api/links", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

const request = (path: string, method = "GET") => new Request("http://hop.test" + path, { method });

describe("api", () => {
  test("health reports the link count", async () => {
    const ctx = context();
    await handle(post({ target: "https://example.com/x" }), ctx);
    const res = await handle(request("/health"), ctx);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, links: 1 });
  });

  test("creates a link and lists it", async () => {
    const ctx = context();
    const res = await handle(post({ target: "https://example.com/x", slug: "docs" }), ctx);
    expect(res.status).toBe(201);
    const link = await res.json();
    expect(link.slug).toBe("docs");
    expect(link.target).toBe("https://example.com/x");
    const list = await (await handle(request("/api/links"), ctx)).json();
    expect(list.links.map((l: { slug: string }) => l.slug)).toEqual(["docs"]);
  });

  test("a taken slug is a 409", async () => {
    const ctx = context();
    await handle(post({ target: "https://example.com/x", slug: "docs" }), ctx);
    const res = await handle(post({ target: "https://example.com/y", slug: "docs" }), ctx);
    expect(res.status).toBe(409);
  });

  test("rejects invalid slugs and bodies with 400", async () => {
    const ctx = context();
    expect((await handle(post({ target: "https://example.com/x", slug: "api" }), ctx)).status).toBe(400);
    expect((await handle(post("[1, 2]"), ctx)).status).toBe(400);
    expect((await handle(post("{ nope"), ctx)).status).toBe(400);
    expect((await handle(post({}), ctx)).status).toBe(400);
  });

  test("shows and deletes a link", async () => {
    const ctx = context();
    await handle(post({ target: "https://example.com/x", slug: "docs" }), ctx);
    expect((await handle(request("/api/links/docs"), ctx)).status).toBe(200);
    expect((await handle(request("/api/links/docs", "DELETE"), ctx)).status).toBe(204);
    expect((await handle(request("/api/links/docs"), ctx)).status).toBe(404);
    expect((await handle(request("/api/links/docs", "DELETE"), ctx)).status).toBe(404);
  });

  test("unsupported methods get 405 with an allow header", async () => {
    const ctx = context();
    const res = await handle(request("/api/links", "PUT"), ctx);
    expect(res.status).toBe(405);
    expect(res.headers.get("allow")).toBe("GET, POST");
    expect((await handle(request("/api/links/docs", "POST"), ctx)).headers.get("allow")).toBe("GET, DELETE");
    expect((await handle(request("/health", "POST"), ctx)).status).toBe(405);
  });

  test("ttlDays gives the link an expiry", async () => {
    const ctx = context();
    const link = await (await handle(post({ target: "https://example.com/x", ttlDays: 3 }), ctx)).json();
    expect(Date.parse(link.expiresAt) - Date.parse(link.createdAt)).toBe(3 * 86_400_000);
    const forever = await (await handle(post({ target: "https://example.com/y" }), ctx)).json();
    expect(forever.expiresAt).toBeNull();
    expect((await handle(post({ target: "https://example.com/z", ttlDays: "soon" }), ctx)).status).toBe(400);
  });

  test("unknown api paths are 404", async () => {
    expect((await handle(request("/api/nope"), context())).status).toBe(404);
  });
});

describe("redirect", () => {
  test("redirects GET and HEAD and counts hits", async () => {
    const ctx = context();
    await handle(post({ target: "https://example.com/x", slug: "docs" }), ctx);
    const res = await handle(request("/docs"), ctx);
    expect(res.status).toBe(301);
    expect(res.headers.get("location")).toBe("https://example.com/x");
    expect((await handle(request("/docs", "HEAD"), ctx)).status).toBe(301);
    expect(ctx.store.get("docs")?.hits).toBe(2);
  });

  test("honours REDIRECT_STATUS", async () => {
    const ctx = context({ redirectStatus: 302 });
    await handle(post({ target: "https://example.com/x", slug: "docs" }), ctx);
    expect((await handle(request("/docs"), ctx)).status).toBe(302);
  });

  test("expired links answer 410 and stay in the api", async () => {
    const ctx = context();
    createLink(
      ctx.store,
      { target: "https://example.com/x", slug: "old", ttlDays: 1 },
      { slugLength: 6, defaultTtlDays: 0, now: new Date("2026-01-01T00:00:00.000Z") },
    );
    const res = await handle(request("/old"), ctx);
    expect(res.status).toBe(410);
    expect(res.headers.get("location")).toBeNull();
    expect(ctx.store.get("old")?.hits).toBe(0);
    expect((await handle(request("/api/links/old"), ctx)).status).toBe(200);
  });

  test("unknown slugs and deeper paths are 404", async () => {
    const ctx = context();
    expect((await handle(request("/nope"), ctx)).status).toBe(404);
    expect((await handle(request("/a/b"), ctx)).status).toBe(404);
    expect((await handle(request("/"), ctx)).status).toBe(404);
  });

  test("other methods on a slug are 404", async () => {
    const ctx = context();
    await handle(post({ target: "https://example.com/x", slug: "docs" }), ctx);
    expect((await handle(request("/docs", "POST"), ctx)).status).toBe(404);
  });
});
