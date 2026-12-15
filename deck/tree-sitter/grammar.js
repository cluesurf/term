/**
 * @file Tree-sitter grammar for Term (.term and .tree)
 * @author ClueSurf
 * @license Apache-2.0
 */

/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

const SOFT_KEYWORDS = [
  'deck',
  'form',
  'task',
  'view',
  'look',
  'face',
  'rule',
  'fact',
  'hold',
  'miss',
  'test',
  'hook',
  'dock',
  'bear',
  'mask',
  'suit',
  'band',
  'wear',
  'tree',
  'fuse',
  'mine',
  'mint',
  'load',
  'find',
  'take',
  'like',
  'link',
  'save',
  'firm',
  'flex',
  'rest',
  'host',
  'bind',
  'case',
  'head',
  'have',
  'must',
  'want',
  'mark',
  'fork',
  'walk',
  'sift',
  'back',
  'halt',
  'wait',
  'sandbox',
  'allow',
  'role',
  'text',
  'math',
  'query',
  'pattern',
  'glob',
  'schedule',
  'typescript',
  'javascript',
  'rust',
  'swift',
  'kotlin',
  'code',
  'sql',
  'json',
  'html',
  'css',
  'shell',
  'bash',
  'markdown',
  'python',
  'yaml',
  'toml',
  'xml',
  'latex',
  'term',
  'graphql',
];

const VERBATIM_ROLE_LANGUAGES = [
  'math',
  'query',
  'pattern',
  'glob',
  'schedule',
  'typescript',
  'javascript',
  'rust',
  'swift',
  'kotlin',
  'sql',
  'json',
  'html',
  'css',
  'shell',
  'bash',
  'markdown',
  'python',
  'yaml',
  'toml',
  'xml',
  'latex',
  'term',
  'graphql',
];

