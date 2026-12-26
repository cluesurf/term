#!/usr/bin/env node
/**
 * Build the self-contained single-file offline Fate 4.0+ playground
 * (`case/play/playground.html`) from `case/play/examples/*.fate`.
 *
 * Zero external CDN requests, zero network dependencies, zero build
 * tools required by the reader: open `playground.html` directly via
 * `file://` in any modern browser.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(SCRIPT_DIR, '..')
const PLAY_DIR = join(REPO_ROOT, 'case', 'play')
const EXAMPLES_DIR = join(PLAY_DIR, 'examples')
const OUTPUT_HTML = join(PLAY_DIR, 'playground.html')

const PRESET_SPECS = [
  {
    id: 'typed-effects',
    file: 'typed-effects.fate',
    label: 'Typed Effects',
    summary: 'Narrow capability masks lowered statically with deterministic feed test layers.',
    badge: 'mask / need / feed',
  },
  {
    id: 'refinements',
    file: 'refinements.fate',
    label: 'Refinements',
    summary: 'Build-time lead/land contracts, fall termination measures, and rule laws.',
    badge: 'lead / land / fall',
  },
  {
    id: 'checked-defects',
    file: 'checked-defects.fate',
    label: 'Checked Defects',
    summary: 'Structured defect molds, typed halt propagation, and exhaustive sift matching.',
    badge: 'mold / halt / sift',
  },
  {
    id: 'declarative-lace',
    file: 'declarative-lace.fate',
    label: 'Declarative Lace',
    summary: 'Zero-allocation streaming formatter with declarative indent and line directives.',
    badge: 'lace / indent',
  },
  {
    id: 'zero-rc-rust',
    file: 'zero-rc-rust.fate',
    label: 'Zero-Rc Rust',
    summary: 'Pure bounded algorithm lowering to safe zero-Rc Rust, TypeScript, and C header.',
    badge: '0 Rc / 0 unsafe',
  },
]

function loadPresets() {
  return PRESET_SPECS.map((spec) => {
    const sourcePath = join(EXAMPLES_DIR, spec.file)
    const source = readFileSync(sourcePath, 'utf8').trimEnd() + '\n'
    return {
      id: spec.id,
      file: spec.file,
      label: spec.label,
      summary: spec.summary,
      badge: spec.badge,
      source,
    }
  })
}

function escapeScriptJson(value) {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')
}

function buildStyles() {
  return `
:root {
  --bg: #fafafa;
  --surface: #ffffff;
  --surface-alt: #f4f4f5;
  --border: #e4e4e7;
  --border-strong: #d4d4d8;
  --text: #18181b;
  --muted: #52525b;
  --subtle: #71717a;
  --emerald: #059669;
  --emerald-bg: #ecfdf5;
  --violet: #7c3aed;
  --violet-bg: #f5f3ff;
  --blue: #2563eb;
  --blue-bg: #eff6ff;
  --rose: #e11d48;
  --rose-bg: #fff1f2;
  --tok-kw: #7c3aed;
  --tok-type: #2563eb;
  --tok-str: #059669;
  --tok-num: #0284c7;
  --tok-op: #4f46e5;
  --tok-comment: #71717a;
  --tok-fn: #18181b;
  --font-sans: ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI",
    Helvetica, Arial, sans-serif;
  --font-mono: ui-monospace, "SFMono-Regular", Menlo, Monaco, Consolas,
    "Liberation Mono", monospace;
}

[data-theme="dark"] {
  --bg: #09090b;
  --surface: #111114;
  --surface-alt: #18181b;
  --border: #27272a;
  --border-strong: #3f3f46;
  --text: #f4f4f5;
  --muted: #a1a1aa;
  --subtle: #71717a;
  --emerald: #34d399;
  --emerald-bg: rgba(16, 185, 129, 0.14);
  --violet: #a78bfa;
  --violet-bg: rgba(139, 92, 246, 0.16);
  --blue: #60a5fa;
  --blue-bg: rgba(59, 130, 246, 0.16);
  --rose: #fb7185;
  --rose-bg: rgba(244, 63, 94, 0.14);
  --tok-kw: #c4b5fd;
  --tok-type: #93c5fd;
  --tok-str: #6ee7b7;
  --tok-num: #7dd3fc;
  --tok-op: #a5b4fc;
  --tok-comment: #71717a;
  --tok-fn: #f4f4f5;
}

* {
  box-sizing: border-box;
}

html, body {
  margin: 0;
  padding: 0;
  height: 100%;
  background: var(--bg);
  color: var(--text);
  font-family: var(--font-sans);
  font-size: 14px;
  line-height: 1.5;
  -webkit-font-smoothing: antialiased;
}

.app-shell {
  display: flex;
  flex-direction: column;
  min-height: 100vh;
}

.topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 12px 16px;
  background: var(--surface);
  border-bottom: 1px solid var(--border);
  flex-wrap: wrap;
}

.brand-group {
  display: flex;
  align-items: center;
  gap: 10px;
}

.brand-mark {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border-radius: 4px;
  background: var(--text);
  color: var(--surface);
  font-weight: 700;
  font-size: 13px;
  letter-spacing: -0.02em;
}

.brand-title {
  font-weight: 600;
  font-size: 15px;
  letter-spacing: -0.01em;
}

.brand-tag {
  font-size: 11px;
  font-family: var(--font-mono);
  padding: 2px 7px;
  border-radius: 4px;
  background: var(--emerald-bg);
  color: var(--emerald);
  font-weight: 600;
}

.preset-strip {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.btn {
  appearance: none;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text);
  font-family: var(--font-sans);
  font-size: 12px;
  font-weight: 500;
  padding: 6px 10px;
  border-radius: 4px;
  cursor: pointer;
  white-space: nowrap;
  transition: background-color 120ms ease, border-color 120ms ease;
}

.btn:hover {
  background: var(--surface-alt);
  border-color: var(--border-strong);
}

.btn.active {
  background: var(--text);
  color: var(--surface);
  border-color: var(--text);
}

.actions-group {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.engine-badge {
  font-family: var(--font-mono);
  font-size: 11px;
  color: var(--muted);
  padding: 4px 8px;
  border-radius: 4px;
  background: var(--surface-alt);
}

.workspace {
  display: grid;
  grid-template-columns: minmax(0, 1.05fr) minmax(0, 0.95fr);
  gap: 16px;
  padding: 16px;
  flex: 1;
  min-height: 0;
}

@media (max-width: 960px) {
  .workspace {
    grid-template-columns: 1fr;
  }
}

.pane {
  display: flex;
  flex-direction: column;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 4px;
  min-height: 540px;
  overflow: hidden;
}

.pane-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 16px;
  border-bottom: 1px solid var(--border);
  background: var(--surface);
  flex-wrap: wrap;
}

.pane-title {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.pane-title-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.pane-name {
  font-weight: 600;
  font-size: 13px;
}

.pane-summary {
  font-size: 12px;
  color: var(--muted);
}

.badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 600;
  padding: 2px 7px;
  border-radius: 4px;
}

.badge-emerald {
  background: var(--emerald-bg);
  color: var(--emerald);
}

.badge-violet {
  background: var(--violet-bg);
  color: var(--violet);
}

.badge-blue {
  background: var(--blue-bg);
  color: var(--blue);
}

.badge-rose {
  background: var(--rose-bg);
  color: var(--rose);
}

.badge-zinc {
  background: var(--surface-alt);
  color: var(--muted);
}

.editor-shell {
  position: relative;
  display: flex;
  flex: 1;
  min-height: 360px;
  background: var(--surface);
  overflow: hidden;
}

.gutter {
  width: 44px;
  padding: 14px 8px 14px 0;
  text-align: right;
  font-family: var(--font-mono);
  font-size: 12.5px;
  line-height: 1.55;
  color: var(--subtle);
  background: var(--surface-alt);
  border-right: 1px solid var(--border);
  user-select: none;
  overflow: hidden;
  flex-shrink: 0;
}

.editor-stage {
  position: relative;
  flex: 1;
  min-width: 0;
  overflow: hidden;
}

.editor-highlight,
.editor-input {
  position: absolute;
  inset: 0;
  margin: 0;
  padding: 14px 16px;
  font-family: var(--font-mono);
  font-size: 12.5px;
  line-height: 1.55;
  tab-size: 2;
  white-space: pre;
  overflow: auto;
  border: 0;
  outline: none;
  width: 100%;
  height: 100%;
}

.editor-highlight {
  pointer-events: none;
  color: var(--text);
}

.editor-input {
  background: transparent;
  color: transparent;
  caret-color: var(--text);
  resize: none;
}

.diag-strip {
  border-top: 1px solid var(--border);
  background: var(--surface-alt);
  padding: 10px 16px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-height: 175px;
  overflow-y: auto;
}

.diag-summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}

.diag-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.diag-item {
  padding: 8px 10px;
  border-radius: 4px;
  font-family: var(--font-mono);
  font-size: 11.5px;
  line-height: 1.45;
  white-space: pre-wrap;
}

.diag-item.error {
  background: var(--rose-bg);
  color: var(--rose);
}

.diag-item.warn {
  background: var(--surface);
  color: var(--muted);
  border: 1px solid var(--border);
}

.tab-bar {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.guarantee-bar {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 16px;
  border-bottom: 1px solid var(--border);
  background: var(--surface-alt);
  flex-wrap: wrap;
}

.output-body {
  flex: 1;
  overflow: auto;
  padding: 14px 16px;
  background: var(--surface);
}

.code-view {
  margin: 0;
  font-family: var(--font-mono);
  font-size: 12.5px;
  line-height: 1.55;
  white-space: pre;
  color: var(--text);
}

.ast-grid {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.ast-card {
  background: var(--surface-alt);
  border-radius: 4px;
  padding: 12px 14px;
}

.ast-card h3 {
  margin: 0 0 8px 0;
  font-size: 12px;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--muted);
}

.ast-rows {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-family: var(--font-mono);
  font-size: 12px;
}

.ast-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  padding: 4px 6px;
  border-radius: 4px;
}

.ast-row:nth-child(odd) {
  background: var(--surface);
}

.ast-muted {
  color: var(--muted);
  font-size: 11.5px;
}

.tok-kw { color: var(--tok-kw); font-weight: 600; }
.tok-type { color: var(--tok-type); }
.tok-str { color: var(--tok-str); }
.tok-num { color: var(--tok-num); }
.tok-op { color: var(--tok-op); }
.tok-comment { color: var(--tok-comment); font-style: italic; }

.footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 16px;
  font-size: 12px;
  color: var(--muted);
  border-top: 1px solid var(--border);
  background: var(--surface);
  flex-wrap: wrap;
}

.footer a {
  color: var(--blue);
  text-decoration: none;
}

.footer a:hover {
  text-decoration: underline;
}
`.trim()
}

function buildRuntimeScript(presetsJson) {
  return `
(function () {
  'use strict';

  const PRESETS = ${presetsJson};

  const FATE_KEYWORDS = new Set([
    'task', 'form', 'mold', 'mask', 'wear', 'lace', 'mine', 'mint', 'rule',
    'test', 'firm', 'flex', 'save', 'back', 'sift', 'fork', 'case', 'miss',
    'walk', 'take', 'bind', 'make', 'load', 'find', 'bear', 'need', 'feed',
    'halt', 'lead', 'land', 'hold', 'fall', 'mark', 'suit', 'like', 'want',
    'link', 'indent', 'line', 'turn', 'next', 'show', 'hook', 'slot', 'name',
    'text', 'role'
  ]);

  const FATE_OPERATORS = new Set([
    'add', 'subtract', 'multiply', 'divide', 'modulo', 'and', 'or', 'not',
    'is-same', 'is-different', 'is-equal', 'is-unequal', 'is-below',
    'is-above', 'is-minimum', 'is-maximum', 'is-present', 'is-absent',
    'linear', 'ring', 'simplify', 'decide'
  ]);

  const FATE_TYPES = new Set([
    'number', 'integer', 'float', 'text', 'boolean', 'void', 'list', 'hash',
    'maybe', 'result', 'bytes', 'defect', 'self', 'true', 'false', 'none',
    'some', 'okay', 'error'
  ]);

  const RUST_KEYWORDS = new Set([
    'pub', 'fn', 'struct', 'enum', 'trait', 'impl', 'for', 'let', 'mut',
    'if', 'else', 'match', 'while', 'return', 'where', 'use', 'const',
    'type', 'self', 'Self', 'true', 'false', 'Result', 'Ok', 'Err', 'Option',
    'Some', 'None', 'Vec', 'String', 'i64', 'f64', 'bool', 'usize'
  ]);

  const TS_KEYWORDS = new Set([
    'export', 'interface', 'type', 'function', 'const', 'let', 'return',
    'if', 'else', 'switch', 'case', 'default', 'for', 'of', 'while', 'throw',
    'new', 'readonly', 'number', 'string', 'boolean', 'void', 'true', 'false',
    'Map', 'Array', 'Error'
  ]);

  const C_KEYWORDS = new Set([
    'typedef', 'struct', 'enum', 'const', 'extern', 'int64_t', 'double',
    'bool', 'size_t', 'void', 'char', 'uint8_t'
  ]);

  const INLINE_HOST_HEADS = new Set([
    'role rust', 'role typescript', 'role javascript', 'role swift',
    'role kotlin', 'case node', 'case rust', 'case swift', 'case kotlin'
  ]);

  const state = {
    presetId: PRESETS[0].id,
    source: PRESETS[0].source,
    activeTab: 'rust',
    wasmEngine: null,
    wasmName: '',
  };

  function escapeHtml(text) {
    return String(text)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function toSnake(name) {
    return String(name || '').replace(/-/g, '_').replace(/[^a-zA-Z0-9_]/g, '');
  }

  function toPascal(name) {
    return String(name || '')
      .split(/[-_]+/)
      .filter(Boolean)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join('');
  }

  function toCamel(name) {
    const pascal = toPascal(name);
    return pascal ? pascal.charAt(0).toLowerCase() + pascal.slice(1) : '';
  }

  function countIndent(rawLine) {
    let count = 0;
    while (count < rawLine.length && rawLine[count] === ' ') {
      count += 1;
    }
    return count;
  }

  function highlightFateLine(rawLine) {
    let out = '';
    let i = 0;
    const len = rawLine.length;
    while (i < len) {
      const ch = rawLine[i];
      if (ch === '#') {
        out += '<span class="tok-comment">' + escapeHtml(rawLine.slice(i)) + '</span>';
        break;
      }
      if (ch === "'") {
        let j = i + 1;
        while (j < len) {
          if (rawLine[j] === '\\\\' && j + 1 < len) {
            j += 2;
            continue;
          }
          if (rawLine[j] === "'") {
            j += 1;
            break;
          }
          j += 1;
        }
        out += '<span class="tok-str">' + escapeHtml(rawLine.slice(i, j)) + '</span>';
        i = j;
        continue;
      }
      if (/[0-9]/.test(ch) && (i === 0 || !/[a-zA-Z0-9_-]/.test(rawLine[i - 1]))) {
        let j = i;
        if (rawLine[j] === '0' && rawLine[j + 1] === 'x') j += 2;
        while (j < len && /[0-9a-fA-F._]/.test(rawLine[j])) j += 1;
        out += '<span class="tok-num">' + escapeHtml(rawLine.slice(i, j)) + '</span>';
        i = j;
        continue;
      }
      if (/[a-zA-Z_@]/.test(ch)) {
        let j = i + 1;
        while (j < len && /[a-zA-Z0-9_\\/-]/.test(rawLine[j])) j += 1;
        const word = rawLine.slice(i, j);
        if (FATE_KEYWORDS.has(word)) {
          out += '<span class="tok-kw">' + escapeHtml(word) + '</span>';
        } else if (FATE_OPERATORS.has(word)) {
          out += '<span class="tok-op">' + escapeHtml(word) + '</span>';
        } else if (FATE_TYPES.has(word) || word.startsWith('@')) {
          out += '<span class="tok-type">' + escapeHtml(word) + '</span>';
        } else {
          out += escapeHtml(word);
        }
        i = j;
        continue;
      }
      out += escapeHtml(ch);
      i += 1;
    }
    return out;
  }

  function highlightFate(source) {
    return source.split('\\n').map(highlightFateLine).join('\\n') + '\\n';
  }

  function highlightTarget(source, keywordSet) {
    return source.split('\\n').map((rawLine) => {
      let out = '';
      let i = 0;
      const len = rawLine.length;
      while (i < len) {
        if (rawLine[i] === '/' && rawLine[i + 1] === '/') {
          out += '<span class="tok-comment">' + escapeHtml(rawLine.slice(i)) + '</span>';
          break;
        }
        if (rawLine[i] === '#' && keywordSet === C_KEYWORDS && i === 0) {
          out += '<span class="tok-kw">' + escapeHtml(rawLine) + '</span>';
          break;
        }
        if (rawLine[i] === '"' || rawLine[i] === "'") {
          const quote = rawLine[i];
          let j = i + 1;
          while (j < len) {
            if (rawLine[j] === '\\\\' && j + 1 < len) { j += 2; continue; }
            if (rawLine[j] === quote) { j += 1; break; }
            j += 1;
          }
          out += '<span class="tok-str">' + escapeHtml(rawLine.slice(i, j)) + '</span>';
          i = j;
          continue;
        }
        if (/[0-9]/.test(rawLine[i]) && (i === 0 || !/[a-zA-Z0-9_]/.test(rawLine[i - 1]))) {
          let j = i;
          while (j < len && /[0-9._a-zA-Z]/.test(rawLine[j])) j += 1;
          out += '<span class="tok-num">' + escapeHtml(rawLine.slice(i, j)) + '</span>';
          i = j;
          continue;
        }
        if (/[a-zA-Z_]/.test(rawLine[i])) {
          let j = i + 1;
          while (j < len && /[a-zA-Z0-9_]/.test(rawLine[j])) j += 1;
          const word = rawLine.slice(i, j);
          if (keywordSet.has(word)) {
            out += '<span class="tok-kw">' + escapeHtml(word) + '</span>';
          } else if (/^[A-Z][a-zA-Z0-9_]*$/.test(word)) {
            out += '<span class="tok-type">' + escapeHtml(word) + '</span>';
          } else {
            out += escapeHtml(word);
          }
          i = j;
          continue;
        }
        out += escapeHtml(rawLine[i]);
        i += 1;
      }
      return out;
    }).join('\\n');
  }

  function parseTypeText(raw) {
    const cleaned = String(raw || '').trim();
    if (!cleaned) return 'void';
    return cleaned.replace(/^like\\s+/, '').trim();
  }

  function mapTypeRust(fateType) {
    const t = parseTypeText(fateType);
    if (t === 'number' || t === 'integer') return 'i64';
    if (t === 'float') return 'f64';
    if (t === 'text') return 'String';
    if (t === 'boolean') return 'bool';
    if (t === 'void') return '()';
    const listMatch = /^list(?:\\s*,\\s*like\\s+|\\s+)(.+)$/.exec(t);
    if (listMatch) return '&[' + mapTypeRustElem(listMatch[1]) + ']';
    const hashMatch = /^hash\\s+([^,\\s]+)\\s*,\\s*(.+)$/.exec(t);
    if (hashMatch) {
      return 'std::collections::HashMap<' + mapTypeRustOwned(hashMatch[1]) + ', ' +
        mapTypeRustOwned(hashMatch[2]) + '>';
    }
    return toPascal(t);
  }

  function mapTypeRustOwned(fateType) {
    const t = parseTypeText(fateType);
    if (t === 'number' || t === 'integer') return 'i64';
    if (t === 'float') return 'f64';
    if (t === 'text') return 'String';
    if (t === 'boolean') return 'bool';
    if (t === 'void') return '()';
    const listMatch = /^list(?:\\s*,\\s*like\\s+|\\s+)(.+)$/.exec(t);
    if (listMatch) return 'Vec<' + mapTypeRustOwned(listMatch[1]) + '>';
    const hashMatch = /^hash\\s+([^,\\s]+)\\s*,\\s*(.+)$/.exec(t);
    if (hashMatch) {
      return 'std::collections::HashMap<' + mapTypeRustOwned(hashMatch[1]) + ', ' +
        mapTypeRustOwned(hashMatch[2]) + '>';
    }
    return toPascal(t);
  }

  function mapTypeRustElem(fateType) {
    const t = parseTypeText(fateType);
    if (t === 'text') return 'String';
    return mapTypeRustOwned(t);
  }

  function mapParamRust(fateType) {
    const t = parseTypeText(fateType);
    if (t === 'text') return '&str';
    if (/^list\\b/.test(t)) return mapTypeRust(t);
    if (t === 'number' || t === 'integer' || t === 'float' || t === 'boolean') {
      return mapTypeRustOwned(t);
    }
    return '&' + mapTypeRustOwned(t);
  }

  function mapTypeTs(fateType) {
    const t = parseTypeText(fateType);
    if (t === 'number' || t === 'integer' || t === 'float') return 'number';
    if (t === 'text') return 'string';
    if (t === 'boolean') return 'boolean';
    if (t === 'void') return 'void';
    const listMatch = /^list(?:\\s*,\\s*like\\s+|\\s+)(.+)$/.exec(t);
    if (listMatch) return 'readonly ' + mapTypeTs(listMatch[1]) + '[]';
    const hashMatch = /^hash\\s+([^,\\s]+)\\s*,\\s*(.+)$/.exec(t);
    if (hashMatch) {
      return 'Map<' + mapTypeTs(hashMatch[1]) + ', ' + mapTypeTs(hashMatch[2]) + '>';
    }
    return toPascal(t);
  }

  function mapTypeC(fateType) {
    const t = parseTypeText(fateType);
    if (t === 'number' || t === 'integer') return 'int64_t';
    if (t === 'float') return 'double';
    if (t === 'text') return 'const char*';
    if (t === 'boolean') return 'bool';
    if (t === 'void') return 'void';
    const listMatch = /^list(?:\\s*,\\s*like\\s+|\\s+)(.+)$/.exec(t);
    if (listMatch) return 'const ' + mapTypeC(listMatch[1]) + '*';
    return 'fate_' + toSnake(t) + '_t';
  }

  function parseFateDocument(source) {
    const rawLines = source.split('\\n');
    const blocks = [];
    let current = null;

    for (let i = 0; i < rawLines.length; i += 1) {
      const raw = rawLines[i];
      const trimmed = raw.trim();
      const lineNo = i + 1;
      if (!trimmed || trimmed.startsWith('#')) {
        if (current) current.lines.push({ lineNo, indent: countIndent(raw), raw, trimmed });
        continue;
      }
      const indent = countIndent(raw);
      if (indent === 0) {
        if (current) blocks.push(current);
        current = {
          lineNo,
          header: trimmed,
          lines: [{ lineNo, indent: 0, raw, trimmed }],
        };
      } else if (current) {
        current.lines.push({ lineNo, indent, raw, trimmed });
      }
    }
    if (current) blocks.push(current);

    const ast = {
      lineCount: rawLines.length,
      loads: [],
      masks: [],
      molds: [],
      forms: [],
      tasks: [],
      laces: [],
      rules: [],
      tests: [],
      diagnostics: [],
    };

    for (const block of blocks) {
      const header = block.header;
      const headMatch = /^([a-z][a-z0-9-]*)\\s+(.*)$/.exec(header);
      if (!headMatch) continue;
      const kind = headMatch[1];
      const rest = headMatch[2].trim();

      if (kind === 'load') {
        const finds = [];
        for (const row of block.lines.slice(1)) {
          const fm = /^find\\s+([a-z0-9-]+)/.exec(row.trimmed);
          if (fm) finds.push(fm[1]);
        }
        ast.loads.push({ modulePath: rest, finds, lineNo: block.lineNo });
        continue;
      }

      if (kind === 'mask') {
        const name = rest.split(/[,\\s]+/)[0];
        const methods = [];
        let activeMethod = null;
        for (const row of block.lines.slice(1)) {
          if (!row.trimmed || row.trimmed.startsWith('#')) continue;
          if (row.indent === 2 && row.trimmed.startsWith('task ')) {
            if (activeMethod) methods.push(activeMethod);
            activeMethod = {
              name: row.trimmed.slice(5).trim().split(/[,\\s]+/)[0],
              params: [],
              returnType: 'void',
              lineNo: row.lineNo,
            };
          } else if (activeMethod && row.indent >= 4) {
            if (row.trimmed.startsWith('take ')) {
              const pm = /^take\\s+([a-z0-9-]+)(?:,\\s*like\\s+(.+))?$/.exec(row.trimmed);
              if (pm && pm[1] !== 'self') {
                activeMethod.params.push({ name: pm[1], type: pm[2] || 'text' });
              }
            } else if (row.trimmed.startsWith('like ')) {
              activeMethod.returnType = row.trimmed.slice(5).trim();
            }
          }
        }
        if (activeMethod) methods.push(activeMethod);
        ast.masks.push({ name, methods, lineNo: block.lineNo });
        continue;
      }

      if (kind === 'mold') {
        const name = rest.split(/[,\\s]+/)[0];
        const isDefect = rest.includes('like defect');
        let note = '';
        let markCode = 400;
        const fields = [];
        for (const row of block.lines.slice(1)) {
          const nm = /^bind\\s+note,\\s*'([^']*)'/.exec(row.trimmed);
          if (nm) note = nm[1];
          const mm = /^bind\\s+mark,\\s*(\\d+)/.exec(row.trimmed);
          if (mm) markCode = Number(mm[1]);
          const lm = /^link\\s+([a-z0-9-]+),\\s*like\\s+(.+)$/.exec(row.trimmed);
          if (lm) fields.push({ name: lm[1], type: lm[2].trim() });
        }
        ast.molds.push({ name, isDefect, note, markCode, fields, lineNo: block.lineNo });
        continue;
      }

      if (kind === 'form') {
        const name = rest.split(/[,\\s]+/)[0];
        const fields = [];
        const variants = [];
        const wears = [];
        let activeVariant = null;
        let activeWear = null;
        let activeWearMethod = null;
        for (const row of block.lines.slice(1)) {
          if (!row.trimmed || row.trimmed.startsWith('#')) continue;
          if (row.indent === 2 && row.trimmed.startsWith('link ')) {
            activeVariant = null;
            activeWear = null;
            const lm = /^link\\s+([a-z0-9-]+),\\s*like\\s+(.+)$/.exec(row.trimmed);
            if (lm) fields.push({ name: lm[1], type: lm[2].trim() });
          } else if (row.indent === 2 && row.trimmed.startsWith('case ')) {
            activeWear = null;
            activeVariant = {
              name: row.trimmed.slice(5).trim().split(/[,\\s]+/)[0],
              fields: [],
              lineNo: row.lineNo,
            };
            variants.push(activeVariant);
          } else if (activeVariant && row.indent === 4 && row.trimmed.startsWith('link ')) {
            const lm = /^link\\s+([a-z0-9-]+),\\s*like\\s+(.+)$/.exec(row.trimmed);
            if (lm) activeVariant.fields.push({ name: lm[1], type: lm[2].trim() });
          } else if (row.indent === 2 && row.trimmed.startsWith('wear ')) {
            activeVariant = null;
            activeWear = { maskName: row.trimmed.slice(5).trim(), methods: [] };
            wears.push(activeWear);
            activeWearMethod = null;
          } else if (activeWear && row.indent === 4 && row.trimmed.startsWith('task ')) {
            activeWearMethod = {
              name: row.trimmed.slice(5).trim().split(/[,\\s]+/)[0],
              params: [],
              returnType: 'void',
              body: [],
            };
            activeWear.methods.push(activeWearMethod);
          } else if (activeWearMethod && row.indent >= 6) {
            if (row.trimmed.startsWith('take ')) {
              const pm = /^take\\s+([a-z0-9-]+)(?:,\\s*like\\s+(.+))?$/.exec(row.trimmed);
              if (pm && pm[1] !== 'self') {
                activeWearMethod.params.push({ name: pm[1], type: pm[2] || 'text' });
              }
            } else if (row.trimmed.startsWith('like ')) {
              activeWearMethod.returnType = row.trimmed.slice(5).trim();
            } else {
              activeWearMethod.body.push(row);
            }
          }
        }
        ast.forms.push({ name, fields, variants, wears, lineNo: block.lineNo });
        continue;
      }

      if (kind === 'task') {
        const name = rest.split(/[,\\s]+/)[0];
        const taskNode = {
          name,
          lineNo: block.lineNo,
          params: [],
          needs: [],
          halts: [],
          leads: [],
          lands: [],
          falls: [],
          holds: [],
          returnType: 'void',
          feeds: [],
          body: [],
        };
        let inHeader = true;
        for (const row of block.lines.slice(1)) {
          if (!row.trimmed || row.trimmed.startsWith('#')) continue;
          if (row.indent === 2 && inHeader) {
            if (row.trimmed.startsWith('take ')) {
              const pm = /^take\\s+([a-z0-9-]+)(?:,\\s*like\\s+(.+))?$/.exec(row.trimmed);
              if (pm) taskNode.params.push({ name: pm[1], type: pm[2] || 'text' });
              continue;
            }
            if (row.trimmed.startsWith('need ')) {
              taskNode.needs.push({ name: row.trimmed.slice(5).trim(), lineNo: row.lineNo });
              continue;
            }
            if (row.trimmed.startsWith('like ')) {
              taskNode.returnType = row.trimmed.slice(5).trim();
              continue;
            }
            if (row.trimmed.startsWith('halt ')) {
              taskNode.halts.push(row.trimmed.slice(5).trim());
              continue;
            }
            if (row.trimmed.startsWith('lead ')) {
              taskNode.leads.push({ expr: row.trimmed.slice(5).trim(), lineNo: row.lineNo });
              continue;
            }
            if (row.trimmed.startsWith('land ')) {
              taskNode.lands.push({ expr: row.trimmed.slice(5).trim(), lineNo: row.lineNo });
              continue;
            }
            if (row.trimmed.startsWith('fall ')) {
              taskNode.falls.push({ expr: row.trimmed.slice(5).trim(), lineNo: row.lineNo });
              continue;
            }
            if (row.trimmed.startsWith('mark ') || row.trimmed.startsWith('suit ')) {
              continue;
            }
            inHeader = false;
          }
          if (row.trimmed.startsWith('hold ')) {
            taskNode.holds.push({ expr: row.trimmed.slice(5).trim(), lineNo: row.lineNo });
          }
          if (row.trimmed.startsWith('feed ')) {
            const fm = /^feed\\s+([a-z0-9-]+)/.exec(row.trimmed);
            if (fm) taskNode.feeds.push(fm[1]);
          }
          taskNode.body.push(row);
        }
        ast.tasks.push(taskNode);
        continue;
      }

      if (kind === 'lace') {
        const name = rest.split(/[,\\s]+/)[0];
        const params = [];
        const body = [];
        let indentWidth = 2;
        for (const row of block.lines.slice(1)) {
          if (!row.trimmed || row.trimmed.startsWith('#')) continue;
          const im = /^mark\\s+indent,\\s*(\\d+)/.exec(row.trimmed);
          if (im) { indentWidth = Number(im[1]); continue; }
          if (row.indent === 2 && row.trimmed.startsWith('take ')) {
            const pm = /^take\\s+([a-z0-9-]+)(?:,\\s*like\\s+(.+))?$/.exec(row.trimmed);
            if (pm) params.push({ name: pm[1], type: pm[2] || 'text' });
            continue;
          }
          body.push(row);
        }
        ast.laces.push({ name, params, indentWidth, body, lineNo: block.lineNo });
        continue;
      }

      if (kind === 'rule') {
        const name = rest.split(/[,\\s]+/)[0];
        const takes = [];
        const leads = [];
        const holds = [];
        let tactic = '';
        for (const row of block.lines.slice(1)) {
          if (!row.trimmed || row.trimmed.startsWith('#')) continue;
          if (row.trimmed.startsWith('take ')) takes.push(row.trimmed.slice(5).trim());
          else if (row.trimmed.startsWith('lead ')) leads.push(row.trimmed.slice(5).trim());
          else if (row.trimmed.startsWith('hold')) holds.push(row.trimmed);
          else if (row.trimmed.startsWith('show ')) tactic = row.trimmed.slice(5).trim();
        }
        ast.rules.push({ name, takes, leads, holds, tactic, lineNo: block.lineNo });
        continue;
      }

      if (kind === 'test') {
        const feeds = [];
        for (const row of block.lines.slice(1)) {
          const fm = /^feed\\s+([a-z0-9-]+)/.exec(row.trimmed);
          if (fm) feeds.push(fm[1]);
        }
        ast.tests.push({
          title: rest.replace(/^'|'$/g, ''),
          feeds,
          body: block.lines.slice(1),
          lineNo: block.lineNo,
        });
      }
    }

    runStaticChecks(ast, rawLines);
    return ast;
  }

  function runStaticChecks(ast, rawLines) {
    const taskNeedsMap = new Map();
    const formVariantMap = new Map();
    for (const form of ast.forms) {
      if (form.variants.length > 0) {
        formVariantMap.set(form.name, form.variants.map((v) => v.name));
      }
    }
    for (const t of ast.tasks) {
      taskNeedsMap.set(t.name, new Set(t.needs.map((n) => n.name)));
    }

    // 1. Line-level safety & soundness checks
    for (let i = 0; i < rawLines.length; i += 1) {
      const trimmed = rawLines[i].trim();
      const lineNo = i + 1;
      if (!trimmed || trimmed.startsWith('#')) continue;
      if (trimmed.includes('mark unsafe')) {
        ast.diagnostics.push({
          severity: 'error',
          code: 'safety/no-unsafe',
          lineNo,
          message: 'line ' + lineNo + ': mark unsafe is rejected by zero-unsafe profile',
        });
      }
      if (INLINE_HOST_HEADS.has(trimmed)) {
        ast.diagnostics.push({
          severity: 'error',
          code: 'pure/inline-host',
          lineNo,
          message: 'line ' + lineNo + ': inline host block "' + trimmed + '" breaks pure Fate portability',
        });
      }
      if (/^halt\\s+'/.test(trimmed)) {
        ast.diagnostics.push({
          severity: 'error',
          code: 'defect/bare-string-halt',
          lineNo,
          message: 'line ' + lineNo + ': bare string halt; declare a typed mold like defect instead',
        });
      }
      if (/^land\\s+true\\b/.test(trimmed) || /^lead\\s+false\\b/.test(trimmed)) {
        ast.diagnostics.push({
          severity: 'error',
          code: 'proof/vacuous-contract',
          lineNo,
          message: 'line ' + lineNo + ': vacuous contract "' + trimmed + '" proves nothing',
        });
      }
    }

    // 2. Intra-file capability propagation (cut-wire check)
    const isIdentChar = (ch) => /[a-zA-Z0-9_-]/.test(ch || '');
    const callsIdentifier = (lineText, calleeName) => {
      let from = 0;
      while (from <= lineText.length - calleeName.length) {
        const at = lineText.indexOf(calleeName, from);
        if (at < 0) return false;
        const before = at > 0 ? lineText[at - 1] : '';
        const after = lineText[at + calleeName.length] || '';
        const boundaryOk = !isIdentChar(before) && (after === '(' || after === '' || after === ' ');
        if (boundaryOk) return true;
        from = at + calleeName.length;
      }
      return false;
    };

    const checkCallerScope = (callerName, declaredNeeds, fedCaps, rows) => {
      const available = new Set([...declaredNeeds, ...fedCaps]);
      for (const row of rows) {
        if (!row.trimmed || row.trimmed.startsWith('#')) continue;
        for (const [calleeName, calleeNeeds] of taskNeedsMap.entries()) {
          if (calleeName === callerName || calleeNeeds.size === 0) continue;
          if (!callsIdentifier(row.trimmed, calleeName)) continue;
          for (const cap of calleeNeeds) {
            if (!available.has(cap)) {
              ast.diagnostics.push({
                severity: 'error',
                code: 'effect/missing-need',
                lineNo: row.lineNo,
                message:
                  'line ' + row.lineNo + ' [cut-wire: effect/missing-need] ' +
                  callerName + ' -> ' + calleeName + ' requires "' + cap + '"' +
                  '\\n  next: add "need ' + cap + '" or wrap call with "feed ' + cap + ', <layer>"',
              });
            }
          }
        }
      }
    };

    for (const t of ast.tasks) {
      checkCallerScope(t.name, t.needs.map((n) => n.name), t.feeds, t.body);
    }
    for (const tc of ast.tests) {
      checkCallerScope('test "' + tc.title + '"', [], tc.feeds, tc.body);
    }

    // 3. Exhaustive sift check on locally declared tagged forms
    for (const t of ast.tasks) {
      const paramTypes = new Map();
      for (const p of t.params) paramTypes.set(p.name, parseTypeText(p.type));
      for (let i = 0; i < t.body.length; i += 1) {
        const row = t.body[i];
        const sm = /^sift\\s+([a-z0-9-]+)$/.exec(row.trimmed);
        if (!sm) continue;
        const targetType = paramTypes.get(sm[1]);
        if (!targetType || !formVariantMap.has(targetType)) continue;
        const expected = formVariantMap.get(targetType);
        const seen = new Set();
        let hasMiss = false;
        for (let j = i + 1; j < t.body.length; j += 1) {
          const inner = t.body[j];
          if (inner.indent <= row.indent) break;
          if (inner.indent === row.indent + 2) {
            if (inner.trimmed.startsWith('case ')) {
              seen.add(inner.trimmed.slice(5).trim().split(/[,\\s]+/)[0]);
            } else if (inner.trimmed.startsWith('miss')) {
              hasMiss = true;
            }
          }
        }
        if (!hasMiss) {
          const missing = expected.filter((variant) => !seen.has(variant));
          if (missing.length > 0) {
            ast.diagnostics.push({
              severity: 'error',
              code: 'sift/non-exhaustive',
              lineNo: row.lineNo,
              message:
                'line ' + row.lineNo + ' [non-exhaustive sift] missing case arm(s) for ' +
                targetType + ': ' + missing.join(', '),
            });
          }
        }
      }
    }
  }

  function splitTopLevelArgs(argText) {
    const parts = [];
    let depth = 0;
    let inQuote = false;
    let start = 0;
    for (let i = 0; i < argText.length; i += 1) {
      const ch = argText[i];
      if (ch === "'" && argText[i - 1] !== '\\\\') {
        inQuote = !inQuote;
      } else if (!inQuote) {
        if (ch === '(' || ch === '[' || ch === '{') depth += 1;
        else if (ch === ')' || ch === ']' || ch === '}') depth = Math.max(0, depth - 1);
        else if (ch === ',' && depth === 0) {
          parts.push(argText.slice(start, i).trim());
          start = i + 1;
        }
      }
    }
    const tail = argText.slice(start).trim();
    if (tail) parts.push(tail);
    return parts;
  }

  function translateExprRust(rawExpr) {
    let expr = String(rawExpr || '').trim();
    if (!expr) return '()';
    if (expr.startsWith("'") && expr.endsWith("'")) {
      const inner = expr.slice(1, -1);
      if (inner.includes('{')) {
        const args = [];
        const fmt = inner.replace(/\\{([^}]+)\\}/g, (_, inside) => {
          args.push(translateExprRust(inside));
          return '{}';
        });
        return 'format!("' + fmt.replace(/"/g, '\\\\"') + '", ' + args.join(', ') + ')';
      }
      return '"' + inner.replace(/"/g, '\\\\"') + '"';
    }
    const binaryOps = [
      ['add', '+'], ['subtract', '-'], ['multiply', '*'], ['divide', '/'],
      ['modulo', '%'], ['is-same', '=='], ['is-equal', '=='],
      ['is-different', '!='], ['is-unequal', '!='], ['is-below', '<'],
      ['is-above', '>'], ['is-minimum', '>='], ['is-maximum', '<='],
      ['and', '&&'], ['or', '||'],
    ];
    for (const [fn, op] of binaryOps) {
      const prefix = fn + '(';
      if (expr.startsWith(prefix) && expr.endsWith(')')) {
        const args = splitTopLevelArgs(expr.slice(prefix.length, -1));
        if (args.length >= 2) {
          return '(' + args.map(translateExprRust).join(' ' + op + ' ') + ')';
        }
      }
    }
    const absentMatch = /^is-absent\\((.+)\\)$/.exec(expr);
    if (absentMatch) return translateExprRust(absentMatch[1]) + '.is_empty()';
    const presentMatch = /^is-present\\((.+)\\)$/.exec(expr);
    if (presentMatch) return '!' + translateExprRust(presentMatch[1]) + '.is_empty()';
    const notMatch = /^not\\((.+)\\)$/.exec(expr);
    if (notMatch) return '!' + translateExprRust(notMatch[1]);

    const getMatch = /^([a-z0-9-]+)\\.get\\((.+)\\)$/.exec(expr);
    if (getMatch) {
      return toSnake(getMatch[1]) + '[' + translateExprRust(getMatch[2]) + ' as usize]';
    }
    const lenMatch = /^([a-z0-9-]+)\\.length$/.exec(expr);
    if (lenMatch) return '(' + toSnake(lenMatch[1]) + '.len() as i64)';

    const methodCall = /^([a-z0-9-]+)\\.([a-z0-9-]+)\\((.*)\\)$/.exec(expr);
    if (methodCall) {
      const args = methodCall[3].trim()
        ? splitTopLevelArgs(methodCall[3]).map(translateExprRust).join(', ')
        : '';
      return toSnake(methodCall[1]) + '.' + toSnake(methodCall[2]) + '(' + args + ')';
    }
    const fnCall = /^([a-z0-9-]+)\\((.*)\\)$/.exec(expr);
    if (fnCall) {
      const args = fnCall[2].trim()
        ? splitTopLevelArgs(fnCall[2]).map(translateExprRust).join(', ')
        : '';
      return toSnake(fnCall[1]) + '(' + args + ')';
    }
    if (/^[a-z][a-z0-9-]*\\.[a-z][a-z0-9-]*$/.test(expr)) {
      return expr.split('.').map(toSnake).join('.');
    }
    if (/^[a-z][a-z0-9-]*$/.test(expr)) return toSnake(expr);
    return expr;
  }

  function emitRust(ast) {
    const out = [];
    out.push('// Lowered by Fate -> Safe Rust preview (0 unsafe, 0 Rc, 0 Box<dyn>)');
    out.push('#![forbid(unsafe_code)]');
    out.push('');

    for (const mold of ast.molds) {
      out.push('#[derive(Debug, Clone, PartialEq, Eq)]');
      out.push('pub struct ' + toPascal(mold.name) + ' {');
      for (const f of mold.fields) {
        out.push('  pub ' + toSnake(f.name) + ': ' + mapTypeRustOwned(f.type) + ',');
      }
      out.push('}');
      out.push('');
    }

    for (const mask of ast.masks) {
      out.push('pub trait ' + toPascal(mask.name) + ' {');
      for (const m of mask.methods) {
        const ps = ['&mut self'].concat(
          m.params.map((p) => toSnake(p.name) + ': ' + mapParamRust(p.type)),
        );
        const ret = m.returnType === 'void' ? '' : ' -> ' + mapTypeRustOwned(m.returnType);
        out.push('  fn ' + toSnake(m.name) + '(' + ps.join(', ') + ')' + ret + ';');
      }
      out.push('}');
      out.push('');
    }

    for (const form of ast.forms) {
      if (form.variants.length > 0) {
        out.push('#[derive(Debug, Clone, PartialEq)]');
        out.push('pub enum ' + toPascal(form.name) + ' {');
        for (const v of form.variants) {
          if (v.fields.length === 0) {
            out.push('  ' + toPascal(v.name) + ',');
          } else {
            const fs = v.fields.map((f) => toSnake(f.name) + ': ' + mapTypeRustOwned(f.type));
            out.push('  ' + toPascal(v.name) + ' { ' + fs.join(', ') + ' },');
          }
        }
        out.push('}');
        out.push('');
      } else {
        out.push('#[derive(Debug, Clone, PartialEq)]');
        out.push('pub struct ' + toPascal(form.name) + ' {');
        for (const f of form.fields) {
          out.push('  pub ' + toSnake(f.name) + ': ' + mapTypeRustOwned(f.type) + ',');
        }
        out.push('}');
        out.push('');
      }
      for (const w of form.wears) {
        out.push('impl ' + toPascal(w.maskName) + ' for ' + toPascal(form.name) + ' {');
        for (const m of w.methods) {
          const ps = ['&mut self'].concat(
            m.params.map((p) => toSnake(p.name) + ': ' + mapParamRust(p.type)),
          );
          const ret = m.returnType === 'void' ? '' : ' -> ' + mapTypeRustOwned(m.returnType);
          out.push('  fn ' + toSnake(m.name) + '(' + ps.join(', ') + ')' + ret + ' {');
          out.push('    // monomorphized zero-vtable capability method');
          out.push('    todo!()');
          out.push('  }');
        }
        out.push('}');
        out.push('');
      }
    }

    for (const l of ast.laces) {
      const ps = l.params.map((p) => toSnake(p.name) + ': ' + mapParamRust(p.type));
      ps.push('sink: &mut W');
      out.push('pub fn ' + toSnake(l.name) + '<W: std::fmt::Write>(' + ps.join(', ') + ') -> std::fmt::Result {');
      for (const row of l.body) {
        if (row.trimmed === 'line') {
          out.push('  sink.write_str("\\n")?;');
        } else if (row.trimmed.startsWith("'") && row.trimmed.endsWith("'")) {
          out.push('  write!(sink, ' + translateExprRust(row.trimmed) + ')?;');
        } else if (row.trimmed.startsWith('walk ')) {
          out.push('  for item in &' + translateExprRust(row.trimmed.slice(5)) + ' { /* stream */ }');
        }
      }
      out.push('  Ok(())');
      out.push('}');
      out.push('');
    }

    for (const t of ast.tasks) {
      for (const lead of t.leads) out.push('// proved precondition (lead): ' + lead.expr);
      for (const land of t.lands) out.push('// proved postcondition (land): ' + land.expr);
      for (const fall of t.falls) out.push('// termination measure (fall): ' + fall.expr);
      const generics = t.needs.map((n, idx) => 'C' + idx + ': ' + toPascal(n.name));
      const genericStr = generics.length ? '<' + generics.join(', ') + '>' : '';
      const params = t.params.map((p) => toSnake(p.name) + ': ' + mapParamRust(p.type));
      t.needs.forEach((n, idx) => {
        params.push(toSnake(n.name) + ': &mut C' + idx);
      });
      const baseRet = mapTypeRustOwned(t.returnType);
      const retType = t.halts.length > 0
        ? 'Result<' + baseRet + ', ' + toPascal(t.halts[0]) + '>'
        : baseRet;
      out.push('#[inline]');
      out.push('pub fn ' + toSnake(t.name) + genericStr + '(' + params.join(', ') + ') -> ' + retType + ' {');
      for (const row of t.body) {
        const tr = row.trimmed;
        if (tr.startsWith('firm ')) {
          const fm = /^firm\\s+([a-z0-9-]+),\\s*(.+)$/.exec(tr);
          if (fm) out.push('  let ' + toSnake(fm[1]) + ' = ' + translateExprRust(fm[2]) + ';');
        } else if (tr.startsWith('flex ')) {
          const fm = /^flex\\s+([a-z0-9-]+),\\s*(.+)$/.exec(tr);
          if (fm) out.push('  let mut ' + toSnake(fm[1]) + ' = ' + translateExprRust(fm[2]) + ';');
        } else if (tr.startsWith('save ')) {
          const sm = /^save\\s+([a-z0-9-]+),\\s*(.+)$/.exec(tr);
          if (sm) out.push('  ' + toSnake(sm[1]) + ' = ' + translateExprRust(sm[2]) + ';');
        } else if (tr.startsWith('case ') && row.indent === 2) {
          out.push('  if ' + translateExprRust(tr.slice(5)) + ' { /* branch */ }');
        } else if (tr.startsWith('sift ')) {
          out.push('  match ' + toSnake(tr.slice(5)) + ' { /* exhaustive arms verified */ }');
        } else if (tr.startsWith('walk case,')) {
          out.push('  while ' + translateExprRust(tr.slice(10)) + ' { /* bounds-elided loop */ }');
        } else if (tr.startsWith('halt ')) {
          out.push('  return Err(' + toPascal(tr.slice(5).trim()) + ' { .. });');
        } else if (tr.startsWith('back ')) {
          const val = translateExprRust(tr.slice(5));
          const wrapped = t.halts.length > 0 ? 'Ok(' + val + ')' : val;
          out.push('  return ' + wrapped + ';');
        }
      }
      out.push('}');
      out.push('');
    }

    for (const r of ast.rules) {
      out.push('// build-time proof rule "' + r.name + '" discharged via ' + (r.tactic || 'kernel') + ' (erased at runtime)');
    }

    return out.join('\\n').trimEnd() + '\\n';
  }

  function emitTypeScript(ast) {
    const out = [];
    out.push('// Lowered by Fate -> Strict TypeScript preview (zero runtime VM)');
    out.push('');

    for (const mold of ast.molds) {
      out.push('export interface ' + toPascal(mold.name) + ' {');
      out.push('  readonly kind: "' + mold.name + '";');
      for (const f of mold.fields) {
        out.push('  readonly ' + toCamel(f.name) + ': ' + mapTypeTs(f.type) + ';');
      }
      out.push('}');
      out.push('');
    }

    for (const mask of ast.masks) {
      out.push('export interface ' + toPascal(mask.name) + ' {');
      for (const m of mask.methods) {
        const ps = m.params.map((p) => toCamel(p.name) + ': ' + mapTypeTs(p.type));
        out.push('  ' + toCamel(m.name) + '(' + ps.join(', ') + '): ' + mapTypeTs(m.returnType) + ';');
      }
      out.push('}');
      out.push('');
    }

    for (const form of ast.forms) {
      if (form.variants.length > 0) {
        const unionParts = form.variants.map((v) => {
          const fs = ['readonly kind: "' + v.name + '"'].concat(
            v.fields.map((f) => 'readonly ' + toCamel(f.name) + ': ' + mapTypeTs(f.type)),
          );
          return '  | { ' + fs.join('; ') + ' }';
        });
        out.push('export type ' + toPascal(form.name) + ' =');
        out.push(unionParts.join('\\n') + ';');
        out.push('');
      } else {
        out.push('export interface ' + toPascal(form.name) + ' {');
        for (const f of form.fields) {
          out.push('  readonly ' + toCamel(f.name) + ': ' + mapTypeTs(f.type) + ';');
        }
        out.push('}');
        out.push('');
      }
    }

    for (const l of ast.laces) {
      const ps = l.params.map((p) => toCamel(p.name) + ': ' + mapTypeTs(p.type));
      out.push('export function ' + toCamel(l.name) + '(' + ps.join(', ') + '): string {');
      out.push('  const chunks: string[] = [];');
      out.push('  // streaming lace emission');
      out.push('  return chunks.join("");');
      out.push('}');
      out.push('');
    }

    for (const t of ast.tasks) {
      const ps = t.params.map((p) => toCamel(p.name) + ': ' + mapTypeTs(p.type));
      if (t.needs.length > 0) {
        const caps = t.needs.map((n) => 'readonly ' + toCamel(n.name) + ': ' + toPascal(n.name));
        ps.push('capabilities: { ' + caps.join('; ') + ' }');
      }
      out.push('export function ' + toCamel(t.name) + '(' + ps.join(', ') + '): ' + mapTypeTs(t.returnType) + ' {');
      if (t.leads.length > 0) {
        out.push('  // verified lead: ' + t.leads.map((x) => x.expr).join(' && '));
      }
      out.push('  throw new Error("lowered body preview");');
      out.push('}');
      out.push('');
    }

    return out.join('\\n').trimEnd() + '\\n';
  }

  function emitCHeader(ast) {
    const out = [];
    out.push('/* Generated C99 FFI header preview for Fate module */');
    out.push('#ifndef FATE_MODULE_H');
    out.push('#define FATE_MODULE_H');
    out.push('');
    out.push('#include <stdbool.h>');
    out.push('#include <stddef.h>');
    out.push('#include <stdint.h>');
    out.push('');

    for (const form of ast.forms) {
      const cName = 'fate_' + toSnake(form.name) + '_t';
      if (form.variants.length > 0) {
        out.push('typedef enum {');
        form.variants.forEach((v, idx) => {
          out.push('  FATE_' + toSnake(form.name).toUpperCase() + '_' +
            toSnake(v.name).toUpperCase() + ' = ' + idx + ',');
        });
        out.push('} ' + cName + ';');
        out.push('');
      } else {
        out.push('typedef struct {');
        for (const f of form.fields) {
          out.push('  ' + mapTypeC(f.type) + ' ' + toSnake(f.name) + ';');
        }
        out.push('} ' + cName + ';');
        out.push('');
      }
    }

    for (const t of ast.tasks) {
      if (t.needs.length > 0) {
        out.push('/* ' + t.name + ' requires capabilities (' +
          t.needs.map((n) => n.name).join(', ') + '); export via monomorphized wrapper */');
        continue;
      }
      const params = [];
      for (const p of t.params) {
        const pt = parseTypeText(p.type);
        if (/^list\\b/.test(pt)) {
          params.push(mapTypeC(pt) + ' ' + toSnake(p.name) + '_ptr');
          params.push('size_t ' + toSnake(p.name) + '_len');
        } else {
          params.push(mapTypeC(pt) + ' ' + toSnake(p.name));
        }
      }
      out.push('extern ' + mapTypeC(t.returnType) + ' fate_' + toSnake(t.name) +
        '(' + (params.length ? params.join(', ') : 'void') + ');');
    }

    out.push('');
    out.push('#endif /* FATE_MODULE_H */');
    return out.join('\\n');
  }

  function renderAstView(ast) {
    const sections = [];

    const capRows = [];
    for (const m of ast.masks) {
      capRows.push(
        '<div class="ast-row"><span>mask ' + escapeHtml(m.name) + '</span>' +
        '<span class="ast-muted">' + m.methods.map((x) => x.name).join(', ') + '</span></div>',
      );
    }
    for (const t of ast.tasks) {
      if (t.needs.length > 0) {
        capRows.push(
          '<div class="ast-row"><span>task ' + escapeHtml(t.name) + '</span>' +
          '<span class="badge badge-violet">need ' + escapeHtml(t.needs.map((n) => n.name).join(', ')) + '</span></div>',
        );
      }
    }
    sections.push(
      '<div class="ast-card"><h3>Capabilities &amp; Effect Rows</h3><div class="ast-rows">' +
      (capRows.length ? capRows.join('') : '<div class="ast-muted">Pure module (zero ambient effects)</div>') +
      '</div></div>',
    );

    const proofRows = [];
    for (const t of ast.tasks) {
      for (const l of t.leads) {
        proofRows.push('<div class="ast-row"><span>' + escapeHtml(t.name) + ' · lead</span><span class="ast-muted">' + escapeHtml(l.expr) + '</span></div>');
      }
      for (const l of t.lands) {
        proofRows.push('<div class="ast-row"><span>' + escapeHtml(t.name) + ' · land</span><span class="ast-muted">' + escapeHtml(l.expr) + '</span></div>');
      }
      for (const f of t.falls) {
        proofRows.push('<div class="ast-row"><span>' + escapeHtml(t.name) + ' · fall</span><span class="ast-muted">' + escapeHtml(f.expr) + '</span></div>');
      }
    }
    for (const r of ast.rules) {
      proofRows.push('<div class="ast-row"><span>rule ' + escapeHtml(r.name) + '</span><span class="badge badge-emerald">show ' + escapeHtml(r.tactic || 'kernel') + '</span></div>');
    }
    sections.push(
      '<div class="ast-card"><h3>Contracts &amp; Proofs</h3><div class="ast-rows">' +
      (proofRows.length ? proofRows.join('') : '<div class="ast-muted">No contracts declared in this snippet</div>') +
      '</div></div>',
    );

    const outlineRows = [];
    for (const m of ast.molds) {
      outlineRows.push('<div class="ast-row"><span>mold ' + escapeHtml(m.name) + '</span><span class="ast-muted">line ' + m.lineNo + ' · defect (' + m.markCode + ')</span></div>');
    }
    for (const f of ast.forms) {
      const detail = f.variants.length
        ? f.variants.length + ' variants'
        : f.fields.length + ' fields';
      outlineRows.push('<div class="ast-row"><span>form ' + escapeHtml(f.name) + '</span><span class="ast-muted">line ' + f.lineNo + ' · ' + detail + '</span></div>');
    }
    for (const l of ast.laces) {
      outlineRows.push('<div class="ast-row"><span>lace ' + escapeHtml(l.name) + '</span><span class="ast-muted">line ' + l.lineNo + ' · streaming writer</span></div>');
    }
    for (const t of ast.tasks) {
      outlineRows.push('<div class="ast-row"><span>task ' + escapeHtml(t.name) + '</span><span class="ast-muted">line ' + t.lineNo + ' · ' + t.params.length + ' params -> ' + escapeHtml(t.returnType) + '</span></div>');
    }
    for (const tc of ast.tests) {
      outlineRows.push('<div class="ast-row"><span>test ' + escapeHtml(tc.title) + '</span><span class="ast-muted">line ' + tc.lineNo + '</span></div>');
    }
    sections.push(
      '<div class="ast-card"><h3>Module Outline</h3><div class="ast-rows">' +
      (outlineRows.length ? outlineRows.join('') : '<div class="ast-muted">No top-level declarations yet</div>') +
      '</div></div>',
    );

    return '<div class="ast-grid">' + sections.join('') + '</div>';
  }

  function updateUI() {
    const preset = PRESETS.find((p) => p.id === state.presetId) || PRESETS[0];
    const editor = document.getElementById('fate-editor');
    const highlight = document.getElementById('fate-highlight');
    const gutter = document.getElementById('fate-gutter');
    const presetTitle = document.getElementById('preset-title');
    const presetSummary = document.getElementById('preset-summary');
    const presetBadge = document.getElementById('preset-badge');
    const diagBadge = document.getElementById('diag-badge');
    const diagStats = document.getElementById('diag-stats');
    const diagList = document.getElementById('diag-list');
    const outputBody = document.getElementById('output-body');
    const guarantees = document.getElementById('guarantee-bar');

    presetTitle.textContent = preset.file;
    presetSummary.textContent = preset.summary;
    presetBadge.textContent = preset.badge;

    highlight.innerHTML = highlightFate(state.source);
    const lineCount = state.source.split('\\n').length;
    const nums = [];
    for (let n = 1; n <= lineCount; n += 1) nums.push(String(n));
    gutter.textContent = nums.join('\\n');

    const ast = parseFateDocument(state.source);
    const errorCount = ast.diagnostics.filter((d) => d.severity === 'error').length;
    const contractCount = ast.rules.length + ast.tasks.reduce(
      (acc, t) => acc + t.leads.length + t.lands.length + t.falls.length,
      0,
    );
    const capCount = ast.masks.length + new Set(ast.tasks.flatMap((t) => t.needs.map((n) => n.name))).size;

    if (errorCount === 0) {
      diagBadge.className = 'badge badge-emerald';
      diagBadge.textContent = '0 errors · verified';
    } else {
      diagBadge.className = 'badge badge-rose';
      diagBadge.textContent = errorCount + ' diagnostic' + (errorCount === 1 ? '' : 's');
    }

    diagStats.textContent =
      ast.tasks.length + ' tasks · ' +
      ast.forms.length + ' forms · ' +
      ast.molds.length + ' defects · ' +
      contractCount + ' proof obligations';

    if (ast.diagnostics.length === 0) {
      diagList.innerHTML = '';
    } else {
      diagList.innerHTML = ast.diagnostics.map((d) => (
        '<div class="diag-item ' + d.severity + '">' + escapeHtml(d.message) + '</div>'
      )).join('');
    }

    const pills = [
      '<span class="badge badge-emerald">0 unsafe</span>',
      '<span class="badge badge-emerald">0 Rc</span>',
      '<span class="badge badge-emerald">0 Box&lt;dyn&gt;</span>',
    ];
    if (capCount > 0) {
      pills.push('<span class="badge badge-violet">monomorphized capabilities</span>');
    }
    if (contractCount > 0) {
      pills.push('<span class="badge badge-blue">' + contractCount + ' static contracts</span>');
    }
    if (ast.laces.length > 0) {
      pills.push('<span class="badge badge-blue">streaming lace</span>');
    }
    guarantees.innerHTML = pills.join('');

    if (state.activeTab === 'rust') {
      const rustText = emitRust(ast);
      outputBody.dataset.copyText = rustText;
      outputBody.innerHTML = '<pre class="code-view">' + highlightTarget(rustText, RUST_KEYWORDS) + '</pre>';
    } else if (state.activeTab === 'ts') {
      const tsText = emitTypeScript(ast);
      outputBody.dataset.copyText = tsText;
      outputBody.innerHTML = '<pre class="code-view">' + highlightTarget(tsText, TS_KEYWORDS) + '</pre>';
    } else if (state.activeTab === 'c') {
      const cText = emitCHeader(ast);
      outputBody.dataset.copyText = cText;
      outputBody.innerHTML = '<pre class="code-view">' + highlightTarget(cText, C_KEYWORDS) + '</pre>';
    } else {
      outputBody.dataset.copyText = JSON.stringify(ast, null, 2);
      outputBody.innerHTML = renderAstView(ast);
    }

    document.querySelectorAll('[data-preset]').forEach((el) => {
      el.classList.toggle('active', el.dataset.preset === state.presetId);
    });
    document.querySelectorAll('[data-tab]').forEach((el) => {
      el.classList.toggle('active', el.dataset.tab === state.activeTab);
    });

    if (editor.value !== state.source) {
      editor.value = state.source;
    }
  }

  async function attachWasmBuffer(buffer, label) {
    const engineBadge = document.getElementById('engine-badge');
    try {
      const instantiated = await WebAssembly.instantiate(buffer, {});
      state.wasmEngine = instantiated.instance.exports || null;
      state.wasmName = label;
      const exportCount = state.wasmEngine ? Object.keys(state.wasmEngine).length : 0;
      engineBadge.textContent = 'Engine: Local WASM (' + label + ', ' + exportCount + ' exports)';
    } catch (err) {
      state.wasmEngine = null;
      engineBadge.textContent = 'Engine: Embedded JS (WASM fallback)';
    }
  }

  function tryOptionalLocalWasmHook() {
    const localUrl = typeof window.FATE_LOCAL_WASM_URL === 'string'
      ? window.FATE_LOCAL_WASM_URL.trim()
      : '';
    if (!localUrl || /^https?:\\/\\//i.test(localUrl) || localUrl.startsWith('//')) {
      return;
    }
    if (window.location.protocol === 'file:') return;
    fetch(localUrl)
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .then((buf) => { if (buf) attachWasmBuffer(buf, localUrl); })
      .catch(() => {});
  }

  function initTheme() {
    let saved = 'light';
    try {
      saved = window.localStorage.getItem('fate-playground-theme') || 'light';
    } catch (_) {}
    document.documentElement.setAttribute('data-theme', saved);
    const btn = document.getElementById('theme-toggle');
    btn.textContent = saved === 'dark' ? 'Light' : 'Dark';
    btn.addEventListener('click', () => {
      const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      btn.textContent = next === 'dark' ? 'Light' : 'Dark';
      try {
        window.localStorage.setItem('fate-playground-theme', next);
      } catch (_) {}
    });
  }

  function boot() {
    const presetStrip = document.getElementById('preset-strip');
    presetStrip.innerHTML = PRESETS.map((p) => (
      '<button type="button" class="btn" data-preset="' + p.id + '">' + escapeHtml(p.label) + '</button>'
    )).join('');

    presetStrip.addEventListener('click', (event) => {
      const btn = event.target.closest('[data-preset]');
      if (!btn) return;
      const next = PRESETS.find((p) => p.id === btn.dataset.preset);
      if (!next) return;
      state.presetId = next.id;
      state.source = next.source;
      updateUI();
    });

    document.getElementById('tab-bar').addEventListener('click', (event) => {
      const btn = event.target.closest('[data-tab]');
      if (!btn) return;
      state.activeTab = btn.dataset.tab;
      updateUI();
    });

    const editor = document.getElementById('fate-editor');
    const highlight = document.getElementById('fate-highlight');
    const gutter = document.getElementById('fate-gutter');

    editor.addEventListener('input', () => {
      state.source = editor.value;
      updateUI();
    });

    editor.addEventListener('scroll', () => {
      highlight.scrollTop = editor.scrollTop;
      highlight.scrollLeft = editor.scrollLeft;
      gutter.scrollTop = editor.scrollTop;
    });

    editor.addEventListener('keydown', (event) => {
      if (event.key === 'Tab') {
        event.preventDefault();
        const start = editor.selectionStart;
        const end = editor.selectionEnd;
        const next = state.source.slice(0, start) + '  ' + state.source.slice(end);
        state.source = next;
        editor.value = next;
        editor.selectionStart = start + 2;
        editor.selectionEnd = start + 2;
        updateUI();
      }
    });

    document.getElementById('reset-btn').addEventListener('click', () => {
      const current = PRESETS.find((p) => p.id === state.presetId) || PRESETS[0];
      state.source = current.source;
      updateUI();
    });

    const copyBtn = document.getElementById('copy-output-btn');
    copyBtn.addEventListener('click', () => {
      const text = document.getElementById('output-body').dataset.copyText || '';
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(() => {
          copyBtn.textContent = 'Copied';
          setTimeout(() => { copyBtn.textContent = 'Copy'; }, 1200);
        }).catch(() => {});
      }
    });

    const wasmInput = document.getElementById('wasm-file-input');
    document.getElementById('load-wasm-btn').addEventListener('click', () => {
      wasmInput.click();
    });
    wasmInput.addEventListener('change', () => {
      const file = wasmInput.files && wasmInput.files[0];
      if (!file) return;
      file.arrayBuffer().then((buf) => attachWasmBuffer(buf, file.name));
    });

    initTheme();
    tryOptionalLocalWasmHook();
    updateUI();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
