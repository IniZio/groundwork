import { randomBytes } from "node:crypto";

const JOB_ID = /^j_[a-z0-9]+$/;

export function newJobId(): string {
  return "j_" + randomBytes(8).toString("hex");
}

export function isJobId(value: unknown): value is string {
  return typeof value === "string" && value.length <= 80 && JOB_ID.test(value);
}
