// A project of several programs is told to name one before the compiler runs, not after minutes of it.
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { oneIsMeant } from '../../tool/build.js'
import { CMAKE_QUERY, cmakeAhead, mesonAhead } from '../../tool/product.js'

const has = (...tools: string[]): boolean => tools.every((tool) => spawnSync(tool, ['--version']).status === 0)

let dir = ''
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'ahead-')) })
afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

describe.skipIf(!has('cmake', 'make', 'cc'))('the programs a CMake project is about to make', () => {
  it('are those of its all, wherever it puts them, and no library', () => {
    for (const name of ['sub', 'examples', 'out/.cmake/api/v1/query']) mkdirSync(join(dir, name), { recursive: true })
    writeFileSync(join(dir, 'main.c'), 'int main(void) { return 0; }\n')
    writeFileSync(join(dir, 'CMakeLists.txt'), `cmake_minimum_required(VERSION 3.16)
project(several C)
add_library(lib STATIC main.c)
add_executable(one main.c)
add_executable(late EXCLUDE_FROM_ALL main.c)
add_subdirectory(sub)
add_subdirectory(examples EXCLUDE_FROM_ALL)
`)
    writeFileSync(join(dir, 'sub/CMakeLists.txt'), `add_executable(two ../main.c)
add_executable(three ../main.c)
set_target_properties(three PROPERTIES RUNTIME_OUTPUT_DIRECTORY "${join(dir, 'game')}" OUTPUT_NAME play)
`)
    writeFileSync(join(dir, 'examples/CMakeLists.txt'), 'add_executable(four ../main.c)\n')
    const out = join(dir, 'out')
    writeFileSync(join(out, CMAKE_QUERY), '')
    execFileSync('cmake', ['-G', 'Unix Makefiles', '-S', dir, '-B', out], { stdio: 'pipe' })
    expect(cmakeAhead(out)).toEqual([join(dir, 'game/play'), 'one', 'sub/two'].sort())
    expect(existsSync(join(out, 'one'))).toBe(false)
  })

  it('are not known where CMake wrote another kind of build', () => {
    expect(cmakeAhead(dir)).toEqual([])
  })
})

describe('the programs a Meson project is about to make', () => {
  const target = (name: string, compiler: string[], more = {}): object => ({ name, type: 'executable', build_by_default: true, filename: [join(dir, name)], target_sources: [{ language: 'c', compiler }, { linker: compiler }], ...more })
  it('are those the kit\'s compiler makes when nothing is named', () => {
    const kit = [join(dir, 'tools/orivon-cc')]
    const said = JSON.stringify([target('src/app', kit), target('tests/check', kit), target('generate', ['cc']), target('demo', kit, { build_by_default: false }), target('lib.a', kit, { type: 'static library' })])
    expect(mesonAhead(dir, said)).toEqual(['src/app', 'tests/check'])
  })
})

describe('a build of several programs', () => {
  it('stops where none is named and none has the project\'s name', () => {
    expect(() => { oneIsMeant({ name: 'doom', program: undefined }, 'out', ['src/a', 'src/b']) }).toThrow('makes 2 programs: name one ("linux.build.program" in orivon.json): src/a, src/b')
  })
  it('goes on where one is meant, or where it is not known what comes', () => {
    oneIsMeant({ name: 'doom', program: 'a' }, 'out', ['src/a', 'src/b'])
    oneIsMeant({ name: 'A', program: undefined }, 'out', ['src/a', 'src/b'])
    oneIsMeant({ name: 'doom', program: undefined }, 'out', ['src/a'])
    oneIsMeant({ name: 'doom', program: undefined }, 'out', [])
  })
})
