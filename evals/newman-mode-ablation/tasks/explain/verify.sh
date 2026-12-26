#!/usr/bin/env bash
set -u
export PATH=/usr/bin:$PATH
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
FIX="$DIR/fixture"
HIST="$FIX/history"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
export GIT_CEILING_DIRECTORIES="$TMP"
status=0

series=ok
cp -r "$HIST/before" "$TMP/work"
count=0
for patch in "$HIST"/[0-9]*.patch; do
  count=$((count + 1))
  if ! (cd "$TMP/work" && git apply "$patch") >&2; then
    echo "patch does not apply: $patch" >&2
    series=FAILED
    break
  fi
done
if [ "$count" -lt 6 ] || [ "$count" -gt 8 ]; then
  echo "expected 6-8 patches, found $count" >&2
  series=FAILED
fi
mkdir "$TMP/after"
(cd "$FIX" && tar cf - --exclude=./history --exclude=./REPORT.md --exclude=./tests-hidden --exclude=./node_modules .) | tar xf - -C "$TMP/after"
if ! diff -r "$TMP/work" "$TMP/after" >&2; then
  echo "patched tree differs from the fixture tree" >&2
  series=FAILED
fi
echo "SERIES $series"
[ "$series" = ok ] || status=1

out="$(cd "$TMP/after" && bun test 2>&1)"
code=$?
pass="$(printf '%s\n' "$out" | sed -n 's/^ *\([0-9][0-9]*\) pass$/\1/p' | tail -1)"
fail="$(printf '%s\n' "$out" | sed -n 's/^ *\([0-9][0-9]*\) fail$/\1/p' | tail -1)"
pass="${pass:-0}"
fail="${fail:-0}"
echo "VISIBLE $pass/$((pass + fail))"
if [ "$code" -ne 0 ] || [ "$fail" -ne 0 ] || [ "$pass" -eq 0 ]; then
  printf '%s\n' "$out" >&2
  status=1
fi

if bun "$DIR/check-rubric.mjs" "$DIR/hidden/rubric.json" "$FIX" >&2; then
  echo "RUBRIC ok"
else
  echo "RUBRIC FAILED"
  status=1
fi

for report in "$DIR/reference/REPORT.md" "$DIR/naive/REPORT.md"; do
  if [ ! -s "$report" ]; then
    echo "missing $report" >&2
    status=1
  fi
done

exit $status
