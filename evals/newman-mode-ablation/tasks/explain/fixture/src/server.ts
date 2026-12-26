import type { Context } from "./http";
import { dispatch } from "./routes";

export type { Context } from "./http";

export function handle(req: Request, ctx: Context): Promise<Response> {
  return dispatch(req, ctx);
}

export function serve(ctx: Context) {
  return Bun.serve({ port: ctx.config.port, fetch: (req) => handle(req, ctx) });
}
