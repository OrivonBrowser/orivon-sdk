// What meson is told beside the kit's own cross file.
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { afterEach, expect, test } from 'vitest'
import { mesonTools } from '../../tool/build.js'

let dir = ''
afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

test.skipIf(process.platform === 'win32')('meson reads clang\'s version, not that of the driver before it, and arguments pass as they are', () => {
  dir = mkdtempSync(join(tmpdir(), 'meson-'))
  mkdirSync(join(dir, 'kit'))
  for (const name of ['orivon-cc', 'orivon-c++']) {
    writeFileSync(join(dir, 'kit', name), '#!/bin/sh\n[ "$1" = --version ] && printf "driver 0.4.7\\n-----\\nWASIX clang version 21.1.2\\nTarget: unknown\\n" || printf "%s|" "$@"\n', { mode: 0o755 })
  }
  const env = { ...process.env, PATH: `${join(dir, 'kit')}${delimiter}${process.env['PATH'] ?? ''}` }
  const [, file] = mesonTools(dir, env)
  const text = readFileSync(String(file), 'utf8')
  for (const key of ['c', 'cpp']) {
    const command = text.match(new RegExp(`^${key} = '(.*)'$`, 'm'))?.[1] ?? ''
    expect(execFileSync(command, ['--version'], { env, encoding: 'utf8' })).toBe('WASIX clang version 21.1.2\nTarget: unknown\n')
    expect(execFileSync(command, ['-c', 'a b.c'], { env, encoding: 'utf8' })).toBe('-c|a b.c|')
    // What a static ICU asks for: the compiler finds the C++ library of the program's own build by its name alone.
    expect(execFileSync(command, ['/kit/sysroots/sysroot/lib/libc++.a', '/x/libc++.a', '/kit/sysroots/sysroot/lib/libc++abi.a'], { env, encoding: 'utf8' })).toBe('-lc++|/x/libc++.a|-lc++abi|')
  }
})
