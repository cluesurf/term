#include "tree_sitter/parser.h"
#include <stdbool.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

enum TokenType {
  NEWLINE,
  INDENT,
  DEDENT,
  TEXT_CONTENT,
  MATH_CONTENT,
  PAREN_ENTER,
  PAREN_CLOSE,
  PAREN_TEXT_CONTENT,
  PAREN_MATH_CONTENT,
  PAREN_PATTERN_CONTENT,
  PAREN_DOUBLE_CONTENT,
  PAREN_VERBATIM_CONTENT,
  INLINE_TEXT_START,
  INLINE_TEXT_CONTENT,
  TEXT_BLOCK_ENTER,
  TEXT_BLOCK_CONTENT,
  VERBATIM_BLOCK_BODY,
  NESTED_VERBATIM_BLOCK_BODY,
  ERROR_SENTINEL,
};

#define MAX_INDENT_STACK 256
#define MAX_PAREN_STACK 64

typedef struct {
  uint16_t indent_stack[MAX_INDENT_STACK];
  uint16_t stack_len;
  uint16_t paren_stack[MAX_PAREN_STACK];
  uint16_t paren_len;
} Scanner;

static inline void advance(TSLexer *lexer) {
  lexer->advance(lexer, false);
}

static inline void skip(TSLexer *lexer) {
  lexer->advance(lexer, true);
}

static inline bool is_interp_ident_start(int32_t c) {
  return (c >= 'a' && c <= 'z') ||
         (c >= 'A' && c <= 'Z') ||
         c == '_';
}

static inline bool is_ascii_digit(int32_t c) {
  return c >= '0' && c <= '9';
}

/*
 * Inspect a `{` run at the current lexer position.
 * Marks end immediately after the `{` run so if it turns out to be literal text,
 * the caller can emit it directly as content.
 *
 * Returns true if the `{` run starts a valid interpolation (so the caller should
 * return false and let the grammar's interpolation rule match).
 */
static bool is_interpolation_ahead(
  TSLexer *lexer,
  bool double_only,
  bool allow_bare_int
) {
  uint32_t open_braces = 0;
  while (lexer->lookahead == '{') {
    advance(lexer);
    open_braces++;
  }
  lexer->mark_end(lexer);

  if (double_only && open_braces < 2) {
    return false;
  }

  while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
    advance(lexer);
  }

  if (is_interp_ident_start(lexer->lookahead)) {
    return true;
  }

  if (allow_bare_int || open_braces >= 2) {
    if (lexer->lookahead == '-' || is_ascii_digit(lexer->lookahead)) {
      if (lexer->lookahead == '-') {
        advance(lexer);
      }
      bool has_digits = false;
      while (is_ascii_digit(lexer->lookahead)) {
        advance(lexer);
        has_digits = true;
      }
      if (has_digits && lexer->lookahead == '}') {
        uint32_t close_braces = 0;
        while (lexer->lookahead == '}' && close_braces < open_braces) {
          advance(lexer);
          close_braces++;
        }
        if (close_braces == open_braces) {
          return true;
        }
      }
    }
  }

  return false;
}

/*
 * Inspect `{` inside `math(...)` or `$...$`.
 * Marks end immediately after the single `{` so non-interpolations (including
 * nested sets like `{{a, b}, {c, d}}`) consume only one literal `{` at a time.
 * Returns true for double-brace expressions `{{expr}}` or single-brace bare
 * Term identifiers `{ident}`.
 */
static bool is_math_interpolation_ahead(TSLexer *lexer) {
  if (lexer->lookahead != '{') {
    return false;
  }
  advance(lexer);
  lexer->mark_end(lexer);

  if (lexer->lookahead == '{') {
    advance(lexer);
    while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
      advance(lexer);
    }
    int32_t next = lexer->lookahead;
    if (is_interp_ident_start(next) || next == '(' || next == '\'' || is_ascii_digit(next)) {
      return true;
    }
    return false;
  }

  while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
    advance(lexer);
  }

  int32_t c = lexer->lookahead;
  if (!((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c == '_')) {
    return false;
  }
  advance(lexer);

  bool prev_dash = false;
  while (!lexer->eof(lexer)) {
    c = lexer->lookahead;
    if ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || is_ascii_digit(c) || c == '_') {
      prev_dash = false;
      advance(lexer);
    } else if (c == '-' && !prev_dash) {
      prev_dash = true;
      advance(lexer);
    } else {
      break;
    }
  }
  if (prev_dash) {
    return false;
  }

  while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
    advance(lexer);
  }

  return lexer->lookahead == '}';
}

