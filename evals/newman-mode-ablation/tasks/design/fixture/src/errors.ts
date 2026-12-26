export type JobqErrorCode = "EINVAL" | "ENOTFOUND" | "ESTATE";

export class JobqError extends Error {
  readonly code: JobqErrorCode;

  constructor(code: JobqErrorCode, message: string) {
    super(message);
    this.name = "JobqError";
    this.code = code;
  }
}
