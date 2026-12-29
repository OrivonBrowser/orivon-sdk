#!/usr/bin/env node
// picked-page.mjs <site dist> <orivon-shim checkout>: puts picked-start.ts in the place of the page of a built site.
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build } from 'esbuild-wasm'

const [dist, shimArg] = process.argv.slice(2)
if (dist === undefined || shimArg === undefined) {
  console.error('usage: picked-page.mjs <site dist> <orivon-shim checkout>')
  process.exit(2)
}
const shim = resolve(shimArg)
const { orivonShimPlugin } = await import(pathToFileURL(join(shim, 'src/shim/bundler/index.js')).href)
await build({
  bundle: true, format: 'esm', target: 'es2023', platform: 'browser', minify: true, legalComments: 'none',
  // The page imports files for what they do alone (node-globals.ts), which a package marked free of side effects loses.
  ignoreAnnotations: true,
  absWorkingDir: fileURLToPath(new URL('../../', import.meta.url)),
  entryPoints: { page: fileURLToPath(new URL('picked-start.ts', import.meta.url)) }, outdir: resolve(dist),
  plugins: [orivonShimPlugin({ workerRuntime: 'file' })], alias: { 'orivon-shim/electron': join(shim, 'src/shim-electron'), 'orivon-shim/globals.js': join(shim, 'src/shim/globals.ts') }
})
