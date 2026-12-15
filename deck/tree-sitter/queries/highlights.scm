; Term (.term and .tree) syntax highlighting queries
; Matches Term's clean non-italic semantic palette across GitHub Linguist, Zed, Neovim, and Helix.

; ---- Comments ----

(comment) @comment

; ---- Literals ----

(text_literal) @string
(escape_sequence) @string.escape
(rune_literal) @character
(number_literal) @number
(boolean_literal) @boolean

(math_literal "$" @punctuation.special)
(math_literal body: (grammar_body) @string.special)

(grammar_literal "role" @keyword)
(grammar_literal name: (identifier) @function.builtin)
(grammar_literal body: (grammar_body) @string)

((identifier) @constant.builtin
  (#eq? @constant.builtin "void"))

((identifier) @variable.builtin
  (#eq? @variable.builtin "self"))

; ---- Interpolation ----

(interpolation
  "{" @punctuation.special
  "}" @punctuation.special)

(interpolation
  "{{" @punctuation.special
  "}}" @punctuation.special)

; ---- Member access, paths & route parameters ----

(member_expression "." @punctuation.delimiter)
(member_expression "?." @operator)
(member_expression "?" @operator)
(member_expression property: (identifier) @property)

(path_expression "/" @operator)
(path_expression "./" @operator)
(path_expression "../" @operator)
(path_expression "**/" @operator)
(path_expression "*/" @operator)
(path_expression "@" @punctuation.special)
(glob_segment) @string.special
(route_parameter) @variable.parameter

; ---- Generic statement & call heads (placed before specific keyword overrides) ----

(statement
  head: (identifier) @function.call)

(statement
  head: (member_expression
    property: (identifier) @function.method.call))

(call_expression
  function: (identifier) @function.call)

(call_expression
  function: (member_expression
    property: (identifier) @function.method.call))

; ---- Declaration keywords & names ----

(deck_declaration "deck" @keyword.directive)
(deck_declaration name: (identifier) @module)

(form_declaration "form" @keyword.type)
(form_declaration name: (identifier) @type.definition)

(mask_declaration "mask" @keyword.type)
(mask_declaration name: (identifier) @type.definition)

(suit_declaration "suit" @keyword.type)
(suit_declaration name: (identifier) @type)

(band_declaration "band" @keyword.type)
(band_declaration name: (identifier) @type.definition)

(wear_declaration "wear" @keyword.type)
(wear_declaration name: (identifier) @type)

(task_declaration "task" @keyword.function)
(task_declaration name: (identifier) @function)

(view_declaration "view" @keyword.function)
(view_declaration name: (identifier) @tag)

(look_declaration "look" @keyword)
(look_declaration name: (identifier) @type.definition)

(face_declaration "face" @keyword.type)
(face_declaration name: (identifier) @type.definition)

(rule_declaration "rule" @keyword.conditional)
(rule_declaration name: (identifier) @function)

(fact_declaration "fact" @keyword.conditional)
(fact_declaration name: (identifier) @function)

(test_declaration "test" @keyword)
(test_declaration name: (identifier) @function)

(hook_declaration "hook" @keyword.function)
(hook_declaration name: (identifier) @function)

(dock_declaration "dock" @keyword.directive)

(tree_declaration "tree" @keyword.function)
(tree_declaration name: (identifier) @function.macro)

(fuse_statement "fuse" @keyword.function)
(fuse_statement name: (identifier) @function.macro)

(mine_declaration "mine" @keyword.function)
(mine_declaration name: (identifier) @function)

(mint_declaration "mint" @keyword.function)
(mint_declaration name: (identifier) @function)

(sandbox_declaration "sandbox" @keyword.directive)
(sandbox_declaration name: (identifier) @module)

(allow_clause "allow" @keyword.directive)

; ---- Imports & re-exports ----

(load_statement "load" @keyword.import)
(bear_statement "bear" @keyword.import)

(find_statement "find" @keyword.import)
(find_statement name: (identifier) @variable)

; ---- Proof, contract & assertion clauses ----

(have_clause "have" @keyword.conditional)
(must_clause "must" @keyword.conditional)
(want_statement "want" @keyword.conditional)

; ---- Control flow ----

(fork_statement "fork" @keyword.conditional)
(hold_statement "hold" @keyword.conditional)
(miss_statement "miss" @keyword.conditional)
(sift_statement "sift" @keyword.conditional)
(walk_statement "walk" @keyword.repeat)
(back_statement "back" @keyword.return)
(halt_statement "halt" @keyword.return)
(wait_statement "wait" @keyword)

; ---- Variables, parameters, types & fields ----

(take_clause "take" @keyword)
(take_clause name: (identifier) @variable.parameter)

(like_clause "like" @keyword.type)
(like_clause type: (identifier) @type)
(like_clause
  type: (identifier) @type.builtin
  (#match? @type.builtin "^(text|number|boolean|void|list|hash|maybe|result|float|integer|natural|natural-number|size|usize|isize|u8|u16|u32|u64|u128|i8|i16|i32|i64|i128|f32|f64|bytes|buffer|json|rune|dynamic|unknown|any|never|task|self|name|view|form|term|seed|signal|world|byte-index|rune-index|grapheme-index|utf16-index)$"))

(link_clause "link" @keyword)
(link_clause name: (identifier) @variable.member)

(save_statement "save" @keyword)
(save_statement target: (identifier) @variable)

(firm_statement "firm" @keyword)
(firm_statement name: (identifier) @constant)

(flex_statement "flex" @keyword)
(flex_statement name: (identifier) @variable)

(rest_clause "rest" @keyword)

(host_statement "host" @keyword)
(host_statement name: (identifier) @constant)

(bind_clause "bind" @keyword)
(bind_clause name: (identifier) @variable.member)

(case_clause "case" @keyword.conditional)
(case_clause name: (identifier) @constructor)

(head_clause "head" @keyword)
(mark_clause "mark" @keyword.modifier)

; ---- Secondary 4-letter Term keywords at statement & inline clause head ----

(statement
  head: (identifier) @keyword.return
  (#match? @keyword.return "^(turn|next|send|give)$"))

(statement
  head: (identifier) @keyword
  (#match? @keyword "^(make|read|call|fall|need|note|boot|lock|loan|name|code|site|beam|slot|tell|lace|zone|skip|base|show|free|rest|stem|seed|role|risk|seek|kink|roll|book|term|tone|tint|mill|twin|list|hash|line|pick|mesh|move|drop|seat|file|meet|cite|calm|melt|hint|fold|ease|bust|cast|hide|mold|tick|well|down|in)$"))

(inline_clause
  head: (identifier) @keyword
  (#match? @keyword "^(make|read|call|fall|need|note|loan|name|code|text|tint|back|role|hold|miss|wait|halt|list|hash|base)$"))

; ---- Logical operators ----

(inline_clause
  head: (identifier) @keyword.operator
  (#match? @keyword.operator "^(and|or|not)$"))

(call_expression
  function: (identifier) @keyword.operator
  (#match? @keyword.operator "^(and|or|not)$"))

; ---- Punctuation ----

[
  "("
  ")"
] @punctuation.bracket

"," @punctuation.delimiter
