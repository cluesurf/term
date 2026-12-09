; Term (.tree and .term) language injections

; 1. SQL in `query(...)` and `role query` grammar literals
((grammar_literal
  name: (identifier) @_lang
  body: (grammar_body) @injection.content)
  (#eq? @_lang "query")
  (#set! injection.language "sql"))

; 2. Typst math in `math(...)`, `role math`, and `$...$` shorthand
((grammar_literal
  name: (identifier) @_lang
  body: (grammar_body) @injection.content)
  (#eq? @_lang "math")
  (#set! injection.language "typst"))

((math_literal
  body: (grammar_body) @injection.content)
  (#set! injection.language "typst"))

; 3. Regular expressions in `pattern(...)` and `role pattern` grammar literals
((grammar_literal
  name: (identifier) @_lang
  body: (grammar_body) @injection.content)
  (#eq? @_lang "pattern")
  (#set! injection.language "regex"))

; 4. Verbatim embedded host language blocks (`role <lang>`)
((grammar_literal
  name: (identifier) @_lang
  body: (grammar_body) @injection.content)
  (#eq? @_lang "typescript")
  (#set! injection.language "typescript"))

((grammar_literal
  name: (identifier) @_lang
  body: (grammar_body) @injection.content)
  (#eq? @_lang "javascript")
  (#set! injection.language "javascript"))

((grammar_literal
  name: (identifier) @_lang
  body: (grammar_body) @injection.content)
  (#eq? @_lang "rust")
  (#set! injection.language "rust"))

((grammar_literal
  name: (identifier) @_lang
  body: (grammar_body) @injection.content)
  (#eq? @_lang "swift")
  (#set! injection.language "swift"))

((grammar_literal
  name: (identifier) @_lang
  body: (grammar_body) @injection.content)
  (#eq? @_lang "kotlin")
  (#set! injection.language "kotlin"))

((grammar_literal
  name: (identifier) @_lang
  body: (grammar_body) @injection.content)
  (#eq? @_lang "json")
  (#set! injection.language "json"))

((grammar_literal
  name: (identifier) @_lang
  body: (grammar_body) @injection.content)
  (#eq? @_lang "html")
  (#set! injection.language "html"))

((grammar_literal
  name: (identifier) @_lang
  body: (grammar_body) @injection.content)
  (#eq? @_lang "css")
  (#set! injection.language "css"))

((grammar_literal
  name: (identifier) @_lang
  body: (grammar_body) @injection.content)
  (#eq? @_lang "shell")
  (#set! injection.language "bash"))
