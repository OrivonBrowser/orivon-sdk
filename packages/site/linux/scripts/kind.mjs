#!/usr/bin/env node
// kind.mjs <program.wasm | library.a | object.o | folder>...: whether a program needs the build that can fork.
// A program that only calls posix_spawn, posix_spawnp, popen or system needs none: the C library starts those without a
// copy of the program. The build without fork (KIND=eh) is smaller and faster.
//   Objects and libraries: each that calls fork, vfork, forkpty or daemon is named (llvm-nm).
//   A linked program: what it imports, and, where it kept its names, the functions that reach fork (wasm-opt).
// Exit status: 0, no fork build is needed; 1, one is; 2, usage.
import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

const FORKS = ['fork', '_Fork', '__fork', 'vfork', 'forkpty', 'daemon', '__wasi_proc_fork', '__wasi_proc_fork_env']
const SPAWNS = ['posix_spawn', 'posix_spawnp', 'popen', 'system']
const tool = (name, folder) => (process.env.BW_TOOLS ? join(process.env.BW_TOOLS, folder, name) : name)

function inputs (path) {
  if (!statSync(path).isDirectory()) return [path]
  return readdirSync(path, { recursive: true }).filter((entry) => /\.(a|o|obj)$/.test(String(entry))).map((entry) => join(path, String(entry)))
}

/** Which of the symbols each object of the files asks for. */
function undefinedIn (files) {
  if (files.length === 0) return []
  const said = execFileSync(tool('llvm-nm', 'llvm/bin'), ['-A', '-u', '-P', ...files], { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] })
  const found = []
  for (const line of said.split('\n')) {
    const at = line.match(/^(.*?): (\S+) U/)
    if (at) found.push({ object: at[1], symbol: at[2] })
  }
  return found
}

/** The functions from which a call leads to the import `target`, nearest first. */
function callersOf (file, target) {
  const graph = execFileSync(tool('wasm-opt', 'binaryen/bin'), ['--all-features', '--print-call-graph', file, '-o', '/dev/null'], { encoding: 'utf8', maxBuffer: 1 << 28 })
  const into = new Map()
  for (const [, from, to] of graph.matchAll(/^\s*"(.*)" -> "(.*)"; \/\/ call$/gm)) {
    if (!into.has(to)) into.set(to, [])
    into.get(to).push(from)
  }
  const names = [...into.keys()].filter((name) => name.endsWith(target))
  const seen = new Set(names)
  for (let i = 0, queue = [...names]; i < queue.length; i++) {
    for (const from of into.get(queue[i]) ?? []) if (!seen.has(from)) { seen.add(from); queue.push(from) }
  }
  return [...seen].filter((name) => !names.includes(name))
}

/** What a linked program says: 'fork' needed, or not. */
function program (file) {
  const module = new WebAssembly.Module(readFileSync(file))
  const imports = WebAssembly.Module.imports(module).filter((one) => /^proc_fork/.test(one.name))
  if (imports.length === 0) return { needs: false, lines: [`${file}: imports no fork`] }
  const callers = callersOf(file, 'proc_fork').filter((name) => !/^\d+$/.test(name))
  const lines = [`${file}: imports fork`]
  lines.push(callers.length === 0 ? '  its names are not kept: give the objects and libraries instead, to see who calls it' : `  reached from: ${callers.slice(0, 12).join(', ')}`)
  return { needs: true, lines }
}

const args = process.argv.slice(2)
if (args.length === 0) {
  console.error('usage: kind.mjs <program.wasm | library.a | object.o | folder>...')
  process.exit(2)
}
let needs = false
const programs = args.filter((path) => !statSync(path).isDirectory() && readFileSync(path).subarray(0, 4).toString('latin1') === '\0asm' && !/\.(o|obj)$/.test(path))
for (const file of programs) {
  const found = program(file)
  needs ||= found.needs
  console.log(found.lines.join('\n'))
}
const rest = args.filter((path) => !programs.includes(path)).flatMap(inputs)
const uses = undefinedIn(rest)
for (const { object, symbol } of uses.filter((use) => FORKS.includes(use.symbol))) {
  needs = true
  console.log(`${object}: calls ${symbol}`)
}
const spawns = [...new Set(uses.filter((use) => SPAWNS.includes(use.symbol)).map((use) => use.symbol))]
if (rest.length > 0 && spawns.length > 0) console.log(`starts other programs with ${spawns.join(', ')}: no fork build is needed for that`)
console.log(needs ? 'needs a build with fork (KIND=fork)' : 'no fork build is needed (KIND=eh)')
process.exit(needs ? 1 : 0)
