import { loadConfig } from "./config";
import { ConflictError, ValidationError, createLink } from "./links";
import { serve } from "./server";
import { LinkStore } from "./store";

type Env = Record<string, string | undefined>;
type Out = (line: string) => void;

const USAGE = [
  "usage: hoplink <command>",
  "",
  "  serve                      start the HTTP server",
  "  add <url> [--slug <slug>]  create a short link",
  "  list                       list all links",
  "  rm <slug>                  delete a link",
].join("\n");

function flag(args: string[], name: string): string | undefined {
  const index = args.indexOf(name);
  if (index === -1) return undefined;
  const value = args[index + 1];
  args.splice(index, 2);
  return value;
}

export function main(argv: string[], env: Env = process.env, out: Out = console.log): number {
  const [command, ...args] = argv;
  if (!command || command === "help" || command === "--help") {
    out(USAGE);
    return command ? 0 : 1;
  }
  const config = loadConfig(env);
  const store = LinkStore.open(config.storePath);

  switch (command) {
    case "serve": {
      const server = serve({ store, config });
      out("hoplink listening on :" + server.port);
      return 0;
    }
    case "add": {
      const slug = flag(args, "--slug");
      const target = args[0];
      if (!target) {
        out("add: missing <url>");
        return 1;
      }
      try {
        const link = createLink(store, { target, slug }, { slugLength: config.slugLength });
        out(link.slug + " -> " + link.target);
        return 0;
      } catch (err) {
        if (err instanceof ValidationError || err instanceof ConflictError) {
          out("add: " + err.message);
          return 1;
        }
        throw err;
      }
    }
    case "list": {
      for (const link of store.all()) {
        out(link.slug + "\t" + link.hits + "\t" + link.target);
      }
      return 0;
    }
    case "rm": {
      const slug = args[0];
      if (!slug || !store.remove(slug)) {
        out("rm: no such link");
        return 1;
      }
      out("removed " + slug);
      return 0;
    }
    default:
      out("unknown command: " + command);
      out(USAGE);
      return 1;
  }
}

if (import.meta.main) {
  const code = main(process.argv.slice(2));
  if (code !== 0) process.exit(code);
}
