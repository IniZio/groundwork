import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

export const STORE_VERSION = 2;

export interface LinkRecord {
  slug: string;
  target: string;
  createdAt: string;
  hits: number;
  expiresAt: string | null;
}

interface StoreFile {
  version: number;
  links: Record<string, LinkRecord>;
}

export class StoreVersionError extends Error {}

export class LinkStore {
  private links = new Map<string, LinkRecord>();

  private constructor(private readonly path: string) {}

  static open(path: string): LinkStore {
    const store = new LinkStore(path);
    if (!existsSync(path)) return store;
    const raw = JSON.parse(readFileSync(path, "utf8"));
    if (raw === null || typeof raw !== "object" || Array.isArray(raw) || raw.version !== STORE_VERSION) {
      throw new StoreVersionError(path + " is not a version " + STORE_VERSION + " links file");
    }
    const file = raw as StoreFile;
    for (const record of Object.values(file.links ?? {})) {
      store.links.set(record.slug, record);
    }
    return store;
  }

  get(slug: string): LinkRecord | undefined {
    return this.links.get(slug);
  }

  has(slug: string): boolean {
    return this.links.has(slug);
  }

  all(): LinkRecord[] {
    return [...this.links.values()]
      .map((link) => ({ ...link }))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.slug.localeCompare(b.slug));
  }

  count(): number {
    return this.links.size;
  }

  insert(record: LinkRecord): void {
    this.links.set(record.slug, { ...record });
    this.save();
  }

  remove(slug: string): boolean {
    if (!this.links.delete(slug)) return false;
    this.save();
    return true;
  }

  recordHit(slug: string): void {
    const link = this.links.get(slug);
    if (!link) return;
    link.hits += 1;
    this.save();
  }

  private save(): void {
    mkdirSync(dirname(this.path), { recursive: true });
    const file: StoreFile = { version: STORE_VERSION, links: Object.fromEntries(this.links) };
    const tmp = this.path + ".tmp";
    writeFileSync(tmp, JSON.stringify(file, null, 2) + "\n");
    renameSync(tmp, this.path);
  }
}
