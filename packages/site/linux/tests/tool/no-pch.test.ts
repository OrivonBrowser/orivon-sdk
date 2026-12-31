// The kit's compiler may compile a file twice, the second time with a flag that a precompiled header was not made with: clang refuses
// the header then. The build systems are asked for none. tests/probes/cli/pch.sh builds such projects whole.
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, test } from 'vitest'
import { NO_PCH } from '../../tool/build.js'

let dir = ''
afterEach(() => { rmSync(dir, { recursive: true, force: true }) })
const there = (tool: string): boolean => process.platform === 'linux' && spawnSync(tool, ['--version']).status === 0 && spawnSync('ninja', ['--version']).status === 0
const made = (files: Record<string, string>): void => {
  dir = mkdtempSync(join(tmpdir(), 'pch-'))
  for (const [name, text] of Object.entries({ 'h.h': '#include <stdlib.h>\n', 'a.c': '#include "h.h"\nint main (void) { return EXIT_SUCCESS; }\n', ...files })) writeFileSync(join(dir, name), text)
}

test.skipIf(!there('meson'))('meson makes no precompiled header', () => {
  made({ 'meson.build': "project('a', 'c')\nexecutable('a', 'a.c', c_pch: 'h.h')\n" })
  execFileSync('meson', ['setup', join(dir, 'o'), dir, NO_PCH.meson], { stdio: 'pipe' })
  expect(readFileSync(join(dir, 'o/build.ninja'), 'utf8')).not.toMatch(/\.(pch|gch)/)
})

test.skipIf(!there('cmake'))('CMake makes no precompiled header', () => {
  made({ 'CMakeLists.txt': 'cmake_minimum_required(VERSION 3.16)\nproject(a C)\nadd_executable(a a.c)\ntarget_precompile_headers(a PRIVATE h.h)\n' })
  execFileSync('cmake', ['-G', 'Ninja', '-S', dir, '-B', join(dir, 'o'), NO_PCH.cmake], { stdio: 'pipe' })
  expect(readFileSync(join(dir, 'o/build.ninja'), 'utf8')).not.toContain('cmake_pch')
})
