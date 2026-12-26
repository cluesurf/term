#!/bin/sh
# Pure POSIX native-first Term task runner (zero Node on the native path).
# Priority:
#   1. Explicit FATE_NATIVE_DRIVER (or TERM_NATIVE_DRIVER) binary when set and executable
#   2. Verified fresh host/native/fate(.exe) (checking compiler sources rather than raw line.js mtime)
#   3. Native `fate`/`term` on PATH (when TERM_VERIFY_STRICT != 1 and TERM_REQUIRE_NATIVE != 1)
#   4. Optional last-resort bootstrap fallback to host/line.js ONLY when no native binary is available
# Usage: sh task/run.sh <task.fate> [-- <verb> [args...]]
set -eu

SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
ROOT=$(dirname -- "$SCRIPT_DIR")

if [ $# -lt 1 ]; then
  echo "usage: sh task/run.sh <task.term> [-- <verb> [args...]]" >&2
  exit 2
fi

ROOT_OVERRIDE="${FATE_ROOT:-${TERM_ROOT:-$ROOT}}"
export TERM_ROOT="$ROOT_OVERRIDE"
if [ -n "${FATE_ROOT:-}" ]; then
  export FATE_ROOT="$ROOT_OVERRIDE"
fi

TARGET=$1
shift
case "$TARGET" in
  /*) ;;
  *)
    if [ ! -e "$TARGET" ] && [ -e "$ROOT/$TARGET" ]; then
      TARGET="$ROOT/$TARGET"
    fi
    ;;
esac
case "$TARGET" in
  *.tree)
    FATE_ALT="${TARGET%.tree}.fate"
    TERM_ALT="${TARGET%.tree}.term"
    if [ -e "$FATE_ALT" ]; then
      TARGET="$FATE_ALT"
    elif [ -e "$TERM_ALT" ]; then
      TARGET="$TERM_ALT"
    fi
    ;;
  *.term)
    if [ ! -e "$TARGET" ]; then
      FATE_ALT="${TARGET%.term}.fate"
      if [ -e "$FATE_ALT" ]; then
        TARGET="$FATE_ALT"
      fi
    fi
    ;;
  *.fate)
    if [ ! -e "$TARGET" ]; then
      TERM_ALT="${TARGET%.fate}.term"
      if [ -e "$TERM_ALT" ]; then
        TARGET="$TERM_ALT"
      fi
    fi
    ;;
esac

STRICT="${FATE_VERIFY_STRICT:-${TERM_VERIFY_STRICT:-0}}"
REQUIRE_NATIVE="${FATE_REQUIRE_NATIVE:-${TERM_REQUIRE_NATIVE:-0}}"
FORCE_NODE="${FATE_RELEASE_FORCE_NODE:-${TERM_RELEASE_FORCE_NODE:-0}}"
NATIVE_DRIVER="${FATE_NATIVE_DRIVER:-${TERM_NATIVE_DRIVER:-}}"

sha256_file() {
  if [ ! -f "$1" ]; then
    printf ''
    return 0
  fi
  if command -v shasum >/dev/null 2>&1; then
    shasum -a 256 -- "$1" 2>/dev/null | awk '{print $1}'
  elif command -v sha256sum >/dev/null 2>&1; then
    sha256sum -- "$1" 2>/dev/null | awk '{print $1}'
  elif command -v openssl >/dev/null 2>&1; then
    openssl dgst -sha256 "$1" 2>/dev/null | awk '{print $NF}'
  else
    printf ''
  fi
}

# Read flat JSON fields with pure POSIX awk (handles compact and multi-line JSON).
json_is_valid_object() {
  awk '
    BEGIN { buf = "" }
    { buf = buf $0 "\n" }
    END {
      gsub(/^[[:space:]]+|[[:space:]]+$/, "", buf)
      if (substr(buf, 1, 1) == "{" && substr(buf, length(buf), 1) == "}") exit 0
      exit 1
    }
  ' "$1" 2>/dev/null
}

json_schema_value() {
  awk '
    BEGIN { buf = "" }
    { buf = buf $0 " " }
    END {
      if (match(buf, /"schema"[[:space:]]*:[[:space:]]*[0-9]+/)) {
        s = substr(buf, RSTART, RLENGTH)
        sub(/^"schema"[[:space:]]*:[[:space:]]*/, "", s)
        print s
      }
    }
  ' "$1" 2>/dev/null
}

