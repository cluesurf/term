# note

A full-stack typed todo app written in Term across web REST JSON + SSR HTML, native Rust HTTP server, iOS UIKit, and Android Jetpack Compose.

## Features

- Persistent JSON file store (`NOTE_DATA`, defaults to `./data.json`) with pretty formatting and safe directory creation.
- Full REST JSON API (`/health`, `/api/todos`, `/api/todos/:id`, `/api/todos/:id/toggle`, `/api/todos/:id/archive`, `/api/todos/completed`, `/api/stats`) with strict input validation, CORS headers, and `400`/`404`/`405` error payloads.
- Server-rendered responsive HTML interface at `/` with inline quick-add, status tabs, search bar, project/priority/tag/sort filters, XSS HTML escaping, and progressive form fallback.
- Build-time checked bounds and domain laws verified by `term hold`.
- Shared reactive domain model and native UI (`code/screen.tree` + `app.tree`) compiling to iOS UIKit, Android Compose, and Compose Desktop without a WebView.

## Compared with TodoMVC and standard todo apps

Standard todo apps like TodoMVC or Todoist split the domain types, serialization, server validation, and mobile clients across separate languages and runtimes. `note` defines the `todo`, `priority`, `status`, `todo-filter`, and `todo-stats` forms once in `code/model.tree` along with build-time checked bounds (`next-up-title`) and algebraic `rule` invariants, then compiles the same source across Node SSR/API, native Rust HTTP server, iOS UIKit, and Android Compose.

## What to read in the code

- `code/model.tree`: Domain forms, sorting/filtering, bounds checks, and `rule` laws proven at build time.
- `code/store.tree`: Persistent JSON storage, UTC timestamps, and CRUD tasks.
- `code/view.tree`: XSS-safe HTML escaping and SSR UI template with progressive enhancement.
- `code/api.tree`: HTTP router, URL/query decoder, JSON request validation, and REST responses.
- `code/boot.tree`: Environment config (`PORT`, `NOTE_HOST`, `NOTE_DATA`) and HTTP server entrypoint.
- `code/screen.tree` and `app.tree`: Shared reactive native screen for UIKit and Compose.
- `test/todo.tree`: Unit tests, SSR XSS checks, disk persistence tests, and live HTTP REST integration suite.

## Develop

Run the web server on Node (defaults to `127.0.0.1:3456`):

```
term make --emit node --run code/boot.tree
```

Run checks, proofs, tests, and multi-target builds:

```
term scan code/model.tree
term form --check
term lint
term hold
term test
term make --emit rust --build code/boot.tree
term make --target uikit --entry app.tree
term make --target compose --entry app.tree
term make --target compose-android --entry app.tree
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
