// Root vitest config: each deck that carries vitest tests runs as its own project, under its OWN config, so
// per-package aliases (deck/package's `@` -> code/) resolve and compiled artifacts under host/ are never collected.
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    projects: [
      'deck/package/vitest.config.ts',
      'deck/test/vitest.config.ts',
      'deck/save/vitest.config.ts',
    ],
  },
})
