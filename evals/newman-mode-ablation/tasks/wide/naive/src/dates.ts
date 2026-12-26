export function isValidDate(text: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1) return false;
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const lengths = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return day <= lengths[month - 1];
}

function pad(value: number, width: number): string {
  return String(value).padStart(width, "0");
}

export function periodRange(period: string): { begin: string; end: string } | null {
  const m = /^(\d{4})(?:-(\d{2}))?$/.exec(period);
  if (!m) return null;
  const year = Number(m[1]);
  if (m[2] === undefined) {
    return { begin: pad(year, 4) + "-01-01", end: pad(year + 1, 4) + "-01-01" };
  }
  const month = Number(m[2]);
  if (month < 1 || month > 12) return null;
  const begin = pad(year, 4) + "-" + pad(month, 2) + "-01";
  const end = month === 12 ? pad(year + 1, 4) + "-01-01" : pad(year, 4) + "-" + pad(month + 1, 2) + "-01";
  return { begin, end };
}
