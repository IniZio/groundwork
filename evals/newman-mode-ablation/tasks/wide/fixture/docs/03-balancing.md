# 03 Balancing

Every transaction must balance. The check happens when the transaction ends
(see [01-journal.md](01-journal.md)) and its rules are applied in this order;
the first one that fails is the error, reported at the line of the transaction
header.

1. A transaction has at least two postings.
   Otherwise: `transaction needs at least two postings`.
2. At most one posting has an elided amount.
   Otherwise: `only one posting may omit its amount`.
3. Add up the explicit amounts per commodity, exactly, in micros. The sums
   that are not zero are the *residual*.
   - No elided posting: the residual must be empty.
     Otherwise: `transaction does not balance`.
   - One elided posting: the residual must not be empty.
     Otherwise: `nothing to infer for the elided amount`.

There is no tolerance. `0.001 USD` off is not balanced.

## Filling in the elided amount

The elided posting receives the negated residual.

When the residual has one commodity, the posting simply gets that amount:

```
2024-01-05 Groceries
    Expenses:Food     45.20 USD
    Assets:Checking               ; becomes -45.20 USD
```

When the residual has several commodities, the elided posting is replaced, at
its position in the transaction, by one posting per residual commodity, in
ascending order of commodity code. All of them have the account and the
`line` of the elided posting.

```
2024-02-08 Cash withdrawal
    Assets:Cash        300.00 EUR
    Assets:Checking   -330.00 USD
    Equity:Conversion             ; becomes -300.00 EUR, then 330.00 USD
```

After loading, that transaction has four postings, and every report and count
sees four.

This is also how to write a currency exchange: each commodity balances on its
own, with an equity account taking the other side.
