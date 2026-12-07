# Term for VS Code

The VS Code extension for Term. It provides `.tree` syntax highlighting, lean-syntax snippets, the Term language server (diagnostics, hover, completion, go-to-definition, references, rename, document symbols, code actions, code lens, inlay hints, semantic tokens), the interactive Proof View, terminal runners for `term run` and `term test`, a status bar indicator, a `$term` problem matcher, and a `.tree` file icon.

The extension identifier is `cluesurf.term-code`, and its client id is `term`, so all settings live under `term.*`.

Install from the [Visual Studio Code Marketplace](https://marketplace.visualstudio.com/items?itemName=cluesurf.term-code):

```bash
code --install-extension cluesurf.term-code
```

## What it contributes

| piece | file |
| --- | --- |
| the `tree` language, commands, menus, keybindings, settings, colors, `$term` problem matcher | `package.json` |
| comments, brackets, auto-closing, off-side folding, word pattern, auto-indent rules | `text/bind.json` |
| the TextMate grammar, scope `source.tree` | `text/tree.json` |
| highlighting inside fenced `tree` blocks in markdown | `text/mark.json` |
| Term 3.0.0 lean-syntax snippets (`task`, `atask`, `form`, `formc`, `sift`, `fork`, `walk`, `test`, `rule`, `view`, `load`, `dock`, `deck`) | `snippets/term.json` |
| the marketplace icon | `view/term.png`, drawn from `view/term.svg` by `pnpm view` |
| the `Tree` file icon theme, opt-in | `view/view.json` |
| the client and Proof View panel | `code/extension.tree` and `code/info-view.tree`, ported to `host/port/code/` and bundled to `make/extension.js` by `build.tree` |
| the language server and proof state renderer | `code/pump.tree` and `code/proof-state.tree`, bundled to `make/server.js` |

The grammar names no keywords. Every head is colored by position, and semantic coloring comes from the server's semantic tokens.

## Shortcuts and commands

- `Cmd+Shift+Enter` (`Ctrl+Shift+Enter` on Linux and Windows): `Term: Toggle Proof View` (`term.toggleProof`), also available from the editor title bar and the status bar indicator.
- `Term: Show Proof` (`term.showProof`): open or reveal the Proof View beside the editor without stealing focus, with Pin, Pause, Refresh, line jump, and copy controls.
- `Term: Restart Language Server` (`term.restartServer`): restart the bundled server cleanly (also available from the editor title bar and crash toast).
- `Term: Show Language Server Output` (`term.showOutput`): open the `Term Language Server` output channel.
- `Term: Run File` (`term.runBoot`): run `term run <file>` in the integrated `Term` terminal.
- `Term: Run Test` (`term.runTest`): run `term test <file>` in the integrated `Term` terminal.

## Settings

- `term.inlayHints.types` / `term.inlayHints.parameters`: toggle inferred type and parameter name inlay hints.
- `term.lint.enable` / `term.lint.lineLength` / `term.lint.layout`: control lint checks (line length `L019` and layout `L044` are off by default).
- `term.codeLens.enable` / `term.format.enable`: toggle CodeLens annotations and server formatting.
- `term.proofView.autoOpen` / `term.proofView.debounceMs` / `term.proofView.style`: control automatic opening, cursor refresh debounce, and custom Proof View CSS.
- `term.server.path` / `term.trace.server`: point at a custom language server script or binary and control LSP message tracing.

## Develop

```bash
# --ignore-workspace is required: this folder sits under the term monorepo's
# pnpm-workspace.yaml, and without the flag pnpm installs that workspace instead
# of this extension's own dependencies.
pnpm install --ignore-workspace   # vscode-languageclient, esbuild, @vscode/vsce, types
pnpm build                        # build.tree: bundles minified make/extension.js + make/server.js
                                  # (node ../../host/line.js run build.tree -- build --watch to rebuild on change)
```

Open this folder in VS Code and press `F5` (Run Term Extension). An Extension Development Host window opens with the extension loaded. Open any `.tree` file to see highlighting, snippets, live diagnostics, and the Proof View.

## Package and publish

```bash
pnpm dock         # vsce login cluesurf   (one-time auth)
pnpm make         # vsce package          -> make/term-code.vsix
pnpm bind         # install make/term-code.vsix into VS Code
pnpm toss         # uninstall it
pnpm host         # vsce publish
```

## Install locally

After a change to the client, the server, snippets, or the grammar:

```bash
pnpm make
pnpm bind
```

Then run "Developer: Reload Window".

After a change to an icon or to `package.json`, uninstall first so VS Code reloads all contributions cleanly:

```bash
pnpm toss
```

Reload the window, then run:

```bash
pnpm make
pnpm bind
```

And reload again.

Anyone with `cluesurf.tree-code` or `cluesurf.seed-language` installed should uninstall those extensions to avoid duplicate grammar registration.
