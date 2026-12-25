import { defineConfig } from 'vitest/config'

// A file named on the command line is filtered inside this include list, never
// added to it: a spec outside these globs matches nothing and exits 0. A template's own `test/` holds
// placeholders until `init` fills them, so only its `smoke.test.ts` runs here (`.mts` where the
// template's package.json makes a `.ts` file CommonJS).
export default defineConfig({
  test: {
    environment: 'node',
    globalSetup: ['scripts/shim-built-setup.ts'],
    // A spec that starts programs (git, npm, node) takes seconds on Windows, which starts a program many times more slowly than Linux,
    // and slower still under a full run: the default of 5 s is too little there. A hook that removes the projects a file built
    // also takes longer than its default of 10 s there.
    testTimeout: 60_000,
    hookTimeout: 60_000,
    include: ['packages/**/*.test.ts', 'scripts/**/*.test.ts', 'templates/*/smoke.test.ts', 'templates/*/smoke.test.mts'],
    exclude: ['**/node_modules/**', 'out', 'dist']
  }
})