json_string_field() {
  awk -v key="$2" '
    BEGIN { buf = "" }
    { buf = buf $0 " " }
    END {
      pat = "\"" key "\"[[:space:]]*:[[:space:]]*\"[^\"]*\""
      if (match(buf, pat)) {
        s = substr(buf, RSTART, RLENGTH)
        sub("^\\\"" key "\\\"[[:space:]]*:[[:space:]]*\\\"", "", s)
        sub("\\\"$", "", s)
        print s
      }
    }
  ' "$1" 2>/dev/null
}

json_section_body() {
  awk -v sec="$2" '
    BEGIN { buf = "" }
    { buf = buf $0 " " }
    END {
      pat = "\"" sec "\"[[:space:]]*:[[:space:]]*\\{"
      if (!match(buf, pat)) exit 0
      rest = substr(buf, RSTART + RLENGTH)
      depth = 1
      out = ""
      in_str = 0
      esc = 0
      n = length(rest)
      for (i = 1; i <= n; i++) {
        ch = substr(rest, i, 1)
        if (in_str) {
          out = out ch
          if (esc) { esc = 0 }
          else if (ch == "\\") { esc = 1 }
          else if (ch == "\"") { in_str = 0 }
        } else {
          if (ch == "\"") { in_str = 1; out = out ch }
          else if (ch == "{") { depth++; out = out ch }
          else if (ch == "}") {
            depth--
            if (depth == 0) break
            out = out ch
          } else {
            out = out ch
          }
        }
      }
      print out
    }
  ' "$1" 2>/dev/null
}

