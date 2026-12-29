// linux.mjs <program or program.c> [args...] [--files <folder>] [--script steps.json] [--size 800x600] [--out <folder>]
//   [--env K=V]... [--timeout <seconds>]
// The same run as open.mjs on Linux, under Weston: pictures, output.txt, protocol.log (WAYLAND_DEBUG) and result.json.
// The program runs in the sandbox of the C library's libc/test.sh, named by ORIVON_B (by default ../b beside this repository).
import { spawn, spawnSync } from 'node:child_process'
import { chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { HERE, ROOT } from './lib/bundle.mjs'
import { readCli } from './lib/cli.mjs'
import { readSteps } from './lib/steps.mjs'

const KEPT = ['output.txt', 'protocol.log', 'result.json', 'weston.err']

/** A program run to its end without holding up the event loop: what a run beside it needs. */
function finish (command, args, options) {
  return new Promise((done) => {
    const child = spawn(command, args, { ...options, stdio: ['ignore', 'ignore', 'pipe'] })
    let stderr = ''
    child.stderr.on('data', (data) => { stderr = (stderr + data).slice(-4000) })
    child.on('error', (error) => done({ status: null, stderr: error.message }))
    child.on('close', (status) => done({ status, stderr }))
  })
}

export async function linux (run) {
  const library = resolve(process.env.ORIVON_B ?? join(ROOT, '../b'))
  const sandbox = join(library, 'libc/test.sh')
  if (!existsSync(sandbox)) throw new Error(`no sandbox at ${sandbox}: set ORIVON_B to the C library's checkout`)
  const steps = run.steps ?? readSteps(run.script)
  const folder = mkdtempSync(join(tmpdir(), 'linux-run-'))
  try {
    mkdirSync(join(folder, 'app'))
    if (run.files !== undefined) cpSync(run.files, join(folder, 'app'), { recursive: true })
    const program = join(folder, basename(run.program))
    copyFileSync(run.program, program)
    chmodSync(program, 0o755)
    chmodSync(folder, 0o755)
    // Xvfb makes its socket here, and as an ordinary user cannot make the folder.
    mkdirSync('/tmp/.X11-unix', { recursive: true })
    chmodSync('/tmp/.X11-unix', 0o1777)
    const config = join(folder, 'config.json')
    writeFileSync(config, JSON.stringify({ folder, program, args: run.args, env: run.env, width: run.width, height: run.height, steps, xwayland: run.xwayland === true }))
    if (process.getuid?.() === 0) spawnSync('chown', ['-R', 'orv', folder])
    const done = await finish('timeout', ['-k', '5', String(run.limit), 'bash', sandbox, '--run', folder, process.execPath, join(HERE, 'linux-inside.mjs'), config],
      { env: { ...process.env, SHIM: process.env.SHIM ?? '/nowhere' } })
    mkdirSync(run.out, { recursive: true })
    // What an earlier run left there would pass for this one's.
    for (const name of [...KEPT, ...steps.filter((step) => step.type === 'shot').map((step) => `${step.name}.png`)]) rmSync(join(run.out, name), { force: true })
    let result = { exit: null, error: `the run left no result (status ${done.status}): ${(done.stderr ?? '').trim().slice(-400)}`, shots: [], unjudged: [] }
    if (existsSync(join(folder, 'result.json'))) result = JSON.parse(readFileSync(join(folder, 'result.json'), 'utf8'))
    for (const name of [...KEPT, ...[...result.shots, ...result.unjudged].map((shot) => `${shot}.png`)]) if (existsSync(join(folder, name))) copyFileSync(join(folder, name), join(run.out, name))
    const output = existsSync(join(folder, 'output.txt')) ? readFileSync(join(folder, 'output.txt'), 'utf8') : ''
    return { ...result, output }
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const run = readCli('linux.sh <program> [args...] [--files <folder>] [--script steps.json] [--size WxH] [--out <folder>] [--env K=V] [--timeout s]')
  const result = await linux(run)
  process.stdout.write(result.output)
  process.stderr.write(`${JSON.stringify({ exit: result.exit, error: result.error, shots: result.shots, unjudged: result.unjudged, out: run.out })}\n`)
  process.exit(result.error === null ? 0 : 1)
}
