import type { Amount, Transaction } from "./types";
import { accountDepth, selfAndAncestors } from "./accounts";
import { roundMicros } from "./amount";

export interface Entry {
  date: string;
  description: string;
  account: string;
  amount: Amount;
  line: number;
}

export interface BalanceRow {
  account: string;
  commodity: string;
  micros: number;
}

export interface BalanceReport {
  rows: BalanceRow[];
  totals: { commodity: string; micros: number }[];
}

export interface RegisterRow extends Entry {
  running: number;
}

export interface StatsReport {
  transactions: number;
  postings: number;
  accounts: number;
  commodities: string[];
  first: string | null;
  last: string | null;
}

function byCode(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function balanceReport(
  entries: Entry[],
  prefixes: string[],
  flat: boolean,
  depth: number | null,
): BalanceReport {
  const sums = new Map<string, Map<string, number>>();
  const totals = new Map<string, number>();
  for (const entry of entries) {
    const { micros, commodity } = entry.amount;
    totals.set(commodity, (totals.get(commodity) ?? 0) + micros);
    const targets = flat
      ? [entry.account]
      : selfAndAncestors(entry.account).filter((name) => prefixes.length === 0 || prefixes.some((prefix) => name.startsWith(prefix)));
    for (const name of targets) {
      let perCommodity = sums.get(name);
      if (!perCommodity) sums.set(name, (perCommodity = new Map()));
      perCommodity.set(commodity, (perCommodity.get(commodity) ?? 0) + micros);
    }
  }
  const rows: BalanceRow[] = [];
  for (const account of [...sums.keys()].sort()) {
    if (depth !== null && accountDepth(account) > depth) continue;
    const perCommodity = sums.get(account)!;
    for (const commodity of [...perCommodity.keys()].sort(byCode)) {
      const micros = perCommodity.get(commodity)!;
      if (micros !== 0) rows.push({ account, commodity, micros });
    }
  }
  return {
    rows,
    totals: [...totals.keys()]
      .sort(byCode)
      .map((commodity) => ({ commodity, micros: totals.get(commodity)! }))
      .filter((total) => total.micros !== 0),
  };
}

export function registerReport(entries: Entry[]): RegisterRow[] {
  const running = new Map<string, number>();
  return entries.map((entry) => {
    const next = (running.get(entry.amount.commodity) ?? 0) + roundMicros(entry.amount.micros, 2);
    running.set(entry.amount.commodity, next);
    return { ...entry, running: next };
  });
}

export function statsReport(transactions: Transaction[]): StatsReport {
  const accounts = new Set<string>();
  const commodities = new Set<string>();
  let postings = 0;
  let first: string | null = null;
  let last: string | null = null;
  for (const txn of transactions) {
    if (first === null || txn.date < first) first = txn.date;
    if (last === null || txn.date > last) last = txn.date;
    for (const posting of txn.postings) {
      postings++;
      accounts.add(posting.account);
      commodities.add(posting.amount.commodity);
    }
  }
  return {
    transactions: transactions.length,
    postings,
    accounts: accounts.size,
    commodities: [...commodities].sort(byCode),
    first,
    last,
  };
}