module.exports = grammar({
  name: 'tree',

  extras: $ => [
    /[ \t\r\n]+/,
    $.comment,
  ],

  externals: $ => [
    $._newline,
    $._indent,
    $._dedent,
    $.text_content,
    $._math_content,
    $._paren_enter,
    $._paren_close,
    $._paren_text_content,
    $._paren_math_content,
    $._paren_pattern_content,
    $._paren_double_content,
    $._paren_verbatim_content,
    $._inline_text_start,
    $._inline_text_content,
    $._text_block_enter,
    $._text_block_content,
    $._verbatim_block_body,
    $._nested_verbatim_block_body,
    $._error_sentinel,
  ],

  word: $ => $.identifier,

  conflicts: $ => [
    [$._expr_atom, $.member_expression],
    [$.member_expression, $.call_expression],
    [$.inline_expression, $.inline_clause],
    [$._decl_name, $._expr_atom],
    [$._decl_name, $.member_expression],
    [$._target, $._expr_atom],
    [$._target, $.member_expression],
    [$.take_clause, $.inline_clause],
    [$.like_clause, $.inline_clause],
    [$.link_clause, $.inline_clause],
    [$.save_statement, $.inline_clause],
    [$.firm_statement, $.inline_clause],
    [$.flex_statement, $.inline_clause],
    [$.host_statement, $.inline_clause],
    [$.bind_clause, $.inline_clause],
    [$.case_clause, $.inline_clause],
    [$.head_clause, $.inline_clause],
    [$.have_clause, $.inline_clause],
    [$.must_clause, $.inline_clause],
    [$.want_statement, $.inline_clause],
    [$.mark_clause, $.inline_clause],
    [$.rest_clause, $.inline_clause],
    [$.fork_statement, $.inline_clause],
    [$.walk_statement, $.inline_clause],
    [$.sift_statement, $.inline_clause],
    [$.back_statement, $.inline_clause],
    [$.hold_statement, $.inline_clause],
    [$.miss_statement, $.inline_clause],
    [$.halt_statement, $.inline_clause],
    [$.wait_statement, $.inline_clause],
    [$.bear_statement, $.inline_clause],
    [$.allow_clause, $.inline_clause],
    [$.find_statement, $.inline_clause],
    [$.load_statement, $.inline_clause],
    [$.fuse_statement, $.inline_clause],
    [$.form_declaration, $.inline_clause],
    [$.task_declaration, $.inline_clause],
    [$.view_declaration, $.inline_clause],
    [$.look_declaration, $.inline_clause],
    [$.face_declaration, $.inline_clause],
    [$.rule_declaration, $.inline_clause],
    [$.fact_declaration, $.inline_clause],
    [$.test_declaration, $.inline_clause],
    [$.hook_declaration, $.inline_clause],
    [$.deck_declaration, $.inline_clause],
    [$.dock_declaration, $.inline_clause],
    [$.mask_declaration, $.inline_clause],
    [$.suit_declaration, $.inline_clause],
    [$.band_declaration, $.inline_clause],
    [$.wear_declaration, $.inline_clause],
    [$.tree_declaration, $.inline_clause],
    [$.mine_declaration, $.inline_clause],
    [$.mint_declaration, $.inline_clause],
    [$.sandbox_declaration, $.inline_clause],
    [$._soft_keyword, $.grammar_literal],
    [$._soft_keyword, $._grammar_block_statement],
    [$._soft_keyword, $._inline_text_literal],
    [$._soft_keyword, $._role_inline_text_statement],
    [$._soft_keyword, $.grammar_literal, $._grammar_block_statement],
    [$._soft_keyword, $.grammar_literal, $._inline_text_literal],
    [$._soft_keyword, $.grammar_literal, $._grammar_block_statement, $._inline_text_literal],
    [$._soft_keyword, $.grammar_literal, $._grammar_block_statement, $._role_inline_text_statement],
    [$._soft_keyword, $._role_code_paren_literal],
    [$._soft_keyword, $._role_code_paren_literal, $._grammar_block_statement],
    [$._grammar_block_statement, $.statement],
    [$._role_inline_text_statement, $.statement],
    [$._inline_text_statement, $.statement],
  ],

  rules: {
    source_file: $ => repeat($._statement),

    comment: $ => token(seq('#', /[^\r\n]*/)),

    block: $ => seq(
      $._indent,
      repeat1($._statement),
      $._dedent,
    ),

    _statement: $ => choice(
      $.deck_declaration,
      $.form_declaration,
      $.task_declaration,
      $.view_declaration,
      $.look_declaration,
      $.face_declaration,
      $.rule_declaration,
      $.fact_declaration,
      $.test_declaration,
      $.hook_declaration,
      $.dock_declaration,
      $.mask_declaration,
      $.suit_declaration,
      $.band_declaration,
      $.wear_declaration,
      $.tree_declaration,
      $.fuse_statement,
      $.mine_declaration,
      $.mint_declaration,
      $.sandbox_declaration,
      $.load_statement,
      $.bear_statement,
      $.find_statement,
      $.take_clause,
      $.like_clause,
      $.link_clause,
      $.save_statement,
      $.firm_statement,
      $.flex_statement,
      $.host_statement,
      $.bind_clause,
      $.case_clause,
      $.head_clause,
      $.have_clause,
      $.must_clause,
      $.want_statement,
      $.mark_clause,
      $.rest_clause,
      $.allow_clause,
      $.fork_statement,
      $.hold_statement,
      $.miss_statement,
      $.walk_statement,
      $.sift_statement,
      $.back_statement,
      $.halt_statement,
      $.wait_statement,
      alias($._grammar_block_statement, $.grammar_literal),
      alias($._role_inline_text_statement, $.grammar_literal),
      alias($._inline_text_statement, $.grammar_literal),
      $.statement,
    ),

    // ---- Structural declarations ----

    deck_declaration: $ => prec(1, seq(
      'deck',
      field('name', $._decl_name),
      optional($._comma_tail),
      $._newline,
      optional(field('body', $.block)),
    )),

    form_declaration: $ => prec(1, seq(
      'form',
      field('name', $._decl_name),
      optional($._comma_tail),
      $._newline,
      optional(field('body', $.block)),
    )),

    task_declaration: $ => prec(1, seq(
      'task',
      field('name', $._decl_name),
      optional($._comma_tail),
      $._newline,
      optional(field('body', $.block)),
    )),

    view_declaration: $ => prec(1, seq(
      'view',
      field('name', $._decl_name),
      optional($._comma_tail),
      $._newline,
      optional(field('body', $.block)),
    )),

    look_declaration: $ => prec(1, seq(
      'look',
      optional(field('name', $._decl_name)),
      optional($._comma_tail),
      $._newline,
      optional(field('body', $.block)),
    )),

    face_declaration: $ => prec(1, seq(
      'face',
      field('name', $._decl_name),
      optional($._comma_tail),
      $._newline,
      optional(field('body', $.block)),
    )),

    rule_declaration: $ => prec(1, seq(
      'rule',
      field('name', choice($.text_literal, $.grammar_literal, $._decl_name)),
      optional($._comma_tail),
      $._newline,
      optional(field('body', $.block)),
    )),

    fact_declaration: $ => prec(1, seq(
      'fact',
      field('name', choice($.text_literal, $.grammar_literal, $._decl_name)),
      optional($._comma_tail),
      $._newline,
      optional(field('body', $.block)),
    )),

    test_declaration: $ => prec(1, seq(
      'test',
      field('name', choice($.text_literal, $.grammar_literal, $.path_expression, $._decl_name)),
      optional($._comma_tail),
      $._newline,
      optional(field('body', $.block)),
    )),

    hook_declaration: $ => prec(1, seq(
      'hook',
      field('name', choice($.path_expression, $._decl_name)),
      optional($._comma_tail),
      $._newline,
      optional(field('body', $.block)),
    )),

    dock_declaration: $ => prec(1, seq(
      'dock',
      field('path', choice($.path_expression, $._decl_name)),
      optional($._comma_tail),
      $._newline,
      optional(field('body', $.block)),
    )),

    mask_declaration: $ => prec(1, seq(
      'mask',
      field('name', $._decl_name),
      optional($._comma_tail),
      $._newline,
      optional(field('body', $.block)),
    )),

    suit_declaration: $ => prec(1, seq(
      'suit',
      field('name', $._decl_name),
      optional($._comma_tail),
      $._newline,
      optional(field('body', $.block)),
    )),

    band_declaration: $ => prec(1, seq(
      'band',
      field('name', $._decl_name),
      optional($._comma_tail),
      $._newline,
      optional(field('body', $.block)),
    )),

    wear_declaration: $ => prec(1, seq(
      'wear',
      field('name', $._decl_name),
      optional($._comma_tail),
      $._newline,
      optional(field('body', $.block)),
    )),

    tree_declaration: $ => prec(1, seq(
      'tree',
      field('name', $._decl_name),
      optional($._comma_tail),
      $._newline,
      optional(field('body', $.block)),
    )),

    fuse_statement: $ => prec(1, seq(
      'fuse',
      field('name', $._decl_name),
      optional($._comma_tail),
      $._newline,
      optional(field('body', $.block)),
    )),

    mine_declaration: $ => prec(1, seq(
      'mine',
      field('name', $._decl_name),
      optional($._comma_tail),
      $._newline,
      optional(field('body', $.block)),
    )),

    mint_declaration: $ => prec(1, seq(
      'mint',
      field('name', $._decl_name),
      optional($._comma_tail),
      $._newline,
      optional(field('body', $.block)),
    )),

    sandbox_declaration: $ => prec(1, seq(
      'sandbox',
      optional(field('name', choice($.text_literal, $._decl_name))),
      optional($._comma_tail),
      $._newline,
      optional(field('body', $.block)),
    )),

    // ---- Imports & clauses ----

    load_statement: $ => prec(1, seq(
      'load',
      field('path', choice($.path_expression, $._decl_name, $.text_literal)),
      optional($._comma_tail),
      $._newline,
      optional(field('body', $.block)),
    )),

    bear_statement: $ => prec(1, seq(
      'bear',
      field('path', choice($.path_expression, $._decl_name, $.text_literal)),
      optional($._comma_tail),
      $._newline,
      optional(field('body', $.block)),
    )),

    find_statement: $ => prec(1, seq(
      'find',
      optional(field('kind', alias('role', $.identifier))),
      field('name', $._decl_name),
      optional($._comma_tail),
      $._newline,
      optional(field('body', $.block)),
    )),

    take_clause: $ => prec(1, seq(
      'take',
      field('name', choice($.text_literal, $.grammar_literal, $.path_expression, $._decl_name)),
      optional($._comma_tail),
      $._newline,
      optional(field('body', $.block)),
    )),

    like_clause: $ => prec(1, seq(
      'like',
      field('type', $._expression),
      repeat($._expression),
      optional($._comma_tail),
      $._newline,
      optional(field('body', $.block)),
    )),

    link_clause: $ => prec(1, seq(
      'link',
      field('name', choice($.path_expression, $._decl_name)),
      optional($._comma_tail),
      $._newline,
      optional(field('body', $.block)),
    )),

    save_statement: $ => prec(1, seq(
      'save',
      field('target', $._target),
      optional(seq(
        ',',
        field('value', $._inline_item),
        optional($._comma_tail),
      )),
      $._newline,
      optional(field('body', $.block)),
    )),

    firm_statement: $ => prec(1, seq(
      'firm',
      field('name', $._decl_name),
      optional(seq(
        ',',
        field('value', $._inline_item),
        optional($._comma_tail),
      )),
      $._newline,
      optional(field('body', $.block)),
    )),

    flex_statement: $ => prec(1, seq(
      'flex',
      field('name', $._decl_name),
      optional(seq(
        ',',
        field('value', $._inline_item),
        optional($._comma_tail),
      )),
      $._newline,
      optional(field('body', $.block)),
    )),

    host_statement: $ => prec(1, seq(
      'host',
      field('name', $._decl_name),
      optional(seq(
        ',',
        field('value', $._inline_item),
        optional($._comma_tail),
      )),
      $._newline,
      optional(field('body', $.block)),
    )),

    bind_clause: $ => prec(1, seq(
      'bind',
      field('name', $._expression),
      repeat($._expression),
      optional(seq(
        ',',
        field('value', $._inline_item),
        optional($._comma_tail),
      )),
      $._newline,
      optional(field('body', $.block)),
    )),

    case_clause: $ => prec(1, seq(
      'case',
      field('name', choice($.text_literal, $.number_literal, $.rune_literal, $._decl_name)),
      optional($._comma_tail),
      $._newline,
      optional(field('body', $.block)),
    )),

    head_clause: $ => prec(1, seq(
      'head',
      optional(choice(
        alias($._inline_text_literal, $.grammar_literal),
        seq(
          repeat1($._expression),
          optional($._comma_tail),
        ),
      )),
      $._newline,
      optional(field('body', $.block)),
    )),

    have_clause: $ => prec(1, seq(
      'have',
      repeat1($._expression),
      optional($._comma_tail),
      $._newline,
      optional(field('body', $.block)),
    )),

    must_clause: $ => prec(1, seq(
      'must',
      repeat1($._expression),
      optional($._comma_tail),
      $._newline,
      optional(field('body', $.block)),
    )),

    want_statement: $ => prec(1, seq(
      'want',
      repeat1($._expression),
      optional($._comma_tail),
      $._newline,
      optional(field('body', $.block)),
    )),

    mark_clause: $ => prec(1, seq(
      'mark',
      repeat1($._expression),
      optional($._comma_tail),
      $._newline,
      optional(field('body', $.block)),
    )),

    rest_clause: $ => prec(1, seq(
      'rest',
      field('value', $._expression),
      repeat($._expression),
      optional($._comma_tail),
      $._newline,
      optional(field('body', $.block)),
    )),

    allow_clause: $ => prec(1, seq(
      'allow',
      repeat1($._expression),
      optional($._comma_tail),
      $._newline,
      optional(field('body', $.block)),
    )),

    fork_statement: $ => prec(1, seq(
      'fork',
      optional(seq(
        repeat1($._expression),
        optional($._comma_tail),
      )),
      $._newline,
      optional(field('body', $.block)),
    )),

    hold_statement: $ => prec(1, seq(
      'hold',
      optional(seq(
        repeat1($._expression),
        optional($._comma_tail),
      )),
      $._newline,
      optional(field('body', $.block)),
    )),

    miss_statement: $ => prec(1, seq(
      'miss',
      optional(seq(
        repeat1($._expression),
        optional($._comma_tail),
      )),
      $._newline,
      optional(field('body', $.block)),
    )),

    walk_statement: $ => prec(1, seq(
      'walk',
      repeat1($._expression),
      optional($._comma_tail),
      $._newline,
      optional(field('body', $.block)),
    )),

    sift_statement: $ => prec(1, seq(
      'sift',
      repeat1($._expression),
      optional($._comma_tail),
      $._newline,
      optional(field('body', $.block)),
    )),

    back_statement: $ => prec(1, seq(
      'back',
      optional(choice(
        alias($._inline_text_literal, $.grammar_literal),
        seq(
          repeat1($._expression),
          optional($._comma_tail),
        ),
      )),
      $._newline,
      optional(field('body', $.block)),
    )),

    halt_statement: $ => prec(1, seq(
      'halt',
      optional(choice(
        seq(
          repeat1($._expression),
          optional($._comma_tail),
        ),
        $._comma_tail,
      )),
      $._newline,
      optional(field('body', $.block)),
    )),

    wait_statement: $ => prec(1, seq(
      'wait',
      repeat1($._expression),
      optional($._comma_tail),
      $._newline,
      optional(field('body', $.block)),
    )),

    // ---- Generic fallback statement ----

    statement: $ => seq(
      field('head', $._expression),
      repeat($._expression),
      optional($._comma_tail),
      $._newline,
      optional(field('body', $.block)),
    ),

    // ---- Inline comma-separated clauses & expressions ----

    _comma_tail: $ => repeat1(seq(',', $._inline_item)),

    _inline_item: $ => choice(
      alias($.inline_like_clause, $.like_clause),
      alias($.inline_bind_clause, $.bind_clause),
      alias($.inline_mark_clause, $.mark_clause),
      alias($.inline_rest_clause, $.rest_clause),
      alias($._inline_text_value, $.inline_expression),
      $.inline_clause,
      $.inline_expression,
    ),

    _interp_item: $ => choice(
      alias($.inline_like_clause, $.like_clause),
      alias($.inline_bind_clause, $.bind_clause),
      alias($.inline_mark_clause, $.mark_clause),
      alias($.inline_rest_clause, $.rest_clause),
      $.inline_clause,
      $.inline_expression,
    ),

    _inline_text_value: $ => prec(5, alias($._inline_text_literal, $.grammar_literal)),

    inline_like_clause: $ => prec(2, seq(
      'like',
      field('type', $._expression),
      repeat($._expression),
    )),

    inline_bind_clause: $ => prec(2, seq(
      'bind',
      field('name', $._expression),
      repeat($._expression),
    )),

    inline_mark_clause: $ => prec(2, seq(
      'mark',
      repeat1($._expression),
    )),

    inline_rest_clause: $ => prec(2, seq(
      'rest',
      field('value', $._expression),
      repeat($._expression),
    )),

    inline_clause: $ => prec.left(seq(
      field('head', $._expression),
      repeat1($._expression),
    )),

    inline_expression: $ => $._expression,

    // ---- Targets & declaration names ----

    _decl_name: $ => choice(
      $._ident,
      $.interpolated_identifier,
      $.interpolation,
    ),

    _target: $ => choice(
      $.member_expression,
      $.path_expression,
      $._ident,
      $.interpolated_identifier,
      $.interpolation,
    ),

    // ---- Expressions ----

    _expression: $ => choice(
      $.call_expression,
      $.member_expression,
      $.path_expression,
      $.parenthesized_expression,
      $._expr_atom,
    ),

    _expr_atom: $ => choice(
      $.grammar_literal,
      alias($._role_code_paren_literal, $.grammar_literal),
      $.math_literal,
      $.text_literal,
      $.rune_literal,
      $.number_literal,
      $.boolean_literal,
      $.interpolated_identifier,
      $.interpolation,
      $._ident,
    ),

    call_expression: $ => prec.left(3, seq(
      field('function', choice(
        $._ident,
        $.interpolated_identifier,
        $.member_expression,
        $.call_expression,
      )),
      field('arguments', $.argument_list),
    )),

    argument_list: $ => seq(
      token.immediate('('),
      optional(seq(
        $._call_arg,
        repeat(seq(',', $._call_arg)),
        optional(','),
      )),
      ')',
    ),

    _call_arg: $ => choice(
      $.inline_clause,
      $._expression,
    ),

    parenthesized_expression: $ => seq(
      '(',
      optional(seq(
        $._call_arg,
        repeat(seq(',', $._call_arg)),
        optional(','),
      )),
      ')',
    ),

    path_expression: $ => choice(
      // Bare root route: `/`
      '/',
      // Absolute route path: `/users`, `/api/todos/:id`
      prec.right(4, seq(
        '/',
        $._path_segment,
        repeat(prec.right(4, seq(token.immediate('/'), $._path_segment))),
      )),
      // Relative path: `./grid`, `./code/boot`, `../code/grid`
      prec.right(4, seq(
        choice('./', '../'),
        $._path_segment,
        repeat(prec.right(4, seq(token.immediate('/'), $._path_segment))),
      )),
      // Root-anchored workspace path or glob: `@/code/**/*.term`, `@/book/**/(code|view)/**/*.term`
      prec.right(4, seq(
        '@',
        token.immediate('/'),
        $._path_segment,
        repeat(prec.right(4, seq(token.immediate('/'), $._path_segment))),
      )),
      // Scoped package path: `@term/base/list`, `@scope/pkg`
      prec.right(4, seq(
        '@',
        $._path_segment,
        repeat(prec.right(4, seq(token.immediate('/'), $._path_segment))),
      )),
      // Bare wildcard glob path: `**/*.term`, `*/index.term`
      prec.right(4, seq(
        choice('**/', '*/'),
        $._path_segment,
        repeat(prec.right(4, seq(token.immediate('/'), $._path_segment))),
      )),
    ),

    member_expression: $ => prec.left(2, seq(
      field('object', choice(
        $._ident,
        $.interpolated_identifier,
        $.interpolation,
        $.call_expression,
        $.member_expression,
        $.parenthesized_expression,
      )),
      choice(token.immediate('?.'), token.immediate('.')),
      field('property', $._member_property),
      optional(field('optional', token.immediate('?'))),
    )),

    _member_property: $ => choice(
      $._ident,
      $.interpolated_identifier,
      alias($.immediate_interpolation, $.interpolation),
      alias(token.immediate(/[0-9]+/), $.number_literal),
    ),

    _path_segment: $ => choice(
      $.glob_segment,
      $._ident,
      $.interpolated_identifier,
      $.interpolation,
      $.number_literal,
      $.route_parameter,
      token.immediate('..'),
      token.immediate('.'),
    ),

    glob_segment: $ => token.immediate(choice(
      /\*\*/,
      /\*[a-zA-Z0-9_.*?-]*/,
      /[a-zA-Z0-9_*?.-]*\([^()\s/,]+\)[a-zA-Z0-9_*?.-]*/,
      /[a-zA-Z_][a-zA-Z0-9_-]*\.[a-zA-Z0-9_.*-]+/,
    )),

    route_parameter: $ => token.immediate(seq(':', /[a-zA-Z_][a-zA-Z0-9_-]*/)),

    // ---- Identifiers & soft keywords ----

    _ident: $ => choice(
      $.identifier,
      alias($._soft_keyword, $.identifier),
    ),

    _soft_keyword: $ => choice(...SOFT_KEYWORDS),

    identifier: $ => /[a-zA-Z_][a-zA-Z0-9_-]*/,

    interpolated_identifier: $ => prec.left(seq(
      choice(
        $._ident,
        $.interpolation,
      ),
      repeat1(choice(
        alias($.immediate_interpolation, $.interpolation),
        token.immediate(/[a-zA-Z0-9_-]+/),
      )),
    )),

    // ---- Literals, grammar literals & interpolation ----

    boolean_literal: $ => choice('true', 'false'),

    rune_literal: $ => token(/0[uU][0-9a-fA-F][0-9a-fA-F_]*/),

    number_literal: $ => token(choice(
      /-?0[xX][0-9a-fA-F][0-9a-fA-F_]*/,
      /-?0[bB][01][01_]*/,
      /-?0[oO][0-7][0-7_]*/,
      /-?[0-9][0-9_]*\.[0-9][0-9_]*(?:px|rem|em|vh|vw|vmin|vmax|ch|ex|pt|pc|in|cm|mm|ms|s|deg|rad|turn|fr|%)?/,
      /-?[0-9]{1,3}(?:,[0-9]{3})+/,
      /-?[0-9][0-9_]*(?:px|rem|em|vh|vw|vmin|vmax|ch|ex|pt|pc|in|cm|mm|ms|s|deg|rad|turn|fr|%)?/,
    )),

    // Single-quoted single-line string literal: `'hello {name}'`
    text_literal: $ => seq(
      "'",
      repeat(choice(
        $.escape_sequence,
        alias($.immediate_interpolation, $.interpolation),
        $.text_content,
        alias($.literal_backslash, $.text_content),
      )),
      token.immediate("'"),
    ),

    // Single-line math shorthand literal: `$x^2 + 1$`
    math_literal: $ => seq(
      '$',
      optional(field('body', alias($._math_inline_body, $.grammar_body))),
      token.immediate('$'),
    ),

    _math_inline_body: $ => repeat1(choice(
      $.escape_sequence,
      alias($.immediate_interpolation, $.interpolation),
      $._math_content,
      alias($.literal_backslash, $._math_content),
    )),

    // Balanced-paren grammar literals: `text(...)`, `math(...)`, `pattern(...)`, `query(...)`, `sql(...)`, `glob(...)`, `schedule(...)`, `xml(...)`, `html(...)`, `latex(...)`
    grammar_literal: $ => prec(5, choice(
      seq(
        optional('role'),
        field('name', alias('text', $.identifier)),
        token.immediate('('),
        $._paren_enter,
        optional(field('body', alias($._paren_text_body, $.grammar_body))),
        alias($._paren_close, ')'),
      ),
      seq(
        optional('role'),
        field('name', alias('math', $.identifier)),
        token.immediate('('),
        $._paren_enter,
        optional(field('body', alias($._paren_math_body, $.grammar_body))),
        alias($._paren_close, ')'),
      ),
      seq(
        optional('role'),
        field('name', alias(choice('pattern', 'query', 'sql', 'schedule'), $.identifier)),
        token.immediate('('),
        $._paren_enter,
        optional(field('body', alias($._paren_pattern_body, $.grammar_body))),
        alias($._paren_close, ')'),
      ),
      seq(
        optional('role'),
        field('name', alias(choice('glob', 'xml', 'html', 'latex'), $.identifier)),
        token.immediate('('),
        $._paren_enter,
        optional(field('body', alias($._paren_double_body, $.grammar_body))),
        alias($._paren_close, ')'),
      ),
    )),

    _role_code_paren_literal: $ => seq(
      'role',
      field('name', alias('code', $.identifier)),
      token.immediate('('),
      $._paren_enter,
      optional(field('body', alias($._paren_verbatim_body, $.grammar_body))),
      alias($._paren_close, ')'),
    ),

    _paren_verbatim_body: $ => repeat1($._paren_verbatim_content),

    _paren_text_body: $ => repeat1(choice(
      $.escape_sequence,
      alias($.immediate_interpolation, $.interpolation),
      $._paren_text_content,
      alias($.literal_backslash, $._paren_text_content),
    )),

    _paren_math_body: $ => repeat1(choice(
      $.escape_sequence,
      alias($.immediate_interpolation, $.interpolation),
      $._paren_math_content,
      alias($.literal_backslash, $._paren_math_content),
    )),

    _paren_pattern_body: $ => repeat1(choice(
      alias($.immediate_interpolation, $.interpolation),
      $._paren_pattern_content,
    )),

    _paren_double_body: $ => repeat1(choice(
      alias($.immediate_double_interpolation, $.interpolation),
      $._paren_double_content,
    )),

    // Inline `text ...` line scope: `save x, text Hello {name}`
    _inline_text_literal: $ => prec(5, seq(
      field('name', alias('text', $.identifier)),
      $._inline_text_start,
      field('body', alias($._inline_text_body, $.grammar_body)),
    )),

    _inline_text_body: $ => repeat1(choice(
      $.escape_sequence,
      alias($.immediate_interpolation, $.interpolation),
      $._inline_text_content,
      alias($.literal_backslash, $._inline_text_content),
    )),

    _inline_text_statement: $ => prec(2, seq(
      field('name', alias('text', $.identifier)),
      $._inline_text_start,
      field('body', alias($._inline_text_body, $.grammar_body)),
      $._newline,
    )),

    _role_inline_text_statement: $ => prec(2, seq(
      'role',
      field('name', alias('text', $.identifier)),
      ',',
      $._inline_text_start,
      field('body', alias($._inline_text_body, $.grammar_body)),
      $._newline,
    )),

    // Indented block grammar literals: `text`, `role text`, `role typescript`, `role rust`, `role query`, etc.
    _grammar_block_statement: $ => prec.dynamic(2, choice(
      seq(
        optional('role'),
        field('name', alias('text', $.identifier)),
        $._newline,
        $._text_block_enter,
        field('body', alias($._text_block_body, $.grammar_body)),
      ),
      seq(
        'role',
        field('name', alias(choice(...VERBATIM_ROLE_LANGUAGES), $.identifier)),
        $._newline,
        field('body', alias($._verbatim_block_body, $.grammar_body)),
      ),
      seq(
        'role',
        field('name', alias('code', $.identifier)),
        $._newline,
        field('body', alias($._nested_verbatim_block_body, $.grammar_body)),
      ),
    )),

    _text_block_body: $ => repeat1(choice(
      $.escape_sequence,
      alias($.immediate_interpolation, $.interpolation),
      $._text_block_content,
      alias($.literal_backslash, $._text_block_content),
    )),

    escape_sequence: $ => token.immediate(choice(
      /\\[0abtnvfre\\'"\[\]\(\)\{\}]/,
      /\\u\{[0-9a-fA-F]+\}/,
      /\\u\([0-9a-fA-F]+\)/,
      /\\x\{[0-9a-fA-F]+\}/,
      /\\x\([0-9a-fA-F]+\)/,
    )),

    literal_backslash: $ => token.immediate('\\'),

    interpolation: $ => choice(
      seq('{{', $._interpolation_body, '}}'),
      seq('{', $._interpolation_body, '}'),
    ),

    immediate_interpolation: $ => choice(
      seq(token.immediate('{{'), $._interpolation_body, '}}'),
      seq(token.immediate('{'), $._interpolation_body, '}'),
    ),

    immediate_single_interpolation: $ => seq(
      token.immediate('{'),
      $._interpolation_body,
      '}',
    ),

    immediate_double_interpolation: $ => seq(
      token.immediate('{{'),
      $._interpolation_body,
      '}}',
    ),

    _interpolation_body: $ => seq(
      $._interp_item,
      repeat(seq(',', $._interp_item)),
    ),
  },
});
