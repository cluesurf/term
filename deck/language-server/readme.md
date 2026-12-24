# Fate for VS Code

The official VS Code extension for the Fate programming language. It brings `.fate` (plus `.term` and `.tree`) syntax highlighting, Markdown code block highlighting (`fate`, `term`, and `tree`), snippets, the bundled Fate language server, an interactive Proof View, generated-code previews, integrated terminal runners for `fate run` and `fate test`, a status bar health indicator, a `$fate` problem matcher, and an opt-in file icon theme.

## Install

Install from the [Visual Studio Code Marketplace](https://marketplace.visualstudio.com/items?itemName=cluesurf.fate-code) or from the command line:

```bash
code --install-extension cluesurf.fate-code
```

To run and test `.fate`, `.term`, or `.tree` files from the editor, install the Fate CLI from [fate.surf](https://fate.surf):

```bash
fate --version
```

## Features

- Syntax highlighting for `.fate`, `.term`, and `.tree` files and fenced `fate`, `term`, or `tree` code blocks inside Markdown documents
- Auto-indent, off-side folding, bracket matching, and `#` line comments
- Full language server support: live diagnostics, hover signatures, completion, go-to-definition, type definition, implementation lookup, references, rename, document symbols, folding ranges, selection ranges, semantic tokens, inlay hints, CodeLens, formatting, and quick-fix code actions
- Interactive Proof View displaying proved, refuted, and open verification `rule` blocks beside the editor with pin, pause, refresh, jump-to-line, copy, and audit actions
- Clickable CodeLens actions on `task boot` (`Run`) and `rule` blocks (`Show Proof`), plus Test Explorer integration for `test` blocks via `fate test <file> --case <name>`
- Built-in snippets: `task`, `atask`, `taskc`, `form`, `formc`, `mold`, `sift`, `case`, `fork`, `risk`, `walk`, `walkc`, `test`, `rule`, `ruleb`, `lace`, `lace-block`, `book`, `plot`, `algebra`, `view`, `look`, `firm`, `flex`, `hook`, `hookc`, `mine`, `mint`, `mask`, `wear`, `load`, `dock`, and `deck`
- Opt-in `Fate` file icon theme and `$fate` problem matcher for build and test tasks

## Commands and shortcuts

- `Cmd+Shift+Enter` (`Ctrl+Shift+Enter` on Linux and Windows): `Fate: Toggle Proof View` (`fate.toggleProof`), also available from the editor title bar and status bar indicator
- `Fate: Show Proof` (`fate.showProof`): open or reveal the Proof View beside the editor without stealing focus
- `Fate: Run Proof Audit & Oracle` (`fate.proveAuditOracle`): run proof audit checks for the active Fate file inside Proof View
- `Fate: Show Generated Code` (`fate.showGeneratedCode`): preview emitted TypeScript, Rust, Swift, or Kotlin beside the active editor
- `Fate: Fix File` (`fate.fixFile`) and `Fate: Fix Workspace` (`fate.fixWorkspace`): apply guided syntax fixes
- `Fate: Show Workspace Status` (`fate.showStatus`): display workspace health metrics in the `Fate Status` output channel
- `Fate: Restart Language Server` (`fate.restartServer`): restart the Fate language server cleanly
- `Fate: Show Language Server Output` (`fate.showOutput`): open the `Fate Language Server` output channel
- `Fate: Run File` (`fate.runBoot`): run `fate run <file>` in the integrated `Fate` terminal
- `Fate: Run Test` (`fate.runTest`): run `fate test <file>` (or `fate test <file> --case <name>`) in the integrated `Fate` terminal

## CLI integration

Terminal actions run from the nearest `deck.fate`, `deck.term`, or `deck.tree` package root using the unified Fate CLI:

```bash
fate create
fate run code/main.fate
fate test test/main.fate
fate test test/main.fate --case "parses input"
fate check
fate format
fate build
fate install
fate use 0.4.0
fate upgrade
```

## Settings

All extension settings live under `fate.*`:

- `fate.inlayHints.types` and `fate.inlayHints.parameters`: toggle inferred type and parameter name inlay hints
- `fate.lint.enable`, `fate.lint.lineLength`, and `fate.lint.layout`: control lint diagnostics (`L019` line length and `L044` layout are off by default)
- `fate.codeLens.enable`, `fate.format.enable`, `fate.draftDecorations.enable`, and `fate.statusBar.health`: toggle CodeLens annotations, document formatting, inline draft-hole hints, and workspace health status
- `fate.proofView.autoOpen`, `fate.proofView.debounceMs`, and `fate.proofView.style`: control Proof View auto-open, cursor refresh debounce, and custom CSS
- `fate.server.mode`, `fate.server.path`, and `fate.trace.server`: configure native vs bundled server launch mode, custom server path, and LSP message tracing

## Links

- Documentation and guides: [fate.surf](https://fate.surf)
- Source code and issue tracker: [github.com/cluesurf/fate](https://github.com/cluesurf/fate)
