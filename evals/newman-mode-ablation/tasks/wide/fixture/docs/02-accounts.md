# 02 Accounts

## Names

An account name is one or more *segments* joined by `:`, for example
`Assets:Bank:Checking`. A segment is one or more words separated by single
spaces; a word is any run of characters other than whitespace, `:` and `;`.
So `Expenses:Eating Out` and `Expenses:R&D,Misc` are valid, and `Assets:`,
`:Assets` and `Assets::Bank` are not (empty segment).

Names are case-sensitive: `Expenses:Food` and `Expenses:food` are different
accounts.

## The tree

Accounts form a tree. `Assets:Bank` is the parent of `Assets:Bank:Checking`
and an ancestor of everything below it. An account exists in the tree as soon
as it, or one of its descendants, has a posting; it does not have to be posted
to directly. The *depth* of an account is its number of segments
(`Assets` is 1, `Assets:Bank:Checking` is 3).

## Order

Wherever accounts are listed they are in *account order*:

- Compare the two names segment by segment, from the left.
- At the first position where the segments differ, the account whose segment
  is smaller comes first. Segments are compared as plain strings by UTF-16
  code unit (the JavaScript `<` operator on strings): capital letters come
  before small letters, and no locale rules are applied.
- If one name runs out of segments first, it is a prefix of the other and
  comes first.

The effect is that an account is always immediately followed by its own
subtree. Note that this is **not** the same as comparing the full names as
strings:

```
Assets
Assets:Bank
Assets:Bank:Checking
Assets:Bank2
Expenses:Zoo
Expenses:food
```

`compareAccounts(a, b)` implements this order: negative when `a` comes first,
positive when `b` comes first, `0` when equal. It can be passed to
`Array.prototype.sort`.

## Matching

Reports take zero or more account arguments. Each argument is an account
name used as a prefix **on segment boundaries**: the argument `Assets:Bank`
matches `Assets:Bank` itself and every account below it, such as
`Assets:Bank:Checking`. It does not match `Assets:Bank2` and it does not
match `Assets`. Matching is case-sensitive.

With several arguments an account matches if any of them matches. With no
arguments every account matches.

`accountMatches(account, prefixes)` implements this.
