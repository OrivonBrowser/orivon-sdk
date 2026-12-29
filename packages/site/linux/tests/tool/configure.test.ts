import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, test } from 'vitest'
import { configureAndMake, configureEnv, copySources, refreshSources } from '../../tool/configure.js'

let dir = ''
afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

const project = (configure: string): string => {
  dir = mkdtempSync(join(tmpdir(), 'configure-'))
  writeFileSync(join(dir, 'configure'), configure)
  return dir
}

test('a script of autoconf 2.13 gets the compiler options gcc 13 has by itself', () => {
  expect(configureEnv(project('echo "main(){return(0);}" > conftest.c'), {})['CFLAGS']).toContain('-Wno-error=implicit-int')
})

test('the developer\'s own CFLAGS and a newer script are left as they are', () => {
  expect(configureEnv(project('main(){return(0);}'), { CFLAGS: '-O1' })['CFLAGS']).toBe('-O1')
  expect(configureEnv(project('int main (void) { return 0; }'), {})['CFLAGS']).toBeUndefined()
})

test('a copy for a build in its own folder holds the sources and none of the tool\'s own folders', () => {
  project('')
  for (const name of ['build', 'build/orivon-stage', 'node_modules', 'src']) mkdirSync(join(dir, name))
  writeFileSync(join(dir, 'src/a.c'), 'a')
  writeFileSync(join(dir, 'build/config.guess'), 'b')
  const to = join(dir, 'build/orivon-src')
  copySources(dir, to)
  expect(readFileSync(join(to, 'src/a.c'), 'utf8')).toBe('a')
  expect(readFileSync(join(to, 'build/config.guess'), 'utf8')).toBe('b')
  for (const name of ['build/orivon-stage', 'build/orivon-src', 'node_modules']) expect(existsSync(join(to, name))).toBe(false)
})

/** A project whose `prog` is its a.c, built only when that says `good`; `inPlace`: only in its own folder. */
const stand = (inPlace: boolean): { build: () => Promise<string>, write: (text: string) => void } => {
  project(`d=$(dirname "$0")
printf 'prog: %s/a.c\\n\\tgrep -q good %s/a.c ${inPlace ? "&& test -f configure " : ''}&& cp %s/a.c prog\\n' $d $d $d > Makefile
`)
  chmodSync(join(dir, 'configure'), 0o755)
  const bin = join(dir, '.orivon')
  mkdirSync(bin)
  writeFileSync(join(bin, 'orivon-configure'), '#!/bin/sh\nexec sh "$@"\n', { mode: 0o755 })
  const env = { ...process.env, PATH: `${bin}:${process.env['PATH'] ?? ''}` }
  return {
    build: async () => await configureAndMake(dir, { args: [], out: join(dir, 'build/orivon'), env, say: () => {}, log: () => '' }),
    write: (text) => {
      writeFileSync(join(dir, 'a.c'), text)
      // make reads times: each edit is later than what was built before it.
      const later = new Date(Date.now() + ++edits * 2000)
      utimesSync(join(dir, 'a.c'), later, later)
    }
  }
}
let edits = 0

test('a mistake that failed the build leaves no copy behind for later builds', async () => {
  const { build, write } = stand(false)
  write('good 1')
  await build()
  write('typo')
  await expect(build()).rejects.toThrow()
  write('good 2')
  const out = await build()
  expect(out).toBe(join(dir, 'build/orivon'))
  expect(readFileSync(join(out, 'prog'), 'utf8')).toBe('good 2')
})

test('a project built in a copy gets the developer\'s later changes', async () => {
  const { build, write } = stand(true)
  write('good 1')
  const out = await build()
  expect(out).toBe(join(dir, 'build/orivon-src'))
  write('good 2')
  expect(readFileSync(join(await build(), 'prog'), 'utf8')).toBe('good 2')
})

test('a copy follows a file that became a folder, and one that went', () => {
  project('')
  writeFileSync(join(dir, 'a'), 'file')
  writeFileSync(join(dir, 'gone'), 'x')
  const to = join(dir, 'build/orivon-src')
  copySources(dir, to)
  rmSync(join(dir, 'a'))
  rmSync(join(dir, 'gone'))
  mkdirSync(join(dir, 'a'))
  writeFileSync(join(dir, 'a/b'), 'inside')
  refreshSources(dir, to)
  expect(readFileSync(join(to, 'a/b'), 'utf8')).toBe('inside')
  expect(existsSync(join(to, 'gone'))).toBe(false)
  rmSync(join(dir, 'a'), { recursive: true })
  writeFileSync(join(dir, 'a'), 'file again')
  refreshSources(dir, to)
  expect(readFileSync(join(to, 'a'), 'utf8')).toBe('file again')
})
