#!/bin/sh
# Pure POSIX native Fate formatter and linter (zero Node, zero npx, zero prettier/eslint).
#
# Usage:
#   sh task/lint.sh           format and lint all Fate sources under deck, task, test, case
#   sh task/lint.sh --check   write nothing; exit 1 if any file is unformatted or has lint issues
set -eu

SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
ROOT=$(dirname -- "$SCRIPT_DIR")
cd "$ROOT"

CHECK=0
for arg in "$@"; do
  case "$arg" in
    --check) CHECK=1 ;;
    *)
      echo "task/lint.sh: unknown argument $arg (only --check)" >&2
      exit 2
      ;;
  esac
done

START=$(date +%s)
FORMAT_ALL=0
FORMAT_BAD=0
LINT_ALL=0
LINT_BAD=0

TARGETS=""
for dir in deck task test case; do
  if [ -d "$dir" ]; then
    TARGETS="$TARGETS $dir"
  fi
done

if [ -z "$TARGETS" ]; then
  echo "task/lint.sh: no Fate source directories found under $ROOT" >&2
  exit 0
fi

if [ "$CHECK" = "1" ]; then
  echo "== fate format --check: nothing written =="
else
  echo "== fate format: formatting Fate sources =="
fi

for dir in $TARGETS; do
  FORMAT_ALL=$((FORMAT_ALL + 1))
  printf '  format %-10s ... ' "$dir"
  if [ "$CHECK" = "1" ]; then
    if sh "$ROOT/task/fate.sh" format --check "$dir" >/dev/null 2>&1; then
      echo "clean"
    else
      FORMAT_BAD=$((FORMAT_BAD + 1))
      echo "unformatted"
    fi
  else
    if sh "$ROOT/task/fate.sh" format "$dir" >/dev/null 2>&1; then
      echo "formatted"
    else
      FORMAT_BAD=$((FORMAT_BAD + 1))
      echo "failed"
    fi
  fi
done

if [ "$CHECK" = "1" ]; then
  echo "== fate lint: checking Fate sources =="
else
  echo "== fate lint: auditing Fate sources =="
fi

for dir in $TARGETS; do
  LINT_ALL=$((LINT_ALL + 1))
  printf '  lint   %-10s ... ' "$dir"
  if sh "$ROOT/task/fate.sh" lint "$dir" >/dev/null 2>&1; then
    echo "clean"
  else
    LINT_BAD=$((LINT_BAD + 1))
    echo "issues"
  fi
done

END=$(date +%s)
echo "== lint complete in $((END - START))s =="

if [ "$CHECK" = "1" ]; then
  echo "lint --check: $FORMAT_BAD of $FORMAT_ALL format chunks unformatted, $LINT_BAD of $LINT_ALL lint chunks with issues"
  if [ "$FORMAT_BAD" -gt 0 ] || [ "$LINT_BAD" -gt 0 ]; then
    exit 1
  fi
fi

if [ "$FORMAT_BAD" -gt 0 ] || [ "$LINT_BAD" -gt 0 ]; then
  exit 1
fi
exit 0
