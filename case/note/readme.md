# note

A full-stack typed todo app written in pure Term using declarative views, Look styles, trie routing, persistent storage, and build-time safety proofs.

## Features

- Persistent JSON file store (`NOTE_DATA`, defaults to `./data.json`) with automatic parent folder creation and formatted output.
- Declarative REST API over `@term/application/http/http` (`route-server`, `make route`, `find-node`) serving `/health`, `/api/todos`, `/api/todos/:id`, `/api/todos/:id/toggle`, `/api/todos/:id/archive`, `/api/todos/completed`, `/api/stats`, progressive `/todos` forms, CORS headers, and `400`/`404`/`405` JSON errors.
- Declarative SSR and reactive UI (`view` components + `site/style/look.tree` Look CSS) with light and dark `tone` tokens, automatic HTML escaping, inline progressive forms, status tabs, search/project/priority/tag filtering, and zero raw HTML or CSS strings.
- Compile-time `tree` and `fuse` templates eliminating repetitive status predicates and route registrations.
- Build-time checked bounds (`next-up-title`) and algebraic `rule` invariants proven by `term hold`.
- Shared domain model and reactive `view` (`code/screen.tree` and `code/app.tree`) targeting Web, Rust, iOS UIKit, Android Jetpack Compose, and Compose Desktop from one codebase.

## Compared with TodoMVC and standard todo apps

Standard todo apps like TodoMVC or Todoist split the domain types, CSS styles, server routing, and mobile UIs across separate languages and runtimes. `note` defines the `todo`, `priority`, `status`, `todo-filter`, and `todo-stats` forms once in `code/model.tree` alongside verified bounds and `rule` laws, declares styling once in `site/style/look.tree`, declares UI components once with `@term/application` views, and builds for Node SSR/REST, native Rust, iOS UIKit, and Android Compose from the same tree sources.

## What to read in the code

- `code/model.tree`: Domain forms, `tree`/`fuse` status predicates, sorting/filtering, bounds checks, and `rule` laws proven at build time.
- `code/store.tree`: Persistent JSON storage, UTC timestamps, and CRUD tasks.
- `code/view.tree`: Declarative `@term/application` `view` components, reactive signals, and automatic XSS-safe SSR rendering.
- `site/style/look.tree`: Declarative Look stylesheet with light/dark `tone` tokens, `base style`, `face` classes, `case` states, and responsive breakpoints.
- `code/api.tree`: Declarative trie router (`route-server`), query/form parsing, JSON validation, and REST handlers.
- `code/boot.tree`: `@term/application` server dispatcher (`route` + `host`) wiring the REST trie and declarative SSR views with `/base/style/look.css`.
- `code/screen.tree` and `code/app.tree`: Shared reactive native screen for iOS UIKit and Android Compose.
- `test/todo.tree`: Unit tests, declarative SSR XSS checks, Look CSS link checks, disk persistence tests, and live HTTP REST integration suite.

## Develop

Boot the declarative SSR + Look CSS + REST web server (dev mode with live rebuild):

```
term boot dev --port 3456
```

Run checks, proofs, tests, and multi-target builds:

```
term scan code/model.tree
term form --check
term lint
term hold
term test
term make --target uikit --entry code/app.tree
term make --target compose --entry code/app.tree
term make --target compose-android --entry code/app.tree
```

## REST API

```
curl http://127.0.0.1:3456/health
curl -X POST http://127.0.0.1:3456/api/todos \
  -H 'content-type: application/json' \
  -d '{"title":"Ship release","project":"Core","priority":"urgent","tags":["api","release"]}'
curl 'http://127.0.0.1:3456/api/todos?status=open&priority=urgent&sort=priority'
curl http://127.0.0.1:3456/api/todos/1
curl -X PATCH http://127.0.0.1:3456/api/todos/1 \
  -H 'content-type: application/json' \
  -d '{"notes":"Verified on all targets"}'
curl -X POST http://127.0.0.1:3456/api/todos/1/toggle
curl -X POST http://127.0.0.1:3456/api/todos/1/archive
curl http://127.0.0.1:3456/api/stats
curl -X DELETE http://127.0.0.1:3456/api/todos/completed
curl -X DELETE http://127.0.0.1:3456/api/todos/1
```
