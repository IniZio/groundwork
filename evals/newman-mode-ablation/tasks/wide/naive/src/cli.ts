import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { DEFAULT_PRECISION, LedgerError, UsageError } from "./types";
import type { PriceTable } from "./types";
import { parseConfig } from "./config";
import type { Config } from "./config";
import { periodRange } from "./dates";
import { renderBalance, renderRegister, renderStats } from "./format";
import type { Format } from "./format";
import { loadJournal } from "./journal";
import { convertMicros, parsePrices } from "./prices";
import { balanceReport, registerReport, statsReport } from "./reports";
import type { Entry } from "./reports";

const VALUE_OPTIONS: Record<string, string> = {
  "-f": "file",
  "--file": "file",
  "--prices": "prices",
  "-X": "exchange",
  "--exchange": "exchange",
  "-b": "begin",
  "--begin": "begin",
  "-e": "end",
  "--end": "end",
  "-p": "period",
  "--period": "period",
  "-F": "format",
  "--format": "format",
  "--depth": "depth",
  "--config": "config",
};

const FLAG_OPTIONS: Record<string, string> = {
  "--flat": "flat",
  "-h": "help",
  "--help": "help",
  "--version": "version",
};

const COMMANDS = ["balance", "register", "stats"];

const USAGE = [
  "Usage: ledger [OPTIONS] COMMAND [ACCOUNT...]",
  "",
  "Commands:",
  "  balance     totals per account",
  "  register    postings in date order with a running total",
  "  stats       counts and date span of the journal",
  "",
  "Options:",
  "  -f, --file FILE         journal file",
  "      --prices FILE       prices file",
  "  -X, --exchange CODE     convert amounts to this commodity",
  "  -b, --begin DATE        first day to include",
  "  -e, --end DATE          first day to exclude",
  "  -p, --period PERIOD     YYYY or YYYY-MM",
  "  -F, --format FORMAT     text, csv or json",
  "      --flat              balance: own totals only",
  "      --depth N           balance: hide accounts deeper than N",
  "      --config FILE       config file",
  "  -h, --help              show this help",
  "      --version           show the version",
  "",
].join("\n");

interface Parsed {
  values: Record<string, string>;
  flags: Set<string>;
  positionals: string[];
}

function parseArgs(argv: string[]): Parsed {
  const parsed: Parsed = { values: {}, flags: new Set(), positionals: [] };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.length < 2 || !arg.startsWith("-")) {
      parsed.positionals.push(arg);
      continue;
    }
    const eq = arg.startsWith("--") ? arg.indexOf("=") : -1;
    const name = eq > 0 ? arg.slice(0, eq) : arg;
    if (Object.hasOwn(FLAG_OPTIONS, name)) {
      if (eq > 0) throw new UsageError("option " + name + " takes no value");
      parsed.flags.add(FLAG_OPTIONS[name]);
    } else if (Object.hasOwn(VALUE_OPTIONS, name)) {
      if (eq <= 0 && i + 1 >= argv.length) throw new UsageError("option " + name + " needs a value");
      parsed.values[VALUE_OPTIONS[name]] = eq > 0 ? arg.slice(eq + 1) : argv[++i];
    } else {
      throw new UsageError("unknown option " + name);
    }
  }
  return parsed;
}

function readText(shown: string, path: string): string {
  try {
    return readFileSync(path, "utf8");
  } catch {
    throw new LedgerError(shown, null, "cannot read file");
  }
}

function version(): string {
  const pkg = JSON.parse(readFileSync(join(import.meta.dir, "..", "package.json"), "utf8"));
  return "ledger " + pkg.version + "\n";
}

