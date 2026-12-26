import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

export interface LinkRecord {
  slug: string;
  target: string;
  createdAt: string;
  hits: number;
}

export class LinkStore {
  private links: LinkRecord[] = [];

  private constructor(private readonly path: string) {}

  static open(path: string): LinkStore {
    const store = new LinkStore(path);
    if (existsSync(path)) {
      let raw: unknown;
      try {
        raw = JSON.parse(readFileSync(path, "utf8"));
      } catch {
        raw = [];
      }
      store.links = Array.isArray(raw) ? (raw as LinkRecord[]) : [];
    }
    return store;
  }

  get(slug: string): LinkRecord | undefined {
    return this.links.find((link) => link.slug === slug);
  }

  has(slug: string): boolean {
    return this.get(slug) !== undefined;
  }

  all(): LinkRecord[] {
    return this.links.map((link) => ({ ...link }));
  }

  count(): number {
    return this.links.length;
  }

  insert(record: LinkRecord): void {
    this.links.push({ ...record });
    this.save();
  }

  remove(slug: string): boolean {
    const index = this.links.findIndex((link) => link.slug === slug);
    if (index === -1) return false;
    this.links.splice(index, 1);
    this.save();
    return true;
  }

  recordHit(slug: string): void {
    const link = this.get(slug);
    if (!link) return;
    link.hits += 1;
    this.save();
  }

  private save(): void {
    mkdirSync(dirname(this.path), { recursive: true });
    const tmp = this.path + ".tmp";
    writeFileSync(tmp, JSON.stringify(this.links, null, 2) + "\n");
    renameSync(tmp, this.path);
  }
}
