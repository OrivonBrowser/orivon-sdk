// The resources a project compiles into a library of its own reach a program that is linked statically.
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { mesonTools } from '../../tool/build.js'
import { resourceFlags, resourcesOf } from '../../tool/resources.js'

let dir = ''
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'resources-')) })
afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

it('finds them by their file and by the name the build gives', () => {
  mkdirSync(join(dir, 'mousepad/resources'), { recursive: true })
  mkdirSync(join(dir, 'node_modules'))
  writeFileSync(join(dir, 'mousepad/resources/mousepad.gresource.xml'), '')
  writeFileSync(join(dir, 'node_modules/other.gresource.xml'), '')
  writeFileSync(join(dir, 'meson.build'), "gnome.compile_resources('x', 'a-b.gresource.xml', c_name: 'app_icons')\n")
  writeFileSync(join(dir, 'mousepad/Makefile.am'), '\tglib-compile-resources --c-name mp_ui $<\n')
  expect(resourcesOf(dir)).toEqual(['app_icons_get_resource', 'mousepad_get_resource', 'mp_ui_get_resource'])
  expect(readFileSync(mesonTools(dir, process.env)[1] as string, 'utf8')).toContain("c_link_args = ['-Wl,-u,app_icons_get_resource', ")
})

it('says nothing to meson where a project has none', () => {
  writeFileSync(join(dir, 'meson.build'), "project('a', 'c')\n")
  expect(readFileSync(mesonTools(dir, process.env)[1] as string, 'utf8')).not.toContain('c_link_args')
})

it.skipIf(process.platform !== 'linux' || spawnSync('cc', ['--version']).status !== 0)('keeps an object that only a constructor speaks for', () => {
  writeFileSync(join(dir, 'app.gresource.xml'), '')
  writeFileSync(join(dir, 'r.c'), '#include <stdio.h>\nvoid *app_get_resource(void) { return 0; }\n__attribute__((constructor)) static void add(void) { puts("registered"); }\n')
  writeFileSync(join(dir, 'main.c'), 'int main(void) { return 0; }\n')
  const link = (flags: string[]): string => {
    execFileSync('cc', [...flags, 'main.c', 'libr.a', '-o', 'main'], { cwd: dir })
    return execFileSync(join(dir, 'main')).toString()
  }
  execFileSync('cc', ['-c', 'r.c'], { cwd: dir })
  execFileSync('ar', ['rcs', 'libr.a', 'r.o'], { cwd: dir })
  expect(link([])).toBe('')
  expect(link(resourceFlags(dir))).toBe('registered\n')
})