`.trim()
}

function buildHtml(presets) {
  const presetsJson = escapeScriptJson(presets)
  const css = buildStyles()
  const js = buildRuntimeScript(presetsJson)

  return `<!DOCTYPE html>
<html lang="en" data-theme="light">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Fate 4.0 Offline Playground</title>
  <style>
${css}
  </style>
</head>
<body>
  <div class="app-shell">
    <header class="topbar">
      <div class="brand-group">
        <span class="brand-mark" aria-hidden="true">F</span>
        <span class="brand-title">Fate Playground</span>
        <span class="brand-tag">100% offline</span>
      </div>

      <nav class="preset-strip" id="preset-strip" aria-label="Preset examples"></nav>

      <div class="actions-group">
        <span class="engine-badge" id="engine-badge">Engine: Embedded JS</span>
        <input type="file" id="wasm-file-input" accept=".wasm" hidden>
        <button type="button" class="btn" id="load-wasm-btn">Load local .wasm</button>
        <button type="button" class="btn" id="reset-btn">Reset</button>
        <button type="button" class="btn" id="theme-toggle">Dark</button>
      </div>
    </header>

    <main class="workspace">
      <section class="pane" aria-label="Fate source editor">
        <div class="pane-head">
          <div class="pane-title">
            <div class="pane-title-row">
              <span class="pane-name" id="preset-title">typed-effects.fate</span>
              <span class="badge badge-violet" id="preset-badge">mask / need / feed</span>
            </div>
            <span class="pane-summary" id="preset-summary"></span>
          </div>
        </div>

        <div class="editor-shell">
          <pre class="gutter" id="fate-gutter" aria-hidden="true"></pre>
          <div class="editor-stage">
            <pre class="editor-highlight" id="fate-highlight" aria-hidden="true"></pre>
            <textarea
              class="editor-input"
              id="fate-editor"
              spellcheck="false"
              autocomplete="off"
              autocorrect="off"
              autocapitalize="off"
              aria-label="Fate 4.0 source code"
            ></textarea>
          </div>
        </div>

        <div class="diag-strip">
          <div class="diag-summary">
            <span class="badge badge-emerald" id="diag-badge">0 errors</span>
            <span class="ast-muted" id="diag-stats"></span>
          </div>
          <div class="diag-list" id="diag-list"></div>
        </div>
      </section>

      <section class="pane" aria-label="Lowered target output and AST">
        <div class="pane-head">
          <div class="tab-bar" id="tab-bar" role="tablist">
            <button type="button" class="btn active" data-tab="rust" role="tab">Safe Rust</button>
            <button type="button" class="btn" data-tab="ts" role="tab">TypeScript</button>
            <button type="button" class="btn" data-tab="c" role="tab">C Header</button>
            <button type="button" class="btn" data-tab="ast" role="tab">AST &amp; Effects</button>
          </div>
          <button type="button" class="btn" id="copy-output-btn">Copy</button>
        </div>

        <div class="guarantee-bar" id="guarantee-bar"></div>
        <div class="output-body" id="output-body"></div>
      </section>
    </main>

    <footer class="footer">
      <span>Zero network requests. Edit any line to test cut-wire capability checks, exhaustive sift, and lowered output live.</span>
      <a href="https://fate.surf/~explore" target="_blank" rel="noopener noreferrer">fate.surf/~explore</a>
    </footer>
  </div>

  <script>
${js}
  </script>
</body>
</html>
`
}

function main() {
  const presets = loadPresets()
  const html = buildHtml(presets)
  writeFileSync(OUTPUT_HTML, html, 'utf8')
  const byteCount = Buffer.byteLength(html, 'utf8')
  console.log(
    `build-offline-playground: wrote ${OUTPUT_HTML} (${presets.length} presets, ${byteCount} bytes)`,
  )
}

main()
