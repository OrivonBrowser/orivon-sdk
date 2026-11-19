import { defineConfig } from 'vitest/config'

// A file named on the command line is filtered inside this include list, never
// added to it: a spec outside these globs matches nothing and exits 0. A template's own `test/` holds
// placeholders until `init` fills them, so only its `smoke.test.ts` runs here.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['packages/**/*.test.ts', 'scripts/**/*.test.ts', 'templates/*/smoke.test.ts'],
    exclude: ['**/node_modules/**', 'out', 'dist']
  }
})
