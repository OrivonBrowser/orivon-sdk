import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

const STATIC = fileURLToPath(new URL('../../tool/cmake/static.cmake', import.meta.url))
const found = ['cmake', 'make', 'cc'].every((tool) => spawnSync(tool, ['--version']).status === 0)

let dir = ''
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'cmake-static-')) })
afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

describe.skipIf(!found)('a CMake project that asks for a shared library by name', () => {
  it('gets a static one, so that a build with no shared libraries goes on', () => {
    // As C-Dogs SDL carries yajl: its own project() below the first, one library both ways, SHARED written out.
    mkdirSync(join(dir, 'yajl'))
    writeFileSync(join(dir, 'CMakeLists.txt'), 'cmake_minimum_required(VERSION 3.16)\nproject(a C)\nadd_subdirectory(yajl)\nadd_library(plug MODULE lib.c)\nadd_executable(a main.c)\ntarget_link_libraries(a yajl)\n')
    writeFileSync(join(dir, 'yajl/CMakeLists.txt'), 'project(yajl C)\nadd_library(yajl SHARED ../lib.c)\nset_target_properties(yajl PROPERTIES SOVERSION 2 VERSION 2.1.1)\n')
    writeFileSync(join(dir, 'lib.c'), 'int yajl(void) { return 0; }\n')
    writeFileSync(join(dir, 'main.c'), 'int yajl(void);\nint main(void) { return yajl(); }\n')
    execFileSync('cmake', ['-S', dir, '-B', join(dir, 'out'), `-DCMAKE_PROJECT_INCLUDE=${STATIC}`, '-DBUILD_SHARED_LIBS=OFF'], { stdio: 'pipe' })
    execFileSync('cmake', ['--build', join(dir, 'out')], { stdio: 'pipe' })
    expect(existsSync(join(dir, 'out/yajl/libyajl.a'))).toBe(true)
    expect(existsSync(join(dir, 'out/yajl/libyajl.so'))).toBe(false)
    expect(spawnSync(join(dir, 'out/a')).status).toBe(0)
  })
})
