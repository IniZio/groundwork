import { expect, test } from "bun:test";
import { AMOUNT_WIDTH, DEFAULT_PRECISION, LedgerError, MICROS } from "../src/types";

test("LedgerError message layout", () => {
  expect(new LedgerError("a.journal", 12, "invalid amount").message).toBe("a.journal:12: invalid amount");
  expect(new LedgerError("a.journal", null, "cannot read file").message).toBe("a.journal: cannot read file");
});

test("shared constants", () => {
  expect(MICROS).toBe(1000000);
  expect(DEFAULT_PRECISION).toBe(2);
  expect(AMOUNT_WIDTH).toBe(18);
});
