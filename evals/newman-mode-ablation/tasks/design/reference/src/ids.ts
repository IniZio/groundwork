import { createHash, randomBytes } from "node:crypto";

const JOB_ID = /^j_[a-z0-9]+$/;

export function newJobId(): string {
  return "j_" + randomBytes(8).toString("hex");
}

export function keyedJobId(key: string): string {
  return "j_k" + createHash("sha256").update(key, "utf8").digest("hex").slice(0, 40);
}

export function isJobId(value: unknown): value is string {
  return typeof value === "string" && value.length <= 80 && JOB_ID.test(value);
}
