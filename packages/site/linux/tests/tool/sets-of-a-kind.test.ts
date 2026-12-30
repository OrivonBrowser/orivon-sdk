import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, test } from 'vitest'
import { readProject } from '../../tool/build.js'
import { SETS } from '../../tool/sets.js'

let dir = ''
afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

test('a set that was only detected and is not made for the build kind is not asked for', () => {
  dir = mkdtempSync(join(tmpdir(), 'kinds-'))
  writeFileSync(join(dir, 'CMakeLists.txt'), 'find_package(Qt6 REQUIRED COMPONENTS Widgets)\nfind_package(SDL2)\n')
  const project = readProject(dir, { env: {}, say: () => {} })
  expect(project.libs).toContain('qt6')
  expect(project.libs).not.toContain('sdl2')
  // What addLibs refuses: a set with no build of the kind.
  for (const name of project.libs) expect(SETS[name as keyof typeof SETS].kinds).toContain(project.kind)
})
