// A process of an Electron app that holds the SQLite engine has the engine ready before the first line of the app's code runs. The
// engine starts asynchronously and a database opens at once, so the first statement of a process may be the one that opens it:
// each process here is built through the real bundler and shim and forked through the shim's own `utilityProcess.fork`
// (`electron-processes-support.ts`), and answers with the rows of a table its first statement made. The engine's WebAssembly is
// answered from the file the build put beside the bundle, as the site's server answers it.
import { sep } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { TestContext } from 'vitest'
import { APP_PATH } from '../src/electron/app.ts'
import { built, forkingPage, shimProcesses } from './electron-processes-support.ts'
import { fetchOfFiles } from './own-bundler-support.ts'

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 })

const ANSWERS = `
process.parentPort.on('message', ({ data }) => {
  if (data === 'bye') process.exit(0)
  process.parentPort.postMessage(rows())
})
`
/** A process whose first statement opens a database, as a file an app's own build wrote: CommonJS, over the package `better-sqlite3`. */
const COMMONJS = `const db = new (require('better-sqlite3'))(':memory:')
db.exec("create table notes (text); insert into notes values ('kept')")
const rows = () => db.prepare('select text from notes').all()
exports.rows = rows
`
/** The same as an ES module over Node's own `node:sqlite`. */
const MODULE = `import { DatabaseSync } from 'node:sqlite'
const db = new DatabaseSync(':memory:')
db.exec("create table notes (text); insert into notes values ('kept')")
export const rows = () => db.prepare('select text from notes').all().map((row) => ({ ...row }))
export default 'the backend'
`
/** A process that holds no database itself and loads the one that does by a path main hands it, as it is asked for. */
const SERVER = `process.parentPort.on('message', ({ data }) => {
  if (data === 'bye') process.exit(0)
  import(process.env.backend).then((backend) => backend.rows(), (error) => ({ failed: error.message })).then((answer) => { process.parentPort.postMessage(answer) })
})
`

describe('a process that holds the SQLite engine, forked through the shim', () => {
  const ended: (() => Promise<void> | void)[] = []
  afterEach(async () => {
    for (const end of ended.splice(0).reverse()) await end()
    vi.unstubAllGlobals()
  })

  /** What the process forked from `forks` answers to a message, or how it ended without answering and what its module threw; and each file the engine asked the site for, from the site with `/` between folders. */
  async function answerOf (context: TestContext, files: Readonly<Record<string, string>>, forks: string, env: Readonly<Record<string, string>> = {}): Promise<{ answer: unknown, asked: string[] }> {
    const made = await built(context, { processes: Object.keys(files) }, files, { crossOriginIsolated: true })
    // The pinned shim warns of its own SQLite engine under the shared runtime, which no author can act on.
    expect(made.problems.filter((finding) => finding.level !== 'hint' && !finding.what.includes('@sqlite.org/sqlite-wasm'))).toEqual([])
    expect(Object.values(made.config.processes).map((bundle) => bundle.format), 'every process an ES module once one holds the engine').toEqual(Object.keys(files).map(() => 'esm'))
    const shim = await shimProcesses(context)
    const asked: string[] = []
    // The engine asks for its WebAssembly beside the module that holds its code, and the site's server answers: here, the folder.
    vi.stubGlobal('fetch', fetchOfFiles(asked))
    const page = await forkingPage(shim, made, ended)
    const child = page.fork(`${made.config.mainDirname}/${forks}`, { env })
    const answered = new Promise((resolve) => { child.once('message', resolve) })
    const exited = new Promise<unknown>((resolve) => { child.once('exit', resolve) })
    child.postMessage('rows')
    const answer = await Promise.race([answered.then((rows) => ({ rows })), exited.then((code) => ({ exited: code, failures: page.failures }))])
    if ('rows' in answer) child.postMessage('bye')
    await exited
    return { answer, asked: asked.map((file) => file.slice(made.rawDir.length + 1).split(sep).join('/')) }
  }

  /** The rows of the table the first statement made, and the one file the engine asked the site for: its WebAssembly, beside the bundle. */
  const KEPT = { answer: { rows: [{ text: 'kept' }] }, asked: ['orivon-electron/sqlite3.wasm'] }

  it('opens a database in its first statement where its entry is CommonJS', async (context) => {
    expect(await answerOf(context, { 'db.js': COMMONJS + ANSWERS }, 'db.js')).toEqual(KEPT)
  })

  it('opens a database in its first statement where its entry is an ES module', async (context) => {
    expect(await answerOf(context, { 'db.mjs': MODULE + ANSWERS }, 'db.mjs')).toEqual(KEPT)
  })

  it('opens a database in the first statement of a second process that the first one loads by its path', async (context) => {
    expect(await answerOf(context, { 'server.js': SERVER, 'lib/backend.js': COMMONJS }, 'server.js', { backend: `${APP_PATH}/lib/backend.js` })).toEqual(KEPT)
  })
})