/*
 * Scan single-line quoted content inside `'...'` or `$...$`.
 * Stops on delimiter, `\`, `\r`, `\n`, EOF, or an interpolation `{...}`.
 */
static bool scan_quoted_content(
  TSLexer *lexer,
  int32_t delimiter,
  enum TokenType token_type
) {
  bool has_content = false;
  bool math_mode = (token_type == MATH_CONTENT);

  while (!lexer->eof(lexer)) {
    int32_t c = lexer->lookahead;
    if (c == delimiter || c == '\\' || c == '\r' || c == '\n') {
      break;
    }

    if (c == '{') {
      if (has_content) {
        break;
      }
      if (math_mode ? is_math_interpolation_ahead(lexer)
                    : is_interpolation_ahead(lexer, false, false)) {
        return false;
      }
      lexer->result_symbol = token_type;
      return true;
    }

    advance(lexer);
    has_content = true;
  }

  if (has_content) {
    lexer->mark_end(lexer);
    lexer->result_symbol = token_type;
    return true;
  }

  return false;
}

/*
 * Scan balanced-parenthesis grammar literal content (`text(...)`, `math(...)`,
 * `pattern(...)`, `query(...)`, `glob(...)`, `schedule(...)`).
 * Tracks inner `(` / `)` depth in `scanner->paren_stack[scanner->paren_len - 1]`.
 */
static bool scan_paren_content(
  Scanner *scanner,
  TSLexer *lexer,
  enum TokenType token_type,
  bool verbatim_escapes,
  bool double_only,
  bool allow_bare_int,
  bool math_mode,
  bool allow_interp
) {
  if (scanner->paren_len == 0) {
    return false;
  }

  uint16_t *depth = &scanner->paren_stack[scanner->paren_len - 1];
  bool has_content = false;

  while (!lexer->eof(lexer)) {
    int32_t c = lexer->lookahead;

    if (c == ')') {
      if (*depth == 0) {
        break;
      }
      (*depth)--;
      advance(lexer);
      has_content = true;
      continue;
    }

    if (c == '(') {
      (*depth)++;
      advance(lexer);
      has_content = true;
      continue;
    }

    if (c == '\\') {
      if (!verbatim_escapes) {
        break;
      }
      advance(lexer);
      if (!lexer->eof(lexer)) {
        advance(lexer);
      }
      has_content = true;
      continue;
    }

    if (c == '\r' || c == '\n') {
      /* Stop unclosed balanced-paren grammar literals at end-of-line so a missing `)`
         never swallows the rest of the source file. */
      break;
    }

    if (c == '{' && allow_interp) {
      if (has_content) {
        break;
      }
      if (math_mode ? is_math_interpolation_ahead(lexer)
                    : is_interpolation_ahead(lexer, double_only, allow_bare_int)) {
        return false;
      }
      lexer->result_symbol = token_type;
      return true;
    }

    advance(lexer);
    has_content = true;
  }

  if (has_content) {
    lexer->mark_end(lexer);
    lexer->result_symbol = token_type;
    return true;
  }

  return false;
}

/*
 * Scan inline `text ...` content through end of line (not stopped by `,` or `#`).
 */
