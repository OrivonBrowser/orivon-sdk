// An example plugin: it wraps the package `greeter`, writes the module that answers `stamp` into its scratch folder, ships a
// tiny WebAssembly program, asks a manifest value and names the app's own files that load `greeter`.
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = (name) => fileURLToPath(new URL(name, import.meta.url))
const PROGRAM = Buffer.from([0, 97, 115, 109, 1, 0, 0, 0])

export default {
  api: 1,
  setup (app) {
    const stamp = join(app.scratch, 'stamp.cjs')
    const workers = app.sources().filter((source) => source.loads.some((load) => load.specifier === 'greeter')).map((source) => source.path)
    return {
      imports: { greeter: here('./wrap.cjs'), stamp },
      manifest: { crossOriginIsolated: true, capabilities: { net: { concurrentSockets: 256 } } },
      sources: workers,
      findings: [{ level: 'hint', file: 'orivon.json', what: `greeter is loaded by ${workers.join(', ') || 'nothing'}` }],
      async build () {
        writeFileSync(stamp, `module.exports = ${JSON.stringify({ stamp: `stamp of ${app.mode}` })}\n`)
        return {
          files: { 'tool.wasm': PROGRAM, 'node_modules/inner/note.txt': Buffer.from('note\n'), 'run.js': here('./run.js') },
          ...(app.options.early === true
            ? { early: { command: `${app.address}tool.wasm`, argv0: 'tool', args: ['main.js'], env: { TOOL: '1' }, cwd: app.appPath, pipes: [3], sha256: '0'.repeat(64), files: [{ path: `${app.appPath}/run.js`, url: `${app.address}run.js`, sha256: '1'.repeat(64) }] } }
            : {})
        }
      }
    }
  }
}
