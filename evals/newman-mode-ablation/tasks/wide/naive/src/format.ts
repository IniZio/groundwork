import { AMOUNT_WIDTH, DEFAULT_PRECISION } from "./types";
import { formatQuantity } from "./amount";
import type { BalanceReport, RegisterRow, StatsReport } from "./reports";

export type Format = "text" | "csv" | "json";
export type Precisions = Record<string, number>;

function quantity(micros: number, commodity: string, precisions: Precisions, grouped: boolean): string {
  const precision = Object.hasOwn(precisions, commodity) ? precisions[commodity] : DEFAULT_PRECISION;
  return (micros < 0 ? "-" : "") + formatQuantity(Math.abs(micros), precision, grouped);
}

function cell(micros: number, commodity: string, precisions: Precisions): string {
  return (quantity(micros, commodity, precisions, true) + " " + commodity).padStart(AMOUNT_WIDTH);
}

export function csvField(value: string): string {
  return /[,\r\n]/.test(value) ? '"' + value + '"' : value;
}

function csvLine(fields: string[]): string {
  return fields.map(csvField).join(",") + "\n";
}

function json(value: unknown): string {
  return JSON.stringify(value, null, 2) + "\n";
}

export function renderBalance(report: BalanceReport, format: Format, precisions: Precisions): string {
  if (format === "text") {
    let out = "";
    for (const row of report.rows) out += cell(row.micros, row.commodity, precisions) + "  " + row.account + "\n";
    out += "-".repeat(AMOUNT_WIDTH) + "\n";
    for (const total of report.totals) out += cell(total.micros, total.commodity, precisions) + "\n";
    if (report.totals.length === 0) out += "0".padStart(AMOUNT_WIDTH) + "\n";
    return out;
  }
  if (format === "csv") {
    let out = csvLine(["account", "commodity", "amount"]);
    for (const row of report.rows) {
      out += csvLine([row.account, row.commodity, quantity(row.micros, row.commodity, precisions, false)]);
    }
    return out;
  }
  return json({
    rows: report.rows.map((row) => ({
      account: row.account,
      commodity: row.commodity,
      amount: quantity(row.micros, row.commodity, precisions, false),
    })),
    totals: report.totals.map((total) => ({
      commodity: total.commodity,
      amount: quantity(total.micros, total.commodity, precisions, false),
    })),
  });
}

export function renderRegister(rows: RegisterRow[], format: Format, precisions: Precisions): string {
  if (format === "text") {
    let out = "";
    for (const row of rows) {
      out +=
        row.date +
        "  " +
        row.description.slice(0, 24).padEnd(24) +
        "  " +
        row.account.padEnd(32) +
        "  " +
        cell(row.amount.micros, row.amount.commodity, precisions) +
        "  " +
        cell(row.running, row.amount.commodity, precisions) +
        "\n";
    }
    return out;
  }
  const plain = rows.map((row) => ({
    date: row.date,
    description: row.description,
    account: row.account,
    commodity: row.amount.commodity,
    amount: quantity(row.amount.micros, row.amount.commodity, precisions, false),
    running: quantity(row.running, row.amount.commodity, precisions, false),
  }));
  if (format === "csv") {
    let out = csvLine(["date", "description", "account", "commodity", "amount", "running"]);
    for (const row of plain) {
      out += csvLine([row.date, row.description, row.account, row.commodity, row.amount, row.running]);
    }
    return out;
  }
  return json({ rows: plain });
}

export function renderStats(stats: StatsReport, format: Format): string {
  if (format === "json") return json(stats);
  const pairs: [string, string][] = [
    ["transactions", String(stats.transactions)],
    ["postings", String(stats.postings)],
    ["accounts", String(stats.accounts)],
    ["commodities", stats.commodities.length > 0 ? stats.commodities.join(", ") : "-"],
    ["first", stats.first ?? "-"],
    ["last", stats.last ?? "-"],
  ];
  if (format === "csv") return csvLine(["key", "value"]) + pairs.map(csvLine).join("");
  return pairs.map((pair) => pair[0] + ": " + pair[1] + "\n").join("");
}
