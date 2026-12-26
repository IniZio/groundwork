import { JobqError } from "./errors.ts";
import { openQueue } from "./queue.ts";
import type { JobState } from "./types.ts";

const USAGE = [
  "usage: bun src/cli.ts [--data <dir>] <command>",
  "",
  "  submit <kind> <payload-json> [--key <key>]",
  "  get <id>",
  "  list [--state <state>]",
  "  claim <worker-id>",
  "  complete <id> <result-json>",
  "  stats",
].join("\n");

interface Parsed {
  flags: Map<string, string>;
  positionals: string[];
}

function parseArgs(argv: string[]): Parsed {
  const flags = new Map<string, string>();
  const positionals: string[] = [];
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg.startsWith("--")) {
      const value = argv[i + 1];
      if (value === undefined) {
        throw new JobqError("EINVAL", "missing value for " + arg);
      }
      flags.set(arg.slice(2), value);
      i += 1;
    } else {
      positionals.push(arg);
    }
  }
  return { flags, positionals };
}

function allowFlags(parsed: Parsed, allowed: string[]): void {
  for (const name of parsed.flags.keys()) {
    if (name !== "data" && !allowed.includes(name)) {
      throw new JobqError("EINVAL", "unknown option --" + name + "\n" + USAGE);
    }
  }
}

function needArgs(args: string[], count: number, command: string): void {
  if (args.length !== count) {
    throw new JobqError("EINVAL", "wrong number of arguments for " + command + "\n" + USAGE);
  }
}

function parseJson(text: string, what: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new JobqError("EINVAL", what + " is not valid JSON");
  }
}

function run(argv: string[]): unknown {
  const parsed = parseArgs(argv);
  const [command, ...args] = parsed.positionals;
  const dataDir = parsed.flags.get("data") ?? process.env.JOBQ_DATA ?? "data";
  const queue = openQueue(dataDir);

  switch (command) {
    case "submit": {
      allowFlags(parsed, ["key"]);
      needArgs(args, 2, command);
      const key = parsed.flags.get("key");
      return queue.submit(args[0], parseJson(args[1], "payload") as never, key === undefined ? {} : { idempotencyKey: key });
    }
    case "get": {
      allowFlags(parsed, []);
      needArgs(args, 1, command);
      return queue.get(args[0]);
    }
    case "list": {
      allowFlags(parsed, ["state"]);
      needArgs(args, 0, command);
      const state = parsed.flags.get("state") as JobState | undefined;
      return queue.list(state === undefined ? {} : { state });
    }
    case "claim": {
      allowFlags(parsed, []);
      needArgs(args, 1, command);
      return queue.claim(args[0]) ?? null;
    }
    case "complete": {
      allowFlags(parsed, []);
      needArgs(args, 2, command);
      return queue.complete(args[0], parseJson(args[1], "result") as never);
    }
    case "stats": {
      allowFlags(parsed, []);
      needArgs(args, 0, command);
      return queue.stats();
    }
    default:
      throw new JobqError("EINVAL", "unknown command\n" + USAGE);
  }
}

try {
  console.log(JSON.stringify(run(process.argv.slice(2))));
} catch (error) {
  if (error instanceof JobqError) {
    console.error("error: " + error.code + " " + error.message);
    process.exit(2);
  }
  throw error;
}
