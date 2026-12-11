## Why

Unit prices can hold 3 decimals. Order Detail and Order Edit showed the unit price with 2 decimals and the line amount with 1. A correct order of `1.125` x 3 read `1.13` and `3.4`.

## What changed

<!-- no picture: three pages changed number format and their relations stayed the same -->

- [`orderDetail.jsp`](https://github.com/o/shop/blob/6406f636/web/admin/order/orderDetail.jsp#L54-L57) formats Unit Price and Amount with 3 decimals.
- [`orderEdit.jsp`](https://github.com/o/shop/blob/6406f636/web/admin/order/orderEdit.jsp#L50-L53) does the same.
- [`pickup/orderResult.jsp`](https://github.com/o/shop/blob/91e9cd9a/web/admin/pickup/orderResult.jsp#L33-L35) formats the unit price with 3 decimals.

## Blast Radius

Display only, on three admin pages. Stored values and saving are unchanged.

## Verification

- The real app ran in Docker.

  ```
  before  Order Detail  3 1.13 3.4
  after   Order Detail  3 1.125 3.375
  ```

- Not run. Saving from Order Edit, because only display changed.
