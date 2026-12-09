#include "tree_sitter/parser.h"
#include <stdbool.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

enum TokenType {
  NEWLINE,
  INDENT,
  DEDENT,
  RAW_TEXT_LITERAL,
  TEXT_CONTENT,
  ERROR_SENTINEL,
};

#define MAX_INDENT_STACK 256

typedef struct {
  uint16_t indent_stack[MAX_INDENT_STACK];
  uint16_t stack_len;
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
         c == '_' || c == '@' || c == '.' || c == '/' || c == '(';
}

static inline bool is_ascii_digit(int32_t c) {
  return c >= '0' && c <= '9';
}

static bool scan_raw_text_literal(TSLexer *lexer) {
  if (lexer->lookahead != '<') {
    return false;
  }
  advance(lexer);
  if (lexer->lookahead != '<') {
    return false;
  }
  advance(lexer);

  while (!lexer->eof(lexer)) {
    if (lexer->lookahead == '>') {
      advance(lexer);
      if (lexer->lookahead == '>') {
        /* Consume the full contiguous run of '>' so <<<.+?>>> closes cleanly. */
        while (lexer->lookahead == '>') {
          advance(lexer);
        }
        lexer->mark_end(lexer);
        lexer->result_symbol = RAW_TEXT_LITERAL;
        return true;
      }
    } else {
      advance(lexer);
    }
  }

  return false;
}

/*
 * Scan literal text content inside `<...>`.
 * Runs before `extras` so `#` inside `<{row}#>` or `<#ff0000>` is never
 * misclassified as a line comment, and `{` only starts an interpolation when
 * followed by a Term identifier/path/call or a bare integer `{123}` (matching
 * Term's lexer so JSON `<{"a":1}>` and regex quantifiers `<[0-9]{3,5}>` stay
 * plain text).
 */
static bool scan_text_content(TSLexer *lexer) {
  bool has_content = false;

  while (!lexer->eof(lexer)) {
    int32_t c = lexer->lookahead;
    if (c == '<' || c == '>' || c == '\\') {
      break;
    }

    if (c == '{') {
      if (has_content) {
        break;
      }
      /* At the start of a `{` run: inspect what follows without committing past it. */
      uint32_t open_braces = 0;
      while (lexer->lookahead == '{') {
        advance(lexer);
        open_braces++;
      }
      /* Mark end right after the `{` run in case it turns out to be literal text. */
      lexer->mark_end(lexer);

      while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
        advance(lexer);
      }

      if (is_interp_ident_start(lexer->lookahead)) {
        return false;
      }

      /* Check for bare integer interpolation like `{123}` or `{-1}`. */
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
            return false;
          }
        }
      }

      /* Otherwise the `{` run is literal text. */
      lexer->result_symbol = TEXT_CONTENT;
      return true;
    }

    advance(lexer);
    has_content = true;
  }

  if (has_content) {
    lexer->mark_end(lexer);
    lexer->result_symbol = TEXT_CONTENT;
    return true;
  }

  return false;
}

void *tree_sitter_tree_external_scanner_create(void) {
  Scanner *scanner = (Scanner *)calloc(1, sizeof(Scanner));
  if (scanner != NULL) {
    scanner->indent_stack[0] = 0;
    scanner->stack_len = 1;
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
  uint16_t count = scanner->stack_len;
  if (count > MAX_INDENT_STACK) {
    count = MAX_INDENT_STACK;
  }

  /* Ensure we never exceed TREE_SITTER_SERIALIZATION_BUFFER_SIZE (1024 bytes). */
  size_t max_entries = (TREE_SITTER_SERIALIZATION_BUFFER_SIZE - sizeof(uint16_t)) / sizeof(uint16_t);
  if (count > max_entries) {
    count = (uint16_t)max_entries;
  }

  memcpy(buffer + size, &count, sizeof(uint16_t));
  size += sizeof(uint16_t);

  for (uint16_t i = 0; i < count; i++) {
    uint16_t val = scanner->indent_stack[i];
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

  if (buffer == NULL || length < sizeof(uint16_t)) {
    return;
  }

  uint16_t count = 0;
  memcpy(&count, buffer, sizeof(uint16_t));
  if (count == 0) {
    return;
  }

  size_t available = (length - sizeof(uint16_t)) / sizeof(uint16_t);
  if (count > available) {
    count = (uint16_t)available;
  }
  if (count > MAX_INDENT_STACK) {
    count = MAX_INDENT_STACK;
  }

  for (uint16_t i = 0; i < count; i++) {
    uint16_t val = 0;
    memcpy(&val, buffer + sizeof(uint16_t) + (size_t)i * sizeof(uint16_t), sizeof(uint16_t));
    scanner->indent_stack[i] = val;
  }
  scanner->stack_len = count;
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

  /* 0. Inside `<...>` text literals, scan text content before `extras` can fire. */
  if (valid_symbols[TEXT_CONTENT]) {
    return scan_text_content(lexer);
  }

  /* 1. Handle statement-terminating NEWLINE (or EOF). */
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
    if (!valid_symbols[RAW_TEXT_LITERAL]) {
      return false;
    }
    if (lexer->lookahead == '<') {
      return scan_raw_text_literal(lexer);
    }
    return false;
  }

  /* 2. Handle INDENT / DEDENT at the start of a line, after a comment line, or at EOF. */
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
      while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
        if (lexer->lookahead == '\t') {
          indent_length = (uint16_t)(indent_length + 2);
        } else {
          indent_length++;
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

    /* Same indentation level: allow raw text literal at start of line if valid. */
    if (valid_symbols[RAW_TEXT_LITERAL] && lexer->lookahead == '<') {
      return scan_raw_text_literal(lexer);
    }

    return false;
  }

  /* 3. Handle raw/multiline text literals `<<...>>` anywhere in expression position. */
  if (valid_symbols[RAW_TEXT_LITERAL]) {
    while (lexer->lookahead == ' ' || lexer->lookahead == '\t') {
      skip(lexer);
    }
    if (lexer->lookahead == '<') {
      return scan_raw_text_literal(lexer);
    }
  }

  return false;
}
