import { LedgerError } from "./types";
import type { Journal, Posting, Transaction } from "./types";
import { parseQuantity } from "./amount";
import { isValidAccount } from "./accounts";
import { isValidDate } from "./dates";

interface RawPosting {
  account: string;
  micros: number | null;
  commodity: string;
  line: number;
}

interface Draft {
  txn: Transaction;
  raw: RawPosting[];
}

function settle(draft: Draft, file: string): Transaction {
  const { txn, raw } = draft;
  if (raw.length < 2) {
    throw new LedgerError(file, null, "transaction needs at least two postings");
  }
  const elided = raw.filter((p) => p.micros === null).length;
  if (elided > 1) {
    throw new LedgerError(file, null, "only one posting may omit its amount");
  }
  const sums = new Map<string, number>();
  for (const p of raw) {
    if (p.micros !== null) sums.set(p.commodity, (sums.get(p.commodity) ?? 0) + p.micros);
  }
  const residual = [...sums.entries()]
    .filter((entry) => entry[1] !== 0)
    .sort((a, b) => (a[0] < b[0] ? -1 : 1));
  if (elided === 0 && residual.length > 0) {
    throw new LedgerError(file, null, "transaction does not balance");
  }
  if (elided === 1 && residual.length === 0) {
    throw new LedgerError(file, null, "nothing to infer for the elided amount");
  }
  const postings: Posting[] = [];
  for (const p of raw) {
    if (p.micros !== null) {
      postings.push({ account: p.account, amount: { micros: p.micros, commodity: p.commodity }, line: p.line });
      continue;
    }
    for (const [commodity, sum] of residual) {
      postings.push({ account: p.account, amount: { micros: -sum, commodity }, line: p.line });
    }
  }
  txn.postings = postings;
  return txn;
}

function parsePosting(body: string, file: string, line: number): RawPosting {
  const cut = body.indexOf(";");
  const text = (cut >= 0 ? body.slice(0, cut) : body).trim();
  const split = /^(.+?)(?:[ \t]*\t[ \t]*| {2,})(\S.*)$/.exec(text);
  const account = split ? split[1] : text;
  if (!isValidAccount(account)) throw new LedgerError(file, line, "invalid account name");
  if (!split) return { account, micros: null, commodity: "", line };
  const amount = /^(\S+) +([A-Z]{1,8})$/.exec(split[2]);
  const micros = amount ? parseQuantity(amount[1]) : null;
  if (!amount || micros === null) throw new LedgerError(file, line, "invalid amount");
  return { account, micros, commodity: amount[2], line };
}

export function loadJournal(text: string, file: string): Journal {
  const transactions: Transaction[] = [];
  let draft: Draft | null = null;
  const pending: Draft[] = [];
  const close = () => {
    if (draft) pending.push(draft);
    draft = null;
  };
  const lines = text.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = i + 1;
    const raw = lines[i].endsWith("\r") ? lines[i].slice(0, -1) : lines[i];
    const body = raw.trim();
    if (body === "") {
      close();
      continue;
    }
    if (/^[ \t]/.test(raw)) {
      if (body.startsWith(";")) continue;
      if (!draft) throw new LedgerError(file, line, "posting outside of a transaction");
      (draft as Draft).raw.push(parsePosting(body, file, line));
      continue;
    }
    close();
    if (raw.startsWith(";") || raw.startsWith("#")) continue;
    const header = /^(\d{4}-\d{2}-\d{2})(?:[ \t]+(.*))?$/.exec(raw);
    if (!header) throw new LedgerError(file, line, "expected a transaction header");
    if (!isValidDate(header[1])) throw new LedgerError(file, line, "invalid date");
    let description = (header[2] ?? "").trim();
    let flag: "" | "*" | "!" = "";
    const flagged = /^([*!])(?:[ \t]+(.*))?$/.exec(description);
    if (flagged) {
      flag = flagged[1] as "*" | "!";
      description = (flagged[2] ?? "").trim();
    }
    draft = { txn: { date: header[1], flag, description, postings: [], line }, raw: [] };
  }
  close();
  for (const done of pending) transactions.push(settle(done, file));
  return { file, transactions };
}
