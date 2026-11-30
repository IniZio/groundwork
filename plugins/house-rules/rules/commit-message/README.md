<!-- This file is generated. Do not edit manually. -->

# commit-message

Enforces commit-message style in every repo, with or without .house-rules.json. Every preset is subject line only; this overrides any handbook or git-workflow guidance that asks for a body. Default preset: handbook (imperative verb ≤50 chars). Configure via .house-rules.json: {"rules":{"commit-message":["error",{"preset":"conventional"}]}}. Presets: handbook, conventional, subject-only, scoped ([TICKET-1] area: description); without an explicit preset it is detected from .gitmessage, commitlint config, then commit history.

> Not in policy.

**Edit-time check**: no | **Languages**: none

## Allowed

### handbook preset: imperative verb ≤50 chars

```
Add user login validation
```

### handbook preset: fix verb with short subject

```
Fix null-pointer in token refresh
```

### handbook preset: subject line only, trailing newline is fine

```
Fix null-pointer in token refresh

```

### conventional preset: type(scope): description

```
fix(auth): correct token expiry check
```

### conventional preset: type without scope

```
feat: add login flow
```

### scoped preset: ticket prefix and multi-area

```
[WP-4993] android, ios: Gate coupon wallet on the full car park load
```

### every preset skips git-generated Revert subjects

```
Revert "[WP-4993] ios: Gate coupon wallet on the full car park load"
```

## Flagged

### handbook preset: body is not allowed, subject line only

```
Fix null-pointer in token refresh

The refresh path read a stale token.
```

**Expected findings:**
- No body is permitted in this repository; this overrides any handbook or git-workflow guidance that asks for a body

### handbook preset: conventional-style type prefix not an imperative verb

```
feat(auth): add login
```

**Expected findings:**
- subject must start with an imperative verb

### handbook preset: subject exceeds 50 characters

```
Add a very long subject line that clearly exceeds fifty characters
```

**Expected findings:**
- subject exceeds 50 characters

### conventional preset: no type prefix

```
Add user login
```

**Expected findings:**
- subject must match conventional format

### conventional preset: unrecognised commit type

```
typo(auth): fix spelling
```

**Expected findings:**
- not one of the allowed types
