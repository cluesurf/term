; Term (.term and .tree) language injections

; 1. SQL in `query(...)`, `role query`, and `role sql` blocks
((grammar_literal
  name: (identifier) @_lang
  body: (grammar_body) @injection.content)
  (#match? @_lang "^(query|sql)$")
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
  (#eq? @_lang "python")
  (#set! injection.language "python"))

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
  (#eq? @_lang "markdown")
  (#set! injection.language "markdown"))

((grammar_literal
  name: (identifier) @_lang
  body: (grammar_body) @injection.content)
  (#eq? @_lang "yaml")
  (#set! injection.language "yaml"))

((grammar_literal
  name: (identifier) @_lang
  body: (grammar_body) @injection.content)
  (#eq? @_lang "toml")
  (#set! injection.language "toml"))

((grammar_literal
  name: (identifier) @_lang
  body: (grammar_body) @injection.content)
  (#eq? @_lang "xml")
  (#set! injection.language "xml"))

((grammar_literal
  name: (identifier) @_lang
  body: (grammar_body) @injection.content)
  (#eq? @_lang "graphql")
  (#set! injection.language "graphql"))

((grammar_literal
  name: (identifier) @_lang
  body: (grammar_body) @injection.content)
  (#match? @_lang "^(shell|bash)$")
  (#set! injection.language "bash"))

((grammar_literal
  name: (identifier) @_lang
  body: (grammar_body) @injection.content)
  (#eq? @_lang "latex")
  (#set! injection.language "latex"))

((grammar_literal
  name: (identifier) @_lang
  body: (grammar_body) @injection.content)
  (#eq? @_lang "term")
  (#set! injection.language "tree"))