static bool scan_inline_text_content(TSLexer *lexer) {
  bool has_content = false;

  while (!lexer->eof(lexer)) {
    int32_t c = lexer->lookahead;
    if (c == '\r' || c == '\n' || c == '\\') {
      break;
    }

    if (c == '{') {
      if (has_content) {
        break;
      }
      if (is_interpolation_ahead(lexer, false, true)) {
        return false;
      }
      lexer->result_symbol = INLINE_TEXT_CONTENT;
      return true;
    }

    advance(lexer);
    has_content = true;
  }

  if (has_content) {
    lexer->mark_end(lexer);
    lexer->result_symbol = INLINE_TEXT_CONTENT;
    return true;
  }

  return false;
}

/*
 * Scan indented block content for `text` / `role text` blocks with `{expr}`
 * interpolation and backslash escapes.
 */
static bool scan_text_block_content(
  Scanner *scanner,
  TSLexer *lexer,
  const bool *valid_symbols
) {
  if (scanner->stack_len == 0) {
    return false;
  }
  uint16_t base_indent = scanner->indent_stack[scanner->stack_len - 1];
  bool has_content = false;
  lexer->mark_end(lexer);

  for (;;) {
    if (lexer->eof(lexer)) {
      if (has_content) {
        lexer->result_symbol = TEXT_BLOCK_CONTENT;
        return true;
      }
      if (valid_symbols[DEDENT] && scanner->stack_len > 1) {
        scanner->stack_len--;
        lexer->result_symbol = DEDENT;
        return true;
      }
      return false;
    }

    if (lexer->get_column(lexer) == 0) {
      uint16_t line_indent = 0;
      for (;;) {
        line_indent = 0;
        while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
          if (lexer->lookahead == '\t') {
            line_indent = (uint16_t)(base_indent + 1);
          } else {
            line_indent++;
          }
          advance(lexer);
        }
        if (lexer->lookahead == '\r') {
          advance(lexer);
          if (lexer->lookahead == '\n') {
            advance(lexer);
          }
          continue;
        }
        if (lexer->lookahead == '\n') {
          advance(lexer);
          continue;
        }
        break;
      }

      if (lexer->eof(lexer) || line_indent <= base_indent) {
        if (has_content) {
          lexer->result_symbol = TEXT_BLOCK_CONTENT;
          return true;
        }
        if (lexer->lookahead == '#') {
          return false;
        }
        if (lexer->eof(lexer)) {
          line_indent = 0;
        }
        if (line_indent < base_indent &&
            valid_symbols[DEDENT] &&
            scanner->stack_len > 1) {
          scanner->stack_len--;
          lexer->result_symbol = DEDENT;
          return true;
        }
        return false;
      }

      has_content = true;
      lexer->mark_end(lexer);
    }

    int32_t c = lexer->lookahead;
    if (c == '\\') {
      break;
    }
    if (c == '{') {
      if (has_content) {
        break;
      }
      if (is_interpolation_ahead(lexer, false, true)) {
        return false;
      }
      lexer->result_symbol = TEXT_BLOCK_CONTENT;
      return true;
    }
    if (c == '\r') {
      advance(lexer);
      if (lexer->lookahead == '\n') {
        advance(lexer);
      }
      has_content = true;
      lexer->mark_end(lexer);
      continue;
    }
    if (c == '\n') {
      advance(lexer);
      has_content = true;
      lexer->mark_end(lexer);
      continue;
    }

    advance(lexer);
    has_content = true;
    lexer->mark_end(lexer);
  }

  if (has_content) {
    lexer->result_symbol = TEXT_BLOCK_CONTENT;
    return true;
  }

  return false;
}

/*
 * Scan a verbatim indented block (`role typescript`, `role rust`, `role query`,
 * `role math`, `role pattern`, `role glob`, `role schedule`, `role json`, etc.).
 * Preserves blank lines inside the block and stops cleanly before any line
 * indented at or less than the opener's indentation.
 */
