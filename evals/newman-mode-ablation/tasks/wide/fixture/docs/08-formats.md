# 08 Output formats

`-F FORMAT` / `--format FORMAT` selects `text` (the default), `csv` or
`json`. The content of a report is the same in every format; only the
presentation differs.

Rules for all formats:

- Output ends with a newline (`\n`) after the last line. Lines end with `\n`.
- No line has trailing spaces.
- Quantities are printed as described in [04-amounts.md](04-amounts.md), with
  the display precision of their commodity. **Text output groups thousands;
  CSV and JSON never do.**

## text

An *amount cell* is the amount (`1,234.50 USD`) right-aligned in
`AMOUNT_WIDTH` (18) characters. A longer amount is not cut.

### balance

One line per row: the amount cell, two spaces, the full account name. Then a
line of 18 `-` characters, then one line per total holding just the amount
cell. If there are no totals, the line after the dashes is a single `0`
right-aligned in 18 characters. A report with no rows still prints the dashes
and the `0`.

```
        200.00 EUR  Assets:Cash
      3,863.45 USD  Assets:Checking
------------------
        200.00 EUR
      3,863.45 USD
```

### register

One line per row, five columns separated by two spaces:

| Column | Layout |
| --- | --- |
| date | 10 characters |
| description | cut to its first 24 characters if longer, then padded with spaces to 24 |
| account | padded with spaces to 32; a longer name is not cut |
| amount | amount cell |
| running total | amount cell, in the same commodity as the amount |

A report with no rows prints nothing at all.

### stats

Six lines, `name: value`, in the order of the table in
[07-reports.md](07-reports.md):

```
transactions: 7
postings: 17
accounts: 9
commodities: EUR, USD
first: 2024-01-01
last: 2024-03-02
```

Commodity codes are joined with a comma and a space. An empty commodity list
and a missing first or last date are printed as `-`.

## csv

A header line, then one line per row. Fields are separated by `,`. A field
that contains a comma, a double quote, or a line break is enclosed in double
quotes, and each double quote inside it is doubled (RFC 4180); other fields
are not quoted. This applies to every field of every report, since
descriptions and account names can contain commas and quotes.

| Report | Header |
| --- | --- |
| balance | `account,commodity,amount` |
| register | `date,description,account,commodity,amount,running` |
| stats | `key,value` |

- balance: one line per row; the totals are not part of the CSV.
- register: the description is complete, not cut to 24 characters.
- stats: six lines whose keys and values are exactly those of the text
  format, so the commodities value is `EUR, USD` as a single field (which
  therefore needs quoting) and missing values are `-`.

A report with no rows is just the header line.

## json

One JSON document followed by a newline. Whitespace inside the document is
free. Quantities are JSON **strings** (`"1234.50"`), so that no decimals are
lost; counts are JSON numbers.

balance:

```json
{
  "rows": [{ "account": "Assets:Cash", "commodity": "EUR", "amount": "200.00" }],
  "totals": [{ "commodity": "EUR", "amount": "200.00" }]
}
```

`totals` is an empty array when there are no totals.

register:

```json
{
  "rows": [
    {
      "date": "2024-01-05",
      "description": "Grocery store",
      "account": "Expenses:Food",
      "commodity": "USD",
      "amount": "45.20",
      "running": "45.20"
    }
  ]
}
```

stats:

```json
{
  "transactions": 7,
  "postings": 17,
  "accounts": 9,
  "commodities": ["EUR", "USD"],
  "first": "2024-01-01",
  "last": "2024-03-02"
}
```

With no transactions, `commodities` is `[]` and `first` and `last` are
`null`.
