import type { Config } from "./config";
import type { LinkStore } from "./store";

export interface Context {
  store: LinkStore;
  config: Config;
}

export function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

export function notFound(): Response {
  return json(404, { error: "not found" });
}

export function methodNotAllowed(allow: string): Response {
  return json(405, { error: "method not allowed" }, { allow });
}