static bool scan_verbatim_block_body(
  Scanner *scanner,
  TSLexer *lexer,
  const bool *valid_symbols,
  enum TokenType token_type
) {
  if (scanner->stack_len == 0) {
    return false;
  }
  uint16_t base_indent = scanner->indent_stack[scanner->stack_len - 1];
  bool has_content = false;
  lexer->mark_end(lexer);

  for (;;) {
    uint16_t line_indent = 0;
    for (;;) {
      line_indent = 0;
      while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
        if (lexer->lookahead == '\t') {
          line_indent = (uint16_t)(base_indent + 1);
        } else {
          line_indent++;
        }
        advance(lexer);
      }
      if (lexer->lookahead == '\r') {
        advance(lexer);
        if (lexer->lookahead == '\n') {
          advance(lexer);
        }
        continue;
      }
      if (lexer->lookahead == '\n') {
        advance(lexer);
        continue;
      }
      break;
    }

    if (lexer->eof(lexer) || line_indent <= base_indent) {
      if (has_content) {
        lexer->result_symbol = token_type;
        return true;
      }
      if (lexer->lookahead == '#') {
        return false;
      }
      if (lexer->eof(lexer)) {
        line_indent = 0;
      }
      if (line_indent < base_indent &&
          valid_symbols[DEDENT] &&
          scanner->stack_len > 1) {
        scanner->stack_len--;
        lexer->result_symbol = DEDENT;
        return true;
      }
      return false;
    }

    while (!lexer->eof(lexer) &&
           lexer->lookahead != '\r' &&
           lexer->lookahead != '\n') {
      advance(lexer);
    }
    if (lexer->lookahead == '\r') {
      advance(lexer);
      if (lexer->lookahead == '\n') {
        advance(lexer);
      }
    } else if (lexer->lookahead == '\n') {
      advance(lexer);
    }

    has_content = true;
    lexer->mark_end(lexer);
  }
}

void *tree_sitter_tree_external_scanner_create(void) {
  Scanner *scanner = (Scanner *)calloc(1, sizeof(Scanner));
  if (scanner != NULL) {
    scanner->indent_stack[0] = 0;
    scanner->stack_len = 1;
    scanner->paren_len = 0;
  }
  return scanner;
}

void tree_sitter_tree_external_scanner_destroy(void *payload) {
  free(payload);
}

unsigned tree_sitter_tree_external_scanner_serialize(void *payload, char *buffer) {
  Scanner *scanner = (Scanner *)payload;
  if (scanner == NULL || scanner->stack_len == 0) {
    return 0;
  }

  size_t size = 0;
  uint16_t indent_count = scanner->stack_len;
  if (indent_count > MAX_INDENT_STACK) {
    indent_count = MAX_INDENT_STACK;
  }

  /* Ensure we never exceed TREE_SITTER_SERIALIZATION_BUFFER_SIZE (1024 bytes). */
  size_t max_indent = (TREE_SITTER_SERIALIZATION_BUFFER_SIZE - 2 * sizeof(uint16_t)) / sizeof(uint16_t);
  if (indent_count > max_indent) {
    indent_count = (uint16_t)max_indent;
  }

  memcpy(buffer + size, &indent_count, sizeof(uint16_t));
  size += sizeof(uint16_t);

  for (uint16_t i = 0; i < indent_count; i++) {
    uint16_t val = scanner->indent_stack[i];
    memcpy(buffer + size, &val, sizeof(uint16_t));
    size += sizeof(uint16_t);
  }

  uint16_t paren_count = scanner->paren_len;
  if (paren_count > MAX_PAREN_STACK) {
    paren_count = MAX_PAREN_STACK;
  }
  size_t remaining_entries = 0;
  if (TREE_SITTER_SERIALIZATION_BUFFER_SIZE > size + sizeof(uint16_t)) {
    remaining_entries = (TREE_SITTER_SERIALIZATION_BUFFER_SIZE - size - sizeof(uint16_t)) / sizeof(uint16_t);
  }
  if (paren_count > remaining_entries) {
    paren_count = (uint16_t)remaining_entries;
  }

  memcpy(buffer + size, &paren_count, sizeof(uint16_t));
  size += sizeof(uint16_t);

  for (uint16_t i = 0; i < paren_count; i++) {
    uint16_t val = scanner->paren_stack[i];
    memcpy(buffer + size, &val, sizeof(uint16_t));
    size += sizeof(uint16_t);
  }

  return (unsigned)size;
}

