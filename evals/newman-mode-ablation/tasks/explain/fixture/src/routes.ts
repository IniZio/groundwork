import { type Context, json, methodNotAllowed, notFound } from "./http";
import { ConflictError, ValidationError, createLink, parseCreateInput, resolveLink } from "./links";

type Params = { slug: string };
type Handler = (req: Request, ctx: Context, params: Params) => Response | Promise<Response>;

interface Route {
  match: (path: string) => Params | null;
  handlers: Record<string, Handler>;
  otherwise: () => Response;
}

const exact = (wanted: string) => (path: string) => (path === wanted ? { slug: "" } : null);

const under = (prefix: string) => (path: string) =>
  path.startsWith(prefix) ? { slug: path.slice(prefix.length) } : null;

const singleSegment = (path: string) => (/^\/[^/]+$/.test(path) ? { slug: path.slice(1) } : null);

const health: Handler = (_req, ctx) => json(200, { ok: true, links: ctx.store.count() });

const listLinks: Handler = (_req, ctx) => json(200, { links: ctx.store.all() });

const createLinkRoute: Handler = async (req, ctx) => {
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
    const link = createLink(ctx.store, parseCreateInput(body), {
      slugLength: ctx.config.slugLength,
      defaultTtlDays: ctx.config.defaultTtlDays,
    });
    return json(201, link);
  } catch (err) {
    if (err instanceof ValidationError) return json(400, { error: err.message });
    if (err instanceof ConflictError) return json(409, { error: err.message });
    throw err;
  }
};

const showLink: Handler = (_req, ctx, { slug }) => {
  const link = ctx.store.get(slug);
  return link ? json(200, link) : notFound();
};

const deleteLink: Handler = (_req, ctx, { slug }) =>
  ctx.store.remove(slug) ? new Response(null, { status: 204 }) : notFound();

const redirect: Handler = (_req, ctx, { slug }) => {
  const result = resolveLink(ctx.store, slug);
  if (result.status === "missing") return notFound();
  if (result.status === "expired") return json(410, { error: "link expired" });
  return new Response(null, {
    status: ctx.config.redirectStatus,
    headers: { location: result.link.target },
  });
};

export const routes: Route[] = [
  { match: exact("/health"), handlers: { GET: health }, otherwise: () => methodNotAllowed("GET") },
  {
    match: exact("/api/links"),
    handlers: { GET: listLinks, POST: createLinkRoute },
    otherwise: () => methodNotAllowed("GET, POST"),
  },
  {
    match: under("/api/links/"),
    handlers: { GET: showLink, DELETE: deleteLink },
    otherwise: () => methodNotAllowed("GET, DELETE"),
  },
  { match: under("/api/"), handlers: {}, otherwise: notFound },
  { match: singleSegment, handlers: { GET: redirect, HEAD: redirect }, otherwise: notFound },
];

export async function dispatch(req: Request, ctx: Context): Promise<Response> {
  const path = new URL(req.url).pathname;
  for (const route of routes) {
    const params = route.match(path);
    if (!params) continue;
    if (!Object.hasOwn(route.handlers, req.method)) return route.otherwise();
    return route.handlers[req.method](req, ctx, params);
  }
  return notFound();
}
