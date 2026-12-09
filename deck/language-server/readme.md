# Term for VS Code

The official VS Code extension for the Term programming language. It brings `.term` and `.tree` syntax highlighting, markdown code block highlighting (`term` and `tree`), lean-syntax snippets, the bundled Term language server, an interactive Proof View, integrated terminal runners for `term run` and `term test`, a status bar indicator, a `$term` problem matcher, and an opt-in `.term`/`.tree` file icon theme.

## Install

Install from the [Visual Studio Code Marketplace](https://marketplace.visualstudio.com/items?itemName=cluesurf.term-code) or from the command line:

```bash
code --install-extension cluesurf.term-code
```

To run and test `.term` or `.tree` files from the editor, install the Term CLI from [term.surf](https://term.surf):

```bash
term --version
```

## Features

- Syntax highlighting for `.term` and `.tree` files and fenced `term` or `tree` code blocks inside Markdown documents
- Auto-indent, off-side folding, bracket matching, and `#` line comments
- Full language server support: live diagnostics, hover signatures, completion, go-to-definition, type definition, implementation lookup, references, rename, document symbols, folding ranges, selection ranges, semantic tokens, inlay hints, CodeLens, formatting, and quick-fix code actions
- Interactive Proof View displaying proved, refuted, and open verification `rule` blocks beside the editor with pin, pause, refresh, jump-to-line, and copy actions
- Clickable CodeLens actions on `task boot` (`Run`), `test` blocks (`Run test` via `term test <file> --case <name>`), and `rule` blocks (`Show Proof`)
- Built-in lean-syntax snippets: `task`, `atask`, `form`, `formc`, `sift`, `fork`, `walk`, `test`, `rule`, `view`, `look`, `hook`, `hookc`, `mine`, `mint`, `mask`, `wear`, `load`, `dock`, and `deck`
- Opt-in `Tree` file icon theme and `$term` problem matcher for build and test tasks

## Commands and shortcuts

- `Cmd+Shift+Enter` (`Ctrl+Shift+Enter` on Linux and Windows): `Term: Toggle Proof View` (`term.toggleProof`), also available from the editor title bar and status bar indicator
- `Term: Show Proof` (`term.showProof`): open or reveal the Proof View beside the editor without stealing focus
- `Term: Restart Language Server` (`term.restartServer`): restart the bundled language server cleanly
- `Term: Show Language Server Output` (`term.showOutput`): open the `Term Language Server` output channel
- `Term: Run File` (`term.runBoot`): run `term run <file>` in the integrated `Term` terminal
- `Term: Run Test` (`term.runTest`): run `term test <file>` (or `term test <file> --case <name>` from a test CodeLens) in the integrated `Term` terminal

## CLI integration

Terminal actions run from the nearest `deck.term` or `deck.tree` package root using the unified Term CLI:

```bash
term run code/main.term
term test test/main.term
term test test/main.term --case "parses input"
term check
term format
term build
term install
term use 3.0.0
term upgrade
```

## Settings

All extension settings live under `term.*`:

- `term.inlayHints.types` and `term.inlayHints.parameters`: toggle inferred type and parameter name inlay hints
- `term.lint.enable`, `term.lint.lineLength`, and `term.lint.layout`: control lint diagnostics (`L019` line length and `L044` layout are off by default)
- `term.codeLens.enable` and `term.format.enable`: toggle CodeLens annotations and document formatting
- `term.proofView.autoOpen`, `term.proofView.debounceMs`, and `term.proofView.style`: control Proof View auto-open, cursor refresh debounce, and custom CSS
- `term.server.path` and `term.trace.server`: configure a custom language server executable or script and LSP message tracing

## Links

- Documentation and guides: [term.surf](https://term.surf)
- Source code and issue tracker: [github.com/cluesurf/term](https://github.com/cluesurf/term)
