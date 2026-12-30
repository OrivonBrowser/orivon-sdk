// What the unit tests run of src/, counted the way a browser run is (build/coverage.js):
// ORIVON_LINUX_COVERAGE_DIR=<folder> npx vitest run -c packages/site/linux/tests/coverage-units.config.mjs packages/site/linux/tests
// then `tests/orivon/coverage.mjs <folder>/*.cov`.
import { readFileSync, readdirSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig, mergeConfig } from 'vitest/config'
import { instrument } from '../build/coverage.js'
import base from '../../../../vitest.config.ts'

const SRC = fileURLToPath(new URL('../src', import.meta.url))
const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(join(dir, e.name)) : /\.ts$/.test(e.name) && !/\.(d|test)\.ts$/.test(e.name) ? [join(dir, e.name)] : [])
const all = walk(SRC).sort()

export default mergeConfig(base, defineConfig({
  plugins: [{
    name: 'orivon-coverage-units',
    enforce: 'pre',
    transform (code, id) {
      const i = all.indexOf(id.split('?')[0])
      if (i < 0) return undefined
      return { code: instrument(readFileSync(all[i], 'utf8'), i, relative(SRC, all[i])).code, map: null }
    }
  }],
  test: { root: fileURLToPath(new URL('../../../../', import.meta.url)), setupFiles: [fileURLToPath(new URL('./coverage-units.setup.mjs', import.meta.url))] }
}))
