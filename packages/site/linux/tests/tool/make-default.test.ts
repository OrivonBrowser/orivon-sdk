import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { remade } from '../../tool/build.js'

let dir = ''
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'make-default-')) })
afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

// As NEdit's: `make linux` is no rule of its own, and `make -B` would first look for a system called "Makefile".
it.skipIf(process.platform === 'win32' || spawnSync('make', ['--version']).status !== 0)('a Makefile that builds for a system by .DEFAULT is made whole again', () => {
  writeFileSync(join(dir, 'Makefile'), 'all:\n\t@echo name a system\n.DEFAULT:\n\t@test -f system.$@ && echo built for $@\n')
  writeFileSync(join(dir, 'system.linux'), '')
  expect(spawnSync('make', ['-B', 'linux'], { cwd: dir }).status).not.toBe(0)
  expect(execFileSync('make', ['-B', ...remade(dir), 'linux'], { cwd: dir }).toString()).toBe('built for linux\n')
  writeFileSync(join(dir, 'Makefile'), 'all:\n\t@echo all\n')
  expect(remade(dir)).toEqual([])
})