export function run(argv: string[], cwd: string): string {
  const { values, flags, positionals } = parseArgs(argv);
  if (flags.has("help")) return USAGE;
  if (flags.has("version")) return version();

  const command = positionals[0];
  const prefixes = positionals.slice(1);
  if (command === undefined) throw new UsageError("missing command");
  if (!COMMANDS.includes(command)) throw new UsageError("unknown command " + command);
  if (command === "stats" && prefixes.length > 0) throw new UsageError("stats takes no account arguments");
  if (values.format !== undefined && !["text", "csv", "json"].includes(values.format)) {
    throw new UsageError("invalid format " + values.format);
  }
  if (values.exchange !== undefined && !/^[A-Z]{1,8}$/.test(values.exchange)) {
    throw new UsageError("invalid commodity " + values.exchange);
  }
  let depth: number | null = null;
  if (values.depth !== undefined) {
    if (!/^[1-9]\d*$/.test(values.depth)) throw new UsageError("invalid depth " + values.depth);
    depth = Number(values.depth);
  }
  let begin: string | null = null;
  let end: string | null = null;
  if (values.period !== undefined) {
    if (values.begin !== undefined || values.end !== undefined) {
      throw new UsageError("--period cannot be combined with --begin or --end");
    }
    const range = periodRange(values.period);
    if (!range) throw new UsageError("invalid period " + values.period);
    begin = range.begin;
    end = range.end;
  }
  for (const key of ["begin", "end"]) {
    if (values[key] === undefined) continue;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(values[key])) throw new UsageError("invalid date " + values[key]);
    if (key === "begin") begin = values[key];
    else end = values[key];
  }

  let config: Config = { precisions: {} };
    if (values.config !== undefined) {
    const path = resolve(cwd, values.config);
    config = parseConfig(readText(values.config, path), values.config);
  } else if (existsSync(join(cwd, ".ledgerrc"))) {
    config = parseConfig(readText(".ledgerrc", join(cwd, ".ledgerrc")), ".ledgerrc");
  }

  const journalShown = values.file ?? config.file;
  if (journalShown === undefined) throw new UsageError("no journal file given");
  const journalPath = resolve(cwd, journalShown);
  const pricesShown = values.prices ?? config.prices;
  const format = (values.format ?? config.format ?? "text") as Format;
  const target = values.exchange ?? config.exchange;
  const precisions = config.precisions;

  const journal = loadJournal(readText(journalShown, journalPath), journalShown);
  let table: PriceTable | null = null;
  if (pricesShown !== undefined) {
    const path = resolve(cwd, pricesShown);
    table = parsePrices(readText(pricesShown, path), pricesShown);
  }

  const transactions = journal.transactions.filter(
    (txn) => (begin === null || txn.date >= begin) && (end === null || txn.date <= end),
  );
  if (command === "stats") return renderStats(statsReport(transactions), format);

  const ordered = transactions
    .map((txn, index) => ({ txn, index }))
    .sort((a, b) => (a.txn.date < b.txn.date ? -1 : a.txn.date > b.txn.date ? 1 : a.index - b.index));
  const entries: Entry[] = [];
  for (const { txn } of ordered) {
    for (const posting of txn.postings) {
      let amount = posting.amount;
      if (target !== undefined && amount.commodity !== target && command !== "balance") {
        const precision = Object.hasOwn(precisions, target) ? precisions[target] : DEFAULT_PRECISION;
        const micros = convertMicros(amount.micros, amount.commodity, target, txn.date, table, precision);
        if (micros === null) {
          throw new LedgerError(
            journalShown,
            posting.line,
            "no price to convert " + amount.commodity + " to " + target + " on " + txn.date,
          );
        }
        amount = { micros, commodity: target };
      }
      if (prefixes.length > 0 && !prefixes.some((prefix) => posting.account.startsWith(prefix))) continue;
      entries.push({ date: txn.date, description: txn.description, account: posting.account, amount, line: posting.line });
    }
  }
  if (command === "balance") {
    const report = balanceReport(entries, prefixes, flags.has("flat"), depth);
    if (target !== undefined) {
      const precision = Object.hasOwn(precisions, target) ? precisions[target] : DEFAULT_PRECISION;
      const toTarget = (micros: number, commodity: string): number => {
        const converted = convertMicros(micros, commodity, target, "9999-12-31", table, precision);
        if (converted === null) throw new LedgerError(journalShown, null, "no price to convert " + commodity + " to " + target);
        return converted;
      };
      const rows = new Map<string, number>();
      for (const row of report.rows) rows.set(row.account, (rows.get(row.account) ?? 0) + toTarget(row.micros, row.commodity));
      report.rows = [...rows.entries()].map((entry) => ({ account: entry[0], commodity: target, micros: entry[1] }));
      const total = report.totals.reduce((sum, item) => sum + toTarget(item.micros, item.commodity), 0);
      report.totals = total === 0 ? [] : [{ commodity: target, micros: total }];
    }
    return renderBalance(report, format, precisions);
  }
  return renderRegister(registerReport(entries), format, precisions);
}

if (import.meta.main) {
  let code = 0;
  try {
    process.stdout.write(run(process.argv.slice(2), process.cwd()));
  } catch (error) {
    if (error instanceof UsageError) {
      process.stderr.write("ledger: " + error.message + "\n");
      code = 2;
    } else if (error instanceof LedgerError) {
      process.stderr.write("ledger: " + error.message + "\n");
      code = 1;
    } else {
      throw error;
    }
  }
  process.exitCode = code;
}
