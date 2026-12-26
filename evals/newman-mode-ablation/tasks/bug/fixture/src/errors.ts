export class InventoryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }
}

export class UnknownItemError extends InventoryError {
  constructor(readonly sku: string, readonly warehouse: string) {
    super("no stock record for " + sku + " in " + warehouse);
  }
}

export class UnknownHoldError extends InventoryError {
  constructor(readonly holdId: string) {
    super("no such hold: " + holdId);
  }
}

export class InsufficientStockError extends InventoryError {
  constructor(
    readonly sku: string,
    readonly warehouse: string,
    readonly requested: number,
    readonly available: number,
  ) {
    super("cannot reserve " + requested + " of " + sku + " in " + warehouse + ": only " + available + " available");
  }
}

export class InvalidQuantityError extends InventoryError {
  constructor(readonly qty: number) {
    super("quantity must be a positive integer, got " + qty);
  }
}

export class TransientStoreError extends InventoryError {}

export class ConflictError extends InventoryError {
  constructor(key: string, expected: number, actual: number) {
    super("version conflict on " + key + ": wrote against " + expected + ", store has " + actual);
  }
}
