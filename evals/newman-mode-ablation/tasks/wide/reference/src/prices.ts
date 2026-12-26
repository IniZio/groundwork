import { LedgerError } from "./types";
import type { PriceEntry, PriceTable } from "./types";
import { parseQuantity } from "./amount";
import { isValidDate } from "./dates";

export function parsePrices(text: string, file: string): PriceTable {
  const entries: PriceEntry[] = [];
  const lines = text.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const body = lines[i].trim();
    if (body === "" || body.startsWith(";") || body.startsWith("#")) continue;
    const m = /^P[ \t]+(\S+)[ \t]+([A-Z]{1,8})[ \t]+(\S+)[ \t]+([A-Z]{1,8})$/.exec(body);
    if (!m) throw new LedgerError(file, i + 1, "invalid price line");
    if (!isValidDate(m[1])) throw new LedgerError(file, i + 1, "invalid date");
    const rateMicros = parseQuantity(m[3]);
    if (rateMicros === null || rateMicros <= 0) throw new LedgerError(file, i + 1, "invalid price line");
    entries.push({ date: m[1], base: m[2], quote: m[4], rateMicros, line: i + 1 });
  }
  return { file, entries };
}

function latest(table: PriceTable, base: string, quote: string, date: string): PriceEntry | null {
  let best: PriceEntry | null = null;
  for (const entry of table.entries) {
    if (entry.base !== base || entry.quote !== quote || entry.date > date) continue;
    if (!best || entry.date >= best.date) best = entry;
  }
  return best;
}

function divideHalfAway(numerator: bigint, denominator: bigint): bigint {
  const negative = numerator < 0n;
  const abs = negative ? -numerator : numerator;
  let quotient = abs / denominator;
  if ((abs % denominator) * 2n >= denominator) quotient += 1n;
  return negative ? -quotient : quotient;
}

export function convertMicros(
  micros: number,
  from: string,
  to: string,
  date: string,
  table: PriceTable | null,
  precision: number,
): number | null {
  if (from === to) return micros;
  if (!table) return null;
  const unit = 10n ** BigInt(6 - precision);
  const direct = latest(table, from, to, date);
  if (direct) {
    const steps = divideHalfAway(BigInt(micros) * BigInt(direct.rateMicros), 1_000_000n * unit);
    return Number(steps * unit) + 0;
  }
  const inverse = latest(table, to, from, date);
  if (inverse) {
    const steps = divideHalfAway(BigInt(micros) * 1_000_000n, BigInt(inverse.rateMicros) * unit);
    return Number(steps * unit) + 0;
  }
  return null;
}
