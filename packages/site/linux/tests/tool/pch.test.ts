// The kit's compiler may compile a file twice, the second time with a flag that a precompiled header was not made with: clang refuses
// the header then. It is read as text in front of each source, which may name nothing of it. tests/probes/cli/pch.sh builds such
// projects whole, with the kit.
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, expect, test } from 'vitest'
import { mesonTools } from '../../tool/build.js'

const STATIC = fileURLToPath(new URL('../../tool/cmake/static.cmake', import.meta.url))
let dir = ''
afterEach(() => { rmSync(dir, { recursive: true, force: true }) })
const there = (...tools: string[]): boolean => process.platform === 'linux' && tools.every((tool) => spawnSync(tool, ['--version']).status === 0)
const made = (files: Record<string, string>): void => {
  dir = mkdtempSync(join(tmpdir(), 'pch-'))
  mkdirSync(join(dir, 'inc'))
  for (const [name, text] of Object.entries({ 'inc/h.h': '#pragma once\nstruct own { int n; };\n', 'a.c': 'int main (void) { struct own o = { 0 }; return o.n; }\n', ...files })) writeFileSync(join(dir, name), text)
}

test.skipIf(!there('sh'))('meson\'s compiler makes a line that includes the header, and puts it in front as text', () => {
  made({})
  mkdirSync(join(dir, 'kit'))
  // Stands for clang: says its words, and makes what -o names.
  for (const name of ['orivon-cc', 'orivon-c++']) writeFileSync(join(dir, 'kit', name), '#!/bin/sh\nprintf "%s|" "$@"\nwhile [ $# -gt 1 ]; do [ "$1" = -o ] && echo binary > "$2"; shift; done\n', { mode: 0o755 })
  const env = { ...process.env, PATH: `${join(dir, 'kit')}${delimiter}${process.env['PATH'] ?? ''}` }
  const command = readFileSync(String(mesonTools(dir, env)[1]), 'utf8').match(/^c = '(.*)'$/m)?.[1] ?? ''
  const run = (...args: string[]): string => execFileSync(command, args, { cwd: dir, env, encoding: 'utf8' })
  expect(run('-MD', '-o', 'h.h.pch', '-c', 'inc/h.h')).toBe('-MD|-o|h.h.pch|-c|inc/h.h|')
  expect(readFileSync(join(dir, 'h.h.pch'), 'utf8')).toBe(`#include "${join(dir, 'inc/h.h')}"\n`)
  expect(run('-include-pch', 'h.h.pch', '-o', 'a.o', '-c', 'a.c')).toBe('-Xclang|-include|-Xclang|h.h.pch|-o|a.o|-c|a.c|')
})

test.skipIf(!there('cmake', 'ninja', 'clang'))('CMake puts the header in front as text', () => {
  made({ 'CMakeLists.txt': 'cmake_minimum_required(VERSION 3.16)\nproject(a C)\nadd_executable(a a.c)\ntarget_precompile_headers(a PRIVATE inc/h.h)\n' })
  execFileSync('cmake', ['-G', 'Ninja', '-S', dir, '-B', join(dir, 'o'), '-DCMAKE_C_COMPILER=clang', `-DCMAKE_PROJECT_INCLUDE=${STATIC}`], { stdio: 'pipe' })
  const ninja = readFileSync(join(dir, 'o/build.ninja'), 'utf8')
  expect(ninja).toMatch(/-Xclang -include -Xclang \S*cmake_pch\.h/)
  expect(ninja).not.toContain('-include-pch')
  execFileSync('cmake', ['--build', join(dir, 'o')], { stdio: 'pipe' })
})
