// Every key of the "linux" block, with right, missing and wrong values, through `orivon-sdk check` and `build`.
// One line a claim: `ok <id>` or `not ok <id> <what was seen>`. ENV: SDK (orivon-sdk.js), PROGRAM (a .wasm built
// with the kit), WORK (a folder to build in).
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'

const { SDK, PROGRAM, WORK = 'build/probe-settings' } = process.env
if (SDK === undefined || PROGRAM === undefined) throw new Error('set SDK and PROGRAM')
const P = 'program/app.wasm'
const base = { program: P, build: false }
const say = (text) => ({ rc: 1, text })
const built = (text) => ({ rc: 0, text })
const must = (at, want) => say(`${at} must be ${want}`)
const PATHS = 'the path of a .wasm file inside this folder'
const FOLDER = 'the path of a folder inside this folder'
const cases = {
  'S-obj-string': ['x', say('linux must be an object, got "x"')],
  'S-obj-null': [null, say('linux must be an object, got null')],
  'S-obj-list': [[], say('linux must be an object')],
  'S-key-unknown': [{ ...base, progam: 1 }, say('has no key "progam"')],
  'S-program-number': [{ ...base, program: 1 }, must('linux.program', PATHS)],
  'S-program-empty': [{ ...base, program: '' }, must('linux.program', PATHS)],
  'S-program-absolute': [{ ...base, program: '/etc/passwd' }, must('linux.program', PATHS)],
  'S-program-outside': [{ ...base, program: '../x.wasm' }, must('linux.program', PATHS)],
  'S-program-drive': [{ ...base, program: 'C:\\x.wasm' }, must('linux.program', PATHS)],
  'S-program-missing': [{ ...base, program: 'program/none.wasm' }, say('is not there')],
  'S-program-folder': [{ ...base, program: 'program' }, say('is not there')],
  'S-program-text': [{ ...base, program: 'package.json' }, say('is not a WebAssembly program')],
  'S-program-wasi': [{ ...base, program: 'wasi.wasm' }, say('plain WASI')],
  'S-program-truncated': [{ ...base, program: 'trunc.wasm' }, built('cannot be read here')],
  'S-args-string': [{ ...base, args: '-h' }, must('linux.args', 'a list of strings')],
  'S-args-number': [{ ...base, args: [1] }, must('linux.args', 'a list of strings')],
  'S-args-nul': [{ ...base, args: ['a\u0000b'] }, say('a list of strings')],
  'S-args-right': [{ ...base, args: ['-x', ''] }, built('the site holds')],
  'S-files-number': [{ ...base, files: 1 }, must('linux.files', FOLDER)],
  'S-files-outside': [{ ...base, files: '..' }, must('linux.files', FOLDER)],
  'S-files-absolute': [{ ...base, files: '/etc' }, must('linux.files', FOLDER)],
  'S-files-missing': [{ ...base, files: 'nothere' }, say('is not a folder')],
  'S-files-a-file': [{ ...base, files: 'package.json' }, say('is not a folder')],
  'S-files-empty-folder': [{ ...base, files: 'emptydir' }, built('the site holds')],
  'S-files-one': [{ ...base, files: 'data' }, built('when it opens it, 1 file,')],
  'S-env-list': [{ ...base, env: [] }, say('an object of names and strings')],
  'S-env-name': [{ ...base, env: { '1A': 'x' } }, say('no name of an environment variable')],
  'S-env-number': [{ ...base, env: { A: 1 } }, say('an object of names and strings')],
  'S-env-nul': [{ ...base, env: { A: '\u0000' } }, say('an object of names and strings')],
  'S-env-taken': [{ ...base, env: { WAYLAND_DISPLAY: 'x' } }, built('which the page sets itself')],
  'S-env-empty-value': [{ ...base, env: { A: '' } }, built('the site holds')],
  'S-alone-string': [{ ...base, alone: 'x' }, must('linux.alone', 'a list of file patterns')],
  'S-alone-empty': [{ ...base, alone: [''] }, say('a list of file patterns')],
  'S-alone-number': [{ ...base, alone: [1] }, must('linux.alone', 'a list of file patterns')],
  'S-alone-all': [{ ...base, files: 'data', alone: ['**'] }, built('1 file')],
  'S-microphone-string': [{ ...base, microphone: 'yes' }, must('linux.microphone', 'true or false')],
  'S-microphone-true': [{ ...base, microphone: true }, built('adds media.microphone')],
  'S-microphone-false': [{ ...base, microphone: false }, built('the site holds')],
  'S-build-number': [{ ...base, build: 1 }, must('linux.build', 'true, false or an object')],
  'S-build-key': [{ ...base, build: { foo: 1 } }, say('linux.build has no key "foo"')],
  'S-build-libs-string': [{ ...base, build: { libs: 'gtk4' } }, must('linux.build.libs', 'a list of set names')],
  'S-build-kind': [{ ...base, build: { kind: 'x' } }, must('linux.build.kind', '"fork" or "eh"')],
  'S-build-program-empty': [{ ...base, build: { program: '' } }, must('linux.build.program', 'the name of a program')],
  'S-build-configure': [{ ...base, build: { configure: 'x' } }, must('linux.build.configure', 'a list of strings')],
  'S-build-nothing-to-build': [{ ...base, build: {} }, say('has no meson.build')],
  'S-no-program-default': [{ build: false }, built('the site holds')]
}
const HEAD = [0, 97, 115, 109, 1, 0, 0, 0]
let failed = 0
for (const [id, [linux, want]] of Object.entries(cases)) {
  const dir = join(WORK, id)
  rmSync(dir, { recursive: true, force: true })
  for (const folder of ['program', 'data', 'emptydir']) mkdirSync(join(dir, folder), { recursive: true })
  cpSync(PROGRAM, join(dir, P))
  writeFileSync(join(dir, 'data/a.txt'), 'hi')
  writeFileSync(join(dir, 'wasi.wasm'), Buffer.from(HEAD))
  writeFileSync(join(dir, 'trunc.wasm'), Buffer.from([...HEAD, 2, 200, 1, 1]))
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'p', version: '1.0.0', private: true }))
  writeFileSync(join(dir, 'orivon.json'), JSON.stringify({ linux }))
  const run = spawnSync('timeout', ['90', process.execPath, SDK, 'build'], { cwd: dir, encoding: 'utf8', input: '' })
  const out = `${run.stdout}${run.stderr}`
  if (run.status === want.rc && out.includes(want.text)) process.stdout.write(`ok ${id}\n`)
  else { failed += 1; process.stdout.write(`not ok ${id} rc=${run.status} ${out.split('\n').filter((line) => /problem|hint|warning|Error/.test(line)).slice(0, 2).join(' | ').slice(0, 240)}\n`) }
  rmSync(dir, { recursive: true, force: true })
}
process.exitCode = failed > 0 ? 1 : 0
