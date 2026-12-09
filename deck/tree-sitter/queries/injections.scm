; Term (.tree) language injections
;
; 1. Embedded host snippets written in raw text literals inside `dock` / `case` blocks
;    (e.g. `case rust, <<...>>`, `case typescript, <<...>>`, `case sql, <<...>>`).

(case_clause
  name: (identifier) @injection.language
  (inline_expression
    (raw_text_literal) @injection.content)
  (#match? @injection.language "^(rust|typescript|javascript|swift|kotlin|c|cpp|sql|css|html|json|bash|sh|wgsl|glsl|regex)$")
  (#offset! @injection.content 0 2 0 -2))

(case_clause
  name: (identifier) @injection.language
  body: (block
    (statement
      head: (raw_text_literal) @injection.content))
  (#match? @injection.language "^(rust|typescript|javascript|swift|kotlin|c|cpp|sql|css|html|json|bash|sh|wgsl|glsl|regex)$")
  (#offset! @injection.content 0 2 0 -2))

; 2. Embedded markdown inside `markdown <<...>>` or `note <<...>>` raw blocks.
((statement
  head: (identifier) @_head
  (raw_text_literal) @injection.content)
  (#match? @_head "^(markdown|note)$")
  (#set! injection.language "markdown")
  (#offset! @injection.content 0 2 0 -2))
