export function isValidAccount(name: string): boolean {
  return name.split(":").every((segment) => /^[^\s:;]+( [^\s:;]+)*$/.test(segment));
}

export function compareAccounts(a: string, b: string): number {
  const left = a.split(":");
  const right = b.split(":");
  const shared = Math.min(left.length, right.length);
  for (let i = 0; i < shared; i++) {
    if (left[i] < right[i]) return -1;
    if (left[i] > right[i]) return 1;
  }
  return left.length - right.length;
}

export function accountMatches(account: string, prefixes: string[]): boolean {
  if (prefixes.length === 0) return true;
  return prefixes.some((prefix) => account === prefix || account.startsWith(prefix + ":"));
}

export function selfAndAncestors(account: string): string[] {
  const segments = account.split(":");
  return segments.map((_, i) => segments.slice(0, i + 1).join(":"));
}

export function accountDepth(account: string): number {
  return account.split(":").length;
}
