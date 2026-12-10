# tree-sitter-tree

Tree-sitter grammar for the [Term](https://term.surf) (`.term` and `.tree`) programming language.

Supports indentation-scoped blocks via a zero-UB C99 external scanner (`src/scanner.c`), single-quoted text literals (`'...'`) with `{expr}` interpolation and backslash escapes, indented multiline `text` / `role text` blocks, `<...>` and raw `<<...>>` literals, embedded host language blocks (`role rust`, `role typescript`, `role sql`, `role css`, `role html`, `role markdown`, `role python`, `role shell`, `role code(...)`) with injections, built-in grammar scopes (`math`, `query`, `pattern`, `glob`, `schedule`, `$...$`), dot member access (`grid.cells.length`, `user.name`, `matrix.0.1`, `table.{key}`, `a.b(x).c(y)`, `user.name?`, `make statement.dock`), slash paths for imports, routes, and globs (`/`, `./rel`, `../parent`, `@scope/pkg/path`, `/api/todos/:id`, `@/book/**/(code|view)/**/*.term`, `**/*.term`), inline calls, proofs (`have`, `must`, `rule`, `want`), declarative views (`view`), stylesheets (`look`, `face`), package manifests (`deck`, `dock`, `hook`), and six query files (`highlights.scm`, `indents.scm`, `folds.scm`, `locals.scm`, `injections.scm`, `tags.scm`).

## Development

```sh
tree-sitter generate --no-bindings
tree-sitter test
```

## Editor Setup

### Zed

Add the grammar to your Zed extension `extension.toml`:

```toml
[grammars.tree]
repository = "https://github.com/cluesurf/term"
path = "deck/tree-sitter"
rev = "make"
```

And declare both `.term` and `.tree` in `languages/term/config.toml`:

```toml
name = "Term"
grammar = "tree"
path_suffixes = ["term", "tree"]
line_comments = ["# "]
```

### Neovim (`nvim-treesitter`)

Register the parser in your Neovim configuration:

```lua
local parser_config = require("nvim-treesitter.parsers").get_parser_configs()
parser_config.tree = {
  install_info = {
    url = "https://github.com/cluesurf/term",
    location = "deck/tree-sitter",
    files = { "src/parser.c", "src/scanner.c" },
    branch = "make",
  },
  filetype = "tree",
}
vim.filetype.add({ extension = { term = "tree", tree = "tree" } })
```

Copy or symlink `queries/*.scm` into your Neovim `queries/tree/` runtime directory.

To highlight fenced ```` ```tree ```` and ```` ```term ```` blocks in Markdown, add the following to `after/queries/markdown/injections.scm`:

```scheme
(fenced_code_block
  (info_string
    (language) @_lang)
  (code_fence_content) @injection.content
  (#match? @_lang "^(tree|term)$")
  (#set! injection.language "tree"))
```

### Helix

Add the language and grammar entries to `$XDG_CONFIG_HOME/helix/languages.toml` (your Helix config directory):

```toml
[[language]]
name = "tree"
scope = "source.tree"
injection-regex = "^(tree|term)$"
file-types = ["term", "tree"]
comment-token = "#"
indent = { tab-width = 2, unit = "  " }
roots = ["deck.term", "deck.tree"]

[[grammar]]
name = "tree"
source = { git = "https://github.com/cluesurf/term", subpath = "deck/tree-sitter", rev = "make" }
```

Then run `hx --grammar fetch && hx --grammar build`.

### GitHub Linguist

The grammar declares scope `source.tree` and file extensions `.term` and `.tree` in `tree-sitter.json` and `package.json`, with query paths for `highlights.scm`, `indents.scm`, `locals.scm`, `folds.scm`, `injections.scm`, and `tags.scm`.

## License

Apache-2.0
