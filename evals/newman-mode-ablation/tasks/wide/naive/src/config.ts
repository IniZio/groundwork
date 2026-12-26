import { LedgerError } from "./types";

export interface Config {
  file?: string;
  prices?: string;
  format?: string;
  exchange?: string;
  precisions: Record<string, number>;
}

export function parseConfig(text: string, file: string): Config {
  const config: Config = { precisions: {} };
  const lines = text.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = i + 1;
    const body = lines[i].trim();
    if (body === "" || body.startsWith("#")) continue;
    const eq = body.indexOf("=");
    const key = eq < 0 ? "" : body.slice(0, eq).trim();
    if (key === "") throw new LedgerError(file, line, "invalid config line");
    const value = body.slice(eq + 1).trim();
    const precision = /^precision\.(.*)$/.exec(key);
    const known = key === "file" || key === "prices" || key === "format" || key === "exchange";
    if (!known && !(precision && /^[A-Z]{1,8}$/.test(precision[1]))) {
      throw new LedgerError(file, line, "unknown config key");
    }
    const bad = new LedgerError(file, line, "invalid config value");
    if (value === "") throw bad;
    if (precision) {
      if (!/^[0-6]$/.test(value)) throw bad;
      config.precisions[precision[1]] = Number(value);
    } else if (key === "format") {
      if (value !== "text" && value !== "csv" && value !== "json") throw bad;
      config.format = value;
    } else if (key === "exchange") {
      if (!/^[A-Z]{1,8}$/.test(value)) throw bad;
      config.exchange = value;
    } else if (key === "file") {
      config.file = value;
    } else {
      config.prices = value;
    }
  }
  return config;
}
