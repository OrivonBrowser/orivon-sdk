// Transpiles a component for Orivon with the jco library kept in ORIVON_JCO_DIR: `node transpile.mjs <component.wasm> <out-dir> <name>`.
//
// The two lists below must match what the browser expects of a component's glue: ASYNC_IMPORTS is the browser's own list (`ASYNC_IMPORTS` in its
// `jco-output.ts`) plus the one import a logic component makes of it, and ASYNC_EXPORTS is the one function it exports. The install refuses glue
// that lowers one of them as a synchronous call, so a change to the browser's list is a change to this file. A component that also exports
// `orivon:integration/background#run` adds that selector to ASYNC_EXPORTS.
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const [componentPath, outDir, name] = process.argv.slice(2)
const jcoDir = process.env.ORIVON_JCO_DIR
if (!jcoDir || !componentPath || !outDir || !name) throw new Error('usage: ORIVON_JCO_DIR=<dir> node transpile.mjs <component.wasm> <out-dir> <name>')

const ASYNC_IMPORTS = [
  'wasi:io/poll#poll',
  'wasi:io/poll#[method]pollable.block',
  ...['blocking-read', 'blocking-skip'].map((n) => `wasi:io/streams#[method]input-stream.${n}`),
  ...['blocking-write-and-flush', 'blocking-flush', 'blocking-write-zeroes-and-flush', 'blocking-splice'].map((n) => `wasi:io/streams#[method]output-stream.${n}`),
  'wasi:sockets/tcp#[method]tcp-socket.finish-listen',
  'wasi:sockets/udp#[method]udp-socket.finish-bind',
  ...[
    'sync-data', 'sync', 'set-size', 'read', 'write', 'read-directory', 'create-directory-at', 'stat', 'stat-at',
    'readlink-at', 'open-at', 'remove-directory-at', 'rename-at', 'unlink-file-at', 'metadata-hash', 'metadata-hash-at'
  ].map((n) => `wasi:filesystem/types#[method]descriptor.${n}`),
  'orivon:integration/uses#call'
]
const ASYNC_EXPORTS = ['orivon:integration/provider#call']

const bindgen = await import(pathToFileURL(join(jcoDir, 'node_modules/@bytecodealliance/jco-transpile/vendor/js-component-bindgen-component.js')).href)
await bindgen.$init
const component = readFileSync(componentPath)
const { files } = bindgen.generate(component, {
  name,
  instantiation: { tag: 'async' },
  asyncMode: { tag: 'jspi', val: { imports: ASYNC_IMPORTS, exports: ASYNC_EXPORTS } },
  noNodejsCompat: true,
  noTypescript: true,
  map: []
})
mkdirSync(outDir, { recursive: true })
for (const [file, bytes] of files) writeFileSync(join(outDir, file), bytes)
console.log(`wrote ${files.map(([file]) => file).join(', ')} to ${outDir}`)
console.log(`the module's SHA-256, for "hash" in site/.well-known/orivon.json: ${createHash('sha256').update(component).digest('hex')}`)