void tree_sitter_tree_external_scanner_deserialize(
  void *payload,
  const char *buffer,
  unsigned length
) {
  Scanner *scanner = (Scanner *)payload;
  if (scanner == NULL) {
    return;
  }

  scanner->indent_stack[0] = 0;
  scanner->stack_len = 1;
  scanner->paren_len = 0;

  if (buffer == NULL || length < sizeof(uint16_t)) {
    return;
  }

  size_t offset = 0;
  uint16_t indent_count = 0;
  memcpy(&indent_count, buffer + offset, sizeof(uint16_t));
  offset += sizeof(uint16_t);
  if (indent_count == 0) {
    return;
  }

  size_t available_indent = (length - offset) / sizeof(uint16_t);
  if (indent_count > available_indent) {
    indent_count = (uint16_t)available_indent;
  }
  if (indent_count > MAX_INDENT_STACK) {
    indent_count = MAX_INDENT_STACK;
  }

  for (uint16_t i = 0; i < indent_count; i++) {
    uint16_t val = 0;
    memcpy(&val, buffer + offset, sizeof(uint16_t));
    offset += sizeof(uint16_t);
    scanner->indent_stack[i] = val;
  }
  scanner->stack_len = indent_count;

  if (offset + sizeof(uint16_t) > length) {
    return;
  }

  uint16_t paren_count = 0;
  memcpy(&paren_count, buffer + offset, sizeof(uint16_t));
  offset += sizeof(uint16_t);

  size_t available_paren = (length - offset) / sizeof(uint16_t);
  if (paren_count > available_paren) {
    paren_count = (uint16_t)available_paren;
  }
  if (paren_count > MAX_PAREN_STACK) {
    paren_count = MAX_PAREN_STACK;
  }

  for (uint16_t i = 0; i < paren_count; i++) {
    uint16_t val = 0;
    memcpy(&val, buffer + offset, sizeof(uint16_t));
    offset += sizeof(uint16_t);
    scanner->paren_stack[i] = val;
  }
  scanner->paren_len = paren_count;
}

