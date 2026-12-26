import type { Config } from "./config";
import { ConflictError, ValidationError, createLink, resolveLink } from "./links";
import type { LinkStore } from "./store";

export interface Context {
  store: LinkStore;
  config: Config;
}

function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

function notFound(): Response {
  return json(404, { error: "not found" });
}

function methodNotAllowed(allow: string): Response {
  return json(405, { error: "method not allowed" }, { allow });
}

export async function handle(req: Request, ctx: Context): Promise<Response> {
  const path = new URL(req.url).pathname;

  if (path === "/health") {
    if (req.method !== "GET") return methodNotAllowed("GET");
    return json(200, { ok: true, links: ctx.store.count() });
  }

  if (path === "/api/links") {
    if (req.method === "GET") {
      return json(200, { links: ctx.store.all() });
    }
    if (req.method === "POST") {
      let body: Record<string, unknown>;
      try {
        const parsed = await req.json();
        if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
          throw new Error("not an object");
        }
        body = parsed as Record<string, unknown>;
      } catch {
        return json(400, { error: "body must be a JSON object" });
      }
      try {
        const link = createLink(
          ctx.store,
          { target: body.target as string, slug: body.slug as string | undefined },
          { slugLength: ctx.config.slugLength },
        );
        return json(201, link);
      } catch (err) {
        if (err instanceof ValidationError) return json(400, { error: err.message });
        if (err instanceof ConflictError) return json(409, { error: err.message });
        throw err;
      }
    }
    return methodNotAllowed("GET, POST");
  }

  if (path.startsWith("/api/links/")) {
    const slug = path.slice("/api/links/".length);
    if (req.method === "GET") {
      const link = ctx.store.get(slug);
      return link ? json(200, link) : notFound();
    }
    if (req.method === "DELETE") {
      return ctx.store.remove(slug) ? new Response(null, { status: 204 }) : notFound();
    }
    return methodNotAllowed("GET, DELETE");
  }

  if (path.startsWith("/api/")) {
    return notFound();
  }

  if ((req.method === "GET" || req.method === "HEAD") && /^\/[^/]+$/.test(path)) {
    const link = resolveLink(ctx.store, path.slice(1));
    if (!link) return notFound();
    return new Response(null, {
      status: ctx.config.redirectStatus,
      headers: { location: link.target },
    });
  }

  return notFound();
}

export function serve(ctx: Context) {
  return Bun.serve({ port: ctx.config.port, fetch: (req) => handle(req, ctx) });
}
