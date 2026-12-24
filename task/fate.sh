#!/bin/sh
# Pure POSIX native-first Fate CLI wrapper (zero Node on the native path).
# Priority:
#   1. Workspace native binary host/native/fate(.exe) (fallback host/native/term(.exe))
#   2. Installed native `fate` on PATH (when FATE_VERIFY_STRICT != 1 and FATE_REQUIRE_NATIVE != 1)
#   3. Optional last-resort fallback to `node host/line.js` ONLY if no native binary exists
# Usage: sh task/fate.sh <verb> [args...]
set -eu

SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
ROOT=$(dirname -- "$SCRIPT_DIR")

ROOT_OVERRIDE="${FATE_ROOT:-${TERM_ROOT:-$ROOT}}"
export FATE_ROOT="$ROOT_OVERRIDE"
export TERM_ROOT="$ROOT_OVERRIDE"

STRICT="${FATE_VERIFY_STRICT:-${TERM_VERIFY_STRICT:-0}}"
REQUIRE_NATIVE="${FATE_REQUIRE_NATIVE:-${TERM_REQUIRE_NATIVE:-0}}"

if [ -x "$ROOT/host/native/fate" ]; then
  exec "$ROOT/host/native/fate" "$@"
elif [ -x "$ROOT/host/native/fate.exe" ]; then
  exec "$ROOT/host/native/fate.exe" "$@"
elif [ -x "$ROOT/host/native/term" ]; then
  exec "$ROOT/host/native/term" "$@"
elif [ -x "$ROOT/host/native/term.exe" ]; then
  exec "$ROOT/host/native/term.exe" "$@"
fi

if [ "$REQUIRE_NATIVE" = "1" ]; then
  echo "task/fate.sh: FATE_REQUIRE_NATIVE=1 requires host/native/fate. Run: pnpm run make:native" >&2
  exit 3
fi

if [ "$STRICT" != "1" ]; then
  if command -v fate >/dev/null 2>&1; then
    exec fate "$@"
  elif command -v term >/dev/null 2>&1; then
    exec term "$@"
  fi
fi

if [ -f "$ROOT/host/line.js" ] && command -v node >/dev/null 2>&1; then
  exec node "$ROOT/host/line.js" "$@"
fi

if [ "$STRICT" = "1" ]; then
  echo "task/fate.sh: FATE_VERIFY_STRICT=1 refuses PATH fallback and no workspace Fate executable was found." >&2
  exit 3
fi

echo "task/fate.sh: no Fate executable found (checked host/native/fate, fate on PATH, and host/line.js). Run: pnpm make:native" >&2
exit 1