json_section_string() {
  body=$(json_section_body "$1" "$2")
  if [ -z "$body" ]; then
    printf ''
    return 0
  fi
  printf '%s\n' "$body" | awk -v key="$3" '
    {
      s = $0
      while (match(s, /"[^"]+"[[:space:]]*:[[:space:]]*"[^"]*"/)) {
        pair = substr(s, RSTART, RLENGTH)
        s = substr(s, RSTART + RLENGTH)
        k = pair
        sub(/^"/, "", k)
        sub(/".*$/, "", k)
        if (k == key) {
          v = pair
          sub(/^"[^"]+"[[:space:]]*:[[:space:]]*"/, "", v)
          sub(/"$/, "", v)
          print v
          exit 0
        }
      }
    }
  '
}

json_section_pairs() {
  body=$(json_section_body "$1" "$2")
  if [ -z "$body" ]; then
    return 0
  fi
  printf '%s\n' "$body" | awk '
    {
      s = $0
      while (match(s, /"[^"]+"[[:space:]]*:[[:space:]]*"[^"]*"/)) {
        pair = substr(s, RSTART, RLENGTH)
        s = substr(s, RSTART + RLENGTH)
        k = pair
        sub(/^"/, "", k)
        sub(/".*$/, "", k)
        v = pair
        sub(/^"[^"]+"[[:space:]]*:[[:space:]]*"/, "", v)
        sub(/"$/, "", v)
        printf "%s\t%s\n", k, v
      }
    }
  '
}

NATIVE_BIN=""
NATIVE_REL=""
if [ -x "$ROOT/host/native/fate" ]; then
  NATIVE_BIN="$ROOT/host/native/fate"
  NATIVE_REL="host/native/fate"
elif [ -x "$ROOT/host/native/fate.exe" ]; then
  NATIVE_BIN="$ROOT/host/native/fate.exe"
  NATIVE_REL="host/native/fate.exe"
elif [ -x "$ROOT/host/native/term" ]; then
  NATIVE_BIN="$ROOT/host/native/term"
  NATIVE_REL="host/native/term"
elif [ -x "$ROOT/host/native/term.exe" ]; then
  NATIVE_BIN="$ROOT/host/native/term.exe"
  NATIVE_REL="host/native/term.exe"
fi

resolve_port_manifest() {
  if [ -f "$ROOT/.base/@fate/code/port-build.json" ]; then
    printf '%s' "$ROOT/.base/@fate/code/port-build.json"
  else
    printf '%s' "$ROOT/.base/@fate/code/port-build.json"
  fi
}

compiler_sources_newer_than() {
  ref_bin="$1"
  for src_dir in "$ROOT/deck/compiler/code" "$ROOT/deck/command/code" "$ROOT/deck/base/code"; do
    if [ -d "$src_dir" ]; then
      newer_hit=$(find "$src_dir" -type f \( -name '*.fate' -o -name '*.term' -o -name '*.tree' \) -newer "$ref_bin" -print 2>/dev/null | head -n 1 || true)
      if [ -n "$newer_hit" ]; then
        return 0
      fi
    fi
  done
  return 1
}

check_native_freshness() {
  native_manifest="$ROOT/host/native/artifact-manifest.json"
  port_manifest=$(resolve_port_manifest)
  node_manifest="$ROOT/host/artifact-manifest.json"
  current_port_hash=$(sha256_file "$port_manifest")

  if [ ! -f "$native_manifest" ]; then
    if [ "$STRICT" = "1" ] && [ -f "$ROOT/host/line.js" ] && [ -f "$node_manifest" ]; then
      echo "task/run.sh: $NATIVE_REL has no artifact-manifest.json under FATE_VERIFY_STRICT/TERM_VERIFY_STRICT=1; checking host/line.js instead" >&2
      return 10
    fi
    if [ "$STRICT" = "1" ]; then
      echo "task/run.sh: $NATIVE_REL is missing host/native/artifact-manifest.json under FATE_VERIFY_STRICT/TERM_VERIFY_STRICT=1. Run: pnpm run make:native or pnpm run make:cli" >&2
      return 3
    fi
    if compiler_sources_newer_than "$NATIVE_BIN"; then
      return 10
    fi
    return 0
  fi

  if ! json_is_valid_object "$native_manifest"; then
    echo "task/run.sh: host/native/artifact-manifest.json is unreadable" >&2
    return 10
  fi

  schema_val=$(json_schema_value "$native_manifest")
  expected_bin_hash=$(json_section_string "$native_manifest" "outputHashes" "$NATIVE_REL")
  if [ -z "$expected_bin_hash" ]; then
    expected_bin_hash=$(json_section_string "$native_manifest" "outputHashes" "host/native/fate")
  fi
  if [ -z "$expected_bin_hash" ]; then
    expected_bin_hash=$(json_section_string "$native_manifest" "outputHashes" "host/native/term")
  fi
  actual_bin_hash=$(sha256_file "$NATIVE_BIN")

  if [ "$schema_val" != "1" ] || { [ -n "$expected_bin_hash" ] && [ "$expected_bin_hash" != "$actual_bin_hash" ]; }; then
    echo "task/run.sh: $NATIVE_REL hash does not match host/native/artifact-manifest.json; falling back to fresh host/line.js" >&2
    return 10
  fi

  manifest_port_hash=$(json_string_field "$native_manifest" "portManifestHash")
  if [ -n "$current_port_hash" ] && [ -n "$manifest_port_hash" ] && [ "$manifest_port_hash" != "$current_port_hash" ]; then
    if [ "$STRICT" = "1" ] || compiler_sources_newer_than "$NATIVE_BIN"; then
      echo "task/run.sh: $NATIVE_REL is stale relative to compiler sources or port-build.json; using fresh host/line.js" >&2
      return 10
    fi
  fi

  return 0
}

check_node_freshness() {
  manifest_path="$ROOT/host/artifact-manifest.json"
  line_path="$ROOT/host/line.js"
  port_manifest=$(resolve_port_manifest)

  if [ ! -f "$manifest_path" ]; then
    echo "task/run.sh: host/artifact-manifest.json is missing under TERM_VERIFY_STRICT=1. Run: pnpm run make:cli" >&2
    return 3
  fi

  if ! json_is_valid_object "$manifest_path"; then
    echo "task/run.sh: host/artifact-manifest.json is unreadable. Run: pnpm run make:cli" >&2
    return 3
  fi

  schema_val=$(json_schema_value "$manifest_path")
  if [ "$schema_val" != "1" ]; then
    echo "task/run.sh: host/artifact-manifest.json has unsupported schema. Run: pnpm run make:cli" >&2
    return 3
  fi

  expected_line_hash=$(json_section_string "$manifest_path" "outputHashes" "host/line.js")
  actual_line_hash=$(sha256_file "$line_path")
  if [ -z "$expected_line_hash" ] || [ "$expected_line_hash" != "$actual_line_hash" ]; then
    echo "task/run.sh: host/line.js does not match host/artifact-manifest.json (stale CLI bundle). Run: pnpm run make:cli" >&2
    return 3
  fi

  current_port_hash=$(sha256_file "$port_manifest")
  manifest_port_hash=$(json_string_field "$manifest_path" "portManifestHash")
  if [ -n "$current_port_hash" ] && [ "$manifest_port_hash" != "$current_port_hash" ]; then
    echo "task/run.sh: host/line.js is stale relative to .base/@fate/code/port-build.json. Run: pnpm run make:cli" >&2
    return 3
  fi

  entry_pairs=$(json_section_pairs "$manifest_path" "entryHashes")
  if [ -n "$entry_pairs" ]; then
    OLD_IFS=$IFS
    IFS='
'
    for pair_line in $entry_pairs; do
      entry_rel=$(printf '%s' "$pair_line" | awk -F '\t' '{print $1}')
      expected_entry_hash=$(printf '%s' "$pair_line" | awk -F '\t' '{print $2}')
      if [ -n "$entry_rel" ] && [ -n "$expected_entry_hash" ] && [ -f "$ROOT/$entry_rel" ]; then
        actual_entry_hash=$(sha256_file "$ROOT/$entry_rel")
        if [ "$actual_entry_hash" != "$expected_entry_hash" ]; then
          IFS=$OLD_IFS
          echo "task/run.sh: host/line.js is stale relative to $entry_rel. Run: pnpm run make:cli" >&2
          return 3
        fi
      fi
    done
    IFS=$OLD_IFS
  fi

  return 0
}

# 0. Explicit FATE_NATIVE_DRIVER override (unless forced to Node)
if [ "$FORCE_NODE" != "1" ] && [ -n "$NATIVE_DRIVER" ]; then
  if [ -x "$NATIVE_DRIVER" ]; then
    exec "$NATIVE_DRIVER" run "$TARGET" "$@"
  fi
  echo "task/run.sh: FATE_NATIVE_DRIVER ($NATIVE_DRIVER) is not executable" >&2
  if [ "$REQUIRE_NATIVE" = "1" ] || [ "$STRICT" = "1" ]; then
    exit 3
  fi
fi

# 1. Preferred path: verified native binary (zero Node, unless forced to Node)
if [ "$FORCE_NODE" != "1" ] && [ -n "$NATIVE_BIN" ]; then
  NATIVE_STATUS=0
  check_native_freshness || NATIVE_STATUS=$?
  if [ "$NATIVE_STATUS" -eq 0 ]; then
    exec "$NATIVE_BIN" run "$TARGET" "$@"
  elif [ "$NATIVE_STATUS" -eq 10 ] && [ "$REQUIRE_NATIVE" = "1" ]; then
    echo "task/run.sh: TERM_REQUIRE_NATIVE=1 refused stale host/native/term. Run: pnpm run make:native" >&2
    exit 3
  elif [ "$NATIVE_STATUS" -ne 10 ]; then
    exit "$NATIVE_STATUS"
  fi
fi

if [ "$FORCE_NODE" != "1" ] && [ "$REQUIRE_NATIVE" = "1" ]; then
  echo "task/run.sh: TERM_REQUIRE_NATIVE=1 requires a fresh host/native/term binary. Run: pnpm run make:native" >&2
  exit 3
fi

# 2. Fresh workspace host/line.js (preferred over an older global `term` on PATH)
if [ -f "$ROOT/host/line.js" ] && command -v node >/dev/null 2>&1; then
  if [ "$FORCE_NODE" = "1" ]; then
    exec node "$ROOT/host/line.js" run "$TARGET" "$@"
  elif [ "$STRICT" = "1" ]; then
    check_node_freshness || exit $?
    exec node "$ROOT/host/line.js" run "$TARGET" "$@"
  elif [ "${NATIVE_STATUS:-0}" -eq 10 ] || check_node_freshness >/dev/null 2>&1; then
    exec node "$ROOT/host/line.js" run "$TARGET" "$@"
  fi
fi

# 3. Native `fate` or `term` on PATH when non-strict and no fresh workspace executable exists
if [ "$STRICT" != "1" ]; then
  if command -v fate >/dev/null 2>&1; then
    exec fate run "$TARGET" "$@"
  elif command -v term >/dev/null 2>&1; then
    exec term run "$TARGET" "$@"
  fi
fi

# 4. Last-resort fallback: host/line.js or error
if [ -f "$ROOT/host/line.js" ]; then
  if [ "$STRICT" = "1" ]; then
    check_node_freshness || exit $?
  fi
  if command -v node >/dev/null 2>&1; then
    exec node "$ROOT/host/line.js" run "$TARGET" "$@"
  fi
  echo "task/run.sh: no native fate/term binary found and optional fallback node binary is unavailable. Run: pnpm run make:native" >&2
  exit 1
elif [ "$STRICT" = "1" ]; then
  echo "task/run.sh: FATE_VERIFY_STRICT/TERM_VERIFY_STRICT=1 refuses PATH fallback and no workspace executable was found (checked host/native/fate, host/native/term, and host/line.js). Run: pnpm run make:native or pnpm run make:cli" >&2
  exit 3
else
  echo "task/run.sh: no executable found (checked host/native/fate, host/native/term, fate/term on PATH, and host/line.js). Run: pnpm make:native" >&2
  exit 1
fi
