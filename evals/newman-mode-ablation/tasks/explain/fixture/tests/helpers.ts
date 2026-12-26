import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export function tmpStorePath(): string {
  return join(mkdtempSync(join(tmpdir(), "hoplink-")), "links.json");
}