bool tree_sitter_tree_external_scanner_scan(
  void *payload,
  TSLexer *lexer,
  const bool *valid_symbols
) {
  Scanner *scanner = (Scanner *)payload;
  if (scanner == NULL) {
    return false;
  }

  /* During error recovery Tree-sitter sets all valid_symbols to true. */
  if (valid_symbols[ERROR_SENTINEL]) {
    return false;
  }

  /* 0. Push balanced-paren tracking frame immediately after `name(`. */
  if (valid_symbols[PAREN_ENTER]) {
    if (scanner->paren_len < MAX_PAREN_STACK) {
      scanner->paren_stack[scanner->paren_len] = 0;
      scanner->paren_len++;
    }
    lexer->mark_end(lexer);
    lexer->result_symbol = PAREN_ENTER;
    return true;
  }

  /* 1. Single-quoted `'...'` text literal content. */
  if (valid_symbols[TEXT_CONTENT]) {
    return scan_quoted_content(lexer, '\'', TEXT_CONTENT);
  }

  /* 2. Single-line `$...$` math literal content. */
  if (valid_symbols[MATH_CONTENT]) {
    return scan_quoted_content(lexer, '$', MATH_CONTENT);
  }

  /* 3. Balanced-paren grammar literal content & closing `)`. */
  if (valid_symbols[PAREN_TEXT_CONTENT] ||
      valid_symbols[PAREN_MATH_CONTENT] ||
      valid_symbols[PAREN_PATTERN_CONTENT] ||
      valid_symbols[PAREN_DOUBLE_CONTENT] ||
      valid_symbols[PAREN_VERBATIM_CONTENT] ||
      valid_symbols[PAREN_CLOSE]) {
    if (valid_symbols[PAREN_TEXT_CONTENT]) {
      if (scan_paren_content(scanner, lexer, PAREN_TEXT_CONTENT, false, false, true, false, true)) {
        return true;
      }
    } else if (valid_symbols[PAREN_MATH_CONTENT]) {
      if (scan_paren_content(scanner, lexer, PAREN_MATH_CONTENT, false, false, false, true, true)) {
        return true;
      }
    } else if (valid_symbols[PAREN_PATTERN_CONTENT]) {
      if (scan_paren_content(scanner, lexer, PAREN_PATTERN_CONTENT, true, false, false, false, true)) {
        return true;
      }
    } else if (valid_symbols[PAREN_DOUBLE_CONTENT]) {
      if (scan_paren_content(scanner, lexer, PAREN_DOUBLE_CONTENT, true, true, true, false, true)) {
        return true;
      }
    } else if (valid_symbols[PAREN_VERBATIM_CONTENT]) {
      if (scan_paren_content(scanner, lexer, PAREN_VERBATIM_CONTENT, true, false, false, false, false)) {
        return true;
      }
    }

    if (valid_symbols[PAREN_CLOSE] &&
        lexer->lookahead == ')' &&
        scanner->paren_len > 0 &&
        scanner->paren_stack[scanner->paren_len - 1] == 0) {
      scanner->paren_len--;
      advance(lexer);
      lexer->mark_end(lexer);
      lexer->result_symbol = PAREN_CLOSE;
      return true;
    }

    return false;
  }

  /* 4. Inline `text ...` line scope opener and content. */
  if (valid_symbols[INLINE_TEXT_START] && lexer->lookahead == ' ') {
    advance(lexer);
    lexer->mark_end(lexer);
    while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
      advance(lexer);
    }
    if (!lexer->eof(lexer) &&
        lexer->lookahead != '\r' &&
        lexer->lookahead != '\n' &&
        lexer->lookahead != '#') {
      lexer->result_symbol = INLINE_TEXT_START;
      return true;
    }
    if (valid_symbols[NEWLINE]) {
      if (lexer->lookahead == '\r') {
        advance(lexer);
        if (lexer->lookahead == '\n') {
          advance(lexer);
        }
        lexer->mark_end(lexer);
        lexer->result_symbol = NEWLINE;
        return true;
      }
      if (lexer->lookahead == '\n') {
        advance(lexer);
        lexer->mark_end(lexer);
        lexer->result_symbol = NEWLINE;
        return true;
      }
      if (lexer->eof(lexer)) {
        lexer->mark_end(lexer);
        lexer->result_symbol = NEWLINE;
        return true;
      }
    }
    return false;
  }

  if (valid_symbols[INLINE_TEXT_CONTENT]) {
    if (lexer->lookahead != '\r' && lexer->lookahead != '\n' && !lexer->eof(lexer)) {
      return scan_inline_text_content(lexer);
    }
  }

  /* 5. Indented `text` / `role text` block content (already inside block). */
  if (valid_symbols[TEXT_BLOCK_CONTENT]) {
    return scan_text_block_content(scanner, lexer, valid_symbols);
  }

  /* 6. Enter indented `text` / `role text` block when next non-blank line is deeper. */
  if (valid_symbols[TEXT_BLOCK_ENTER] &&
      (lexer->get_column(lexer) == 0 ||
       lexer->lookahead == '\n' ||
       lexer->lookahead == '\r' ||
       lexer->eof(lexer))) {
    lexer->mark_end(lexer);
    uint16_t current_indent = scanner->indent_stack[scanner->stack_len - 1];
    uint16_t line_indent = 0;
    for (;;) {
      line_indent = 0;
      while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
        if (lexer->lookahead == '\t') {
          line_indent = (uint16_t)(current_indent + 1);
        } else {
          line_indent++;
        }
        skip(lexer);
      }
      if (lexer->lookahead == '\r') {
        skip(lexer);
        if (lexer->lookahead == '\n') {
          skip(lexer);
        }
        continue;
      }
      if (lexer->lookahead == '\n') {
        skip(lexer);
        continue;
      }
      break;
    }

    if (!lexer->eof(lexer) && line_indent > current_indent) {
      lexer->result_symbol = TEXT_BLOCK_ENTER;
      return true;
    }
    if (lexer->lookahead == '#') {
      return false;
    }
    if (lexer->eof(lexer)) {
      line_indent = 0;
    }
    if (line_indent < current_indent &&
        valid_symbols[DEDENT] &&
        scanner->stack_len > 1) {
      scanner->stack_len--;
      lexer->result_symbol = DEDENT;
      return true;
    }
    return false;
  }

  /* 7. Verbatim indented blocks (`role typescript`, `role rust`, `role query`, etc.). */
  if (valid_symbols[VERBATIM_BLOCK_BODY] &&
      (lexer->get_column(lexer) == 0 ||
       lexer->lookahead == '\n' ||
       lexer->lookahead == '\r' ||
       lexer->eof(lexer))) {
    return scan_verbatim_block_body(scanner, lexer, valid_symbols, VERBATIM_BLOCK_BODY);
  }

  if (valid_symbols[NESTED_VERBATIM_BLOCK_BODY] &&
      scanner->stack_len > 1 &&
      (lexer->get_column(lexer) == 0 ||
       lexer->lookahead == '\n' ||
       lexer->lookahead == '\r' ||
       lexer->eof(lexer))) {
    return scan_verbatim_block_body(scanner, lexer, valid_symbols, NESTED_VERBATIM_BLOCK_BODY);
  }

  /* 8. Handle statement-terminating NEWLINE (or EOF). */
  if (valid_symbols[NEWLINE]) {
    while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
      skip(lexer);
    }
    if (lexer->lookahead == '\r') {
      advance(lexer);
      if (lexer->lookahead == '\n') {
        advance(lexer);
      }
      lexer->mark_end(lexer);
      lexer->result_symbol = NEWLINE;
      return true;
    }
    if (lexer->lookahead == '\n') {
      advance(lexer);
      lexer->mark_end(lexer);
      lexer->result_symbol = NEWLINE;
      return true;
    }
    if (lexer->eof(lexer)) {
      lexer->mark_end(lexer);
      lexer->result_symbol = NEWLINE;
      return true;
    }
    return false;
  }

  /* 9. Handle INDENT / DEDENT at the start of a line, after a comment line, or at EOF. */
  if ((valid_symbols[INDENT] || valid_symbols[DEDENT]) &&
      (lexer->get_column(lexer) == 0 ||
       lexer->lookahead == '\n' ||
       lexer->lookahead == '\r' ||
       lexer->eof(lexer))) {
    lexer->mark_end(lexer);

    /* Skip any trailing newline from a preceding comment plus any blank lines,
       measuring the indentation of the next non-blank line. */
    uint16_t indent_length = 0;
    for (;;) {
      indent_length = 0;
      while (lexer->lookahead == ' ') {
        indent_length++;
        skip(lexer);
      }
      if (lexer->lookahead == '\r') {
        skip(lexer);
        if (lexer->lookahead == '\n') {
          skip(lexer);
        }
        continue;
      }
      if (lexer->lookahead == '\n') {
        skip(lexer);
        continue;
      }
      break;
    }

    /* Comment-only lines never change indentation depth; let extras consume the comment. */
    if (lexer->lookahead == '#') {
      return false;
    }

    /* At EOF, unwind any remaining open indentation levels to 0. */
    if (lexer->eof(lexer)) {
      indent_length = 0;
    }

    uint16_t current_indent = scanner->indent_stack[scanner->stack_len - 1];

    if (indent_length < current_indent && valid_symbols[DEDENT] && scanner->stack_len > 1) {
      scanner->stack_len--;
      lexer->result_symbol = DEDENT;
      return true;
    }

    if (indent_length > current_indent && valid_symbols[INDENT]) {
      if (scanner->stack_len < MAX_INDENT_STACK) {
        scanner->indent_stack[scanner->stack_len] = indent_length;
        scanner->stack_len++;
      }
      lexer->result_symbol = INDENT;
      return true;
    }

    return false;
  }

  return false;
}
