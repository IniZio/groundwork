# 01 Journal file

The journal is a UTF-8 text file. Lines end with `\n` or `\r\n`; the last line
does not need a line terminator. Line numbers start at 1.

## Line kinds

Each line is exactly one of these:

| Kind | How to recognise it |
| --- | --- |
| blank | empty, or only spaces and tabs |
| top-level comment | first character is `;` or `#` |
| transaction header | first character is not a space or tab, and it is not a top-level comment |
| indented comment | starts with a space or tab, and its first other character is `;` |
| posting | starts with a space or tab, and is neither blank nor an indented comment |

Comments are ignored. An indented comment is allowed anywhere, also outside a
transaction, and does not end a transaction. A blank line, a top-level comment
and a transaction header all end the transaction before them; so does the end
of the file.

## Transaction header

```
DATE [FLAG] [DESCRIPTION]
```

- `DATE` is `YYYY-MM-DD` and must be a real calendar date
  ([06-dates.md](06-dates.md)).
- After the date comes the end of the line or at least one space or tab.
- `FLAG` is a single `*` or `!` followed by the end of the line or at least
  one space or tab. It is stored in `Transaction.flag` (`""` when absent) and
  is not part of the description.
- `DESCRIPTION` is the rest of the line with surrounding whitespace removed.
  It may be empty and may contain any characters, including `;`, `,` and `"`.

A header line that does not begin with ten characters of the shape
`DDDD-DD-DD` (D a digit), followed by whitespace or the end of the line, is
the error `expected a transaction header`. A header with that shape that is
not a real date is the error `invalid date`.

## Posting

```
    ACCOUNT  AMOUNT   ; optional comment
```

1. Everything from the first `;` to the end of the line is a comment and is
   dropped. Then surrounding whitespace is removed.
2. The account name ends at the first run of **two or more spaces**, or at
   the first tab. What follows, if anything, is the amount. A single space
   does not end the account name, because account names may contain single
   spaces ([02-accounts.md](02-accounts.md)).
3. If there is no such separator the whole text is the account name and the
   amount is *elided* ([03-balancing.md](03-balancing.md)).
4. The amount is `QUANTITY COMMODITY`: a quantity as defined in
   [04-amounts.md](04-amounts.md), one or more spaces, and a commodity code of
   1 to 8 capital letters `A`-`Z`. Anything else is the error
   `invalid amount`. `1,000.00 USD`, `$5`, `5` and `5 usd` are all invalid.
5. An account name that is not valid is the error `invalid account name`.
6. A posting that does not belong to a transaction (there is no open
   transaction above it) is the error `posting outside of a transaction`.

Every posting remembers the line it was read from in `Posting.line`.

## Errors

The journal is read once from top to bottom. A transaction is checked against
the rules of [03-balancing.md](03-balancing.md) at the moment it ends, before
the next line is looked at. The first problem found in that single pass is
the one that is reported, and reading stops there. A line-level problem
(header or posting) is reported with the number of that line; a problem with
a transaction as a whole is reported with the line number of its header.

For example, if the transaction that starts on line 3 does not balance and
line 40 has an invalid amount, the error is the one on line 3.

See [11-errors.md](11-errors.md) for the exact message texts and layout.
