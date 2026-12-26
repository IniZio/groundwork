export const MICROS = 1_000_000;
export const DEFAULT_PRECISION = 2;
export const AMOUNT_WIDTH = 18;

export interface Amount {
  micros: number;
  commodity: string;
}

export interface Posting {
  account: string;
  amount: Amount;
  line: number;
}

export interface Transaction {
  date: string;
  flag: "" | "*" | "!";
  description: string;
  postings: Posting[];
  line: number;
}

export interface Journal {
  file: string;
  transactions: Transaction[];
}

export interface PriceEntry {
  date: string;
  base: string;
  quote: string;
  rateMicros: number;
  line: number;
}

export interface PriceTable {
  file: string;
  entries: PriceEntry[];
}

export class LedgerError extends Error {
  file: string;
  line: number | null;
  detail: string;

  constructor(file: string, line: number | null, detail: string) {
    super(line === null ? file + ": " + detail : file + ":" + line + ": " + detail);
    this.name = "LedgerError";
    this.file = file;
    this.line = line;
    this.detail = detail;
  }
}

export class UsageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UsageError";
  }
}
