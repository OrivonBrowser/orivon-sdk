import { configDefaults, defineConfig } from 'vitest/config'

// `npm run test:linux`: the specs that need a browser (Playwright) or a compiler. tests/orivon/ runs inside a built checkout
// of the browser instead (tests/orivon/run.mjs), with that checkout's helpers.
export default defineConfig({
  test: {
    root: import.meta.dirname,
    include: ['tests/{render,hostile,tool}/**/*.test.ts', 'tests/page/{browser,headful,own,keymap,folder-linux}.test.ts'],
    exclude: [...configDefaults.exclude],
    testTimeout: 120_000,
    hookTimeout: 120_000
  }
})
