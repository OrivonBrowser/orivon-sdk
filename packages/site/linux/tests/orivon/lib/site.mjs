// A run's site, made as a developer makes one and served by `orivon-sdk preview`.
import { execFileSync, spawn } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { connect } from 'node:net'
import { basename, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const SDK = fileURLToPath(new URL('../../../../../sdk/bin/orivon-sdk.js', import.meta.url))
const APP = '/orivon/app'

/**
 * The plugin serves a project's folder below /orivon/app/<its name>, while the runner of plain Chromium serves it at
 * /orivon/app itself. One steps file and one set of arguments must hold in both, so the built app.json is rewritten.
 */
function atRoot (dist, folder) {
  const at = join(dist, 'orivon-linux/app.json')
  const app = JSON.parse(readFileSync(at, 'utf8'))
  const below = `${APP}/${folder}/`
  const lift = (path) => path.startsWith(below) ? `${APP}/${path.slice(below.length)}` : path
  const lifted = app.files.map((file) => ({ ...file, path: lift(file.path) }))
  const seen = new Set()
  // A file of the person's folder wins over one the build added at the same place.
  app.files = [...lifted.filter((_, i) => app.files[i].path.startsWith(below)), ...lifted.filter((_, i) => !app.files[i].path.startsWith(below))]
    .filter((file) => !seen.has(file.path) && seen.add(file.path))
  app.files.sort((a, b) => a.path < b.path ? -1 : 1)
  if (app.ahead !== undefined) app.ahead = app.ahead.map(lift)
  for (const [name, value] of Object.entries(app.env)) app.env[name] = value.replaceAll(below, `${APP}/`).replace(new RegExp(`${APP}/${folder}(?=:|$)`, 'g'), APP)
  writeFileSync(at, JSON.stringify(app))
}

/** `preview` refuses a site changed since its build: the build's own record is told of the change. */
async function recordAgain (project) {
  const { outputDigest } = await import(new URL('../../../../../sdk/src/bundle/build-record.ts', import.meta.url).href)
  const at = join(project, '.orivon/build.json')
  const record = JSON.parse(readFileSync(at, 'utf8'))
  const digest = outputDigest(join(project, 'dist'))
  if (record.output === record.written) record.output = digest
  record.written = digest
  writeFileSync(at, JSON.stringify(record, null, 2) + '\n')
}

/** Why `build` failed: a run keeps the first line, so it says how the command ended and the problems, the rest below. */
export function buildFailure (/** @type {{ status?: number | null, signal?: string | null, message?: string, stdout?: unknown, stderr?: unknown }} */ error) {
  const output = `${String(error.stdout ?? '')}${String(error.stderr ?? '')}`.trim()
  const ended = error.signal ? `killed by ${error.signal}` : typeof error.status === 'number' ? `exit ${error.status}` : String(error.message)
  const lines = output.split('\n')
  const problems = lines.filter((line) => line.startsWith('problem '))
  const why = problems.length > 0 ? problems.join(' | ') : lines.at(-1) || 'it said nothing'
  return `orivon-sdk build failed (${ended}): ${why}\n${output}`.trim()
}

export async function makeSite (run, project) {
  rmSync(project, { recursive: true, force: true })
  mkdirSync(join(project, 'program'), { recursive: true })
  const program = basename(run.program)
  cpSync(run.program, join(project, 'program', program))
  if (run.files !== undefined) cpSync(run.files, join(project, 'files'), { recursive: true, dereference: true })
  const name = program.replace(/\.wasm$/, '').toLowerCase().replace(/[^a-z0-9-]/g, '-') || 'program'
  writeFileSync(join(project, 'package.json'), JSON.stringify({ name, version: '1.0.0', private: true, type: 'module' }))
  writeFileSync(join(project, 'orivon.json'), JSON.stringify({
    orivonApiVersion: 0, id: `test.orivon.ui.${name}`, name, version: '1.0.0', entry: 'index.html',
    capabilities: run.capabilities === undefined ? {} : JSON.parse(run.capabilities),
    linux: { program: `program/${program}`, args: run.args, env: run.env, ...(run.files === undefined ? {} : { files: 'files' }) }
  }, null, 2))
  try {
    execFileSync(process.execPath, [SDK, 'build'], { cwd: project, encoding: 'utf8', stdio: 'pipe' })
  } catch (error) {
    throw new Error(buildFailure(error), { cause: error })
  }
  if (run.files !== undefined) {
    atRoot(join(project, 'dist'), 'files')
    await recordAgain(project)
  }
}

export async function freePort () {
  const held = createServer()
  await new Promise((resolve) => { held.listen(0, '127.0.0.1', resolve) })
  const { port } = held.address()
  await new Promise((resolve) => { held.close(resolve) })
  return port
}

const answers = (port) => new Promise((resolve) => {
  const socket = connect(port, '127.0.0.1')
  socket.once('connect', () => { socket.destroy(); resolve(true) })
  socket.once('error', () => { resolve(false) })
})

export async function preview (project, port) {
  if (!['orivon.json', 'package.json'].some((name) => existsSync(join(project, name)))) throw new Error(`${project} is not a project: no orivon.json and no package.json`)
  // A project built with its own installed SDK is served by it: another version calls its build changed.
  const own = join(project, 'node_modules/orivon-sdk/bin/orivon-sdk.js')
  const child = spawn(process.execPath, [existsSync(own) ? own : SDK, 'preview', '--quiet', '--port', String(port)], { cwd: project, stdio: ['ignore', 'pipe', 'pipe'] })
  let said = ''
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (chunk) => { said += String(chunk) })
  const until = Date.now() + 40_000
  while (!(await answers(port))) {
    if (child.exitCode !== null || Date.now() > until) { child.kill(); throw new Error(`orivon-sdk preview did not serve: ${said.trim()}`) }
    await new Promise((resolve) => { setTimeout(resolve, 100) })
  }
  return { url: `http://127.0.0.1:${port}`, close: () => { child.kill() } }
}

/** Whether the built site's manifest declares anything a person is asked about. */
export function asksAtInstall (project) {
  for (const at of ['dist/orivon.json', 'dist/.well-known/orivon.json', 'dist-orivon/.well-known/orivon.json', 'orivon.json']) {
    const file = join(project, at)
    if (existsSync(file)) {
      const { capabilities } = JSON.parse(readFileSync(file, 'utf8'))
      return capabilities !== undefined && Object.keys(capabilities).length > 0
    }
  }
  return false
}
