import { MICROS } from "./types";

export function parseQuantity(text: string): number | null {
  const m = /^(-?)(\d+)(?:\.(\d{1,6}))?$/.exec(text);
  if (!m) return null;
  const value = Number(m[2]) * MICROS + Number((m[3] ?? "").padEnd(6, "0"));
  if (!Number.isSafeInteger(value)) return null;
  return m[1] && value !== 0 ? -value : value;
}

export function roundMicros(micros: number, precision: number): number {
  const unit = 10 ** (6 - precision);
  const abs = Math.abs(micros);
  const whole = Math.floor(abs / unit);
  const rest = abs - whole * unit;
  const rounded = (rest * 2 >= unit ? whole + 1 : whole) * unit;
  if (rounded === 0) return 0;
  return micros < 0 ? -rounded : rounded;
}

export function formatQuantity(micros: number, precision: number, grouped: boolean): string {
  const rounded = roundMicros(micros, precision);
  const abs = Math.abs(rounded);
  let whole = String(Math.floor(abs / MICROS));
  if (grouped) whole = whole.replace(/\B(?=(\d{3})+$)/g, ",");
  const frac = String(abs % MICROS).padStart(6, "0").slice(0, precision);
  return (rounded < 0 ? "-" : "") + whole + (precision > 0 ? "." + frac : "");
}
