// The lines docs/site-linux.md has a developer type so that the kernel hands WebAssembly programs to wasix-run.
import { execFileSync, spawnSync } from 'node:child_process'
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

const DOCS = readFileSync(new URL('../../../../../docs/site-linux.md', import.meta.url), 'utf8')
const LINES = /```bash\n(\s*printf '#!\/bin\/sh[\s\S]*?)```/.exec(DOCS)?.[1] ?? ''
let dir = ''
afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

describe.each(['bash', 'dash', 'zsh'])('typed into %s', (shell) => {
  it.skipIf(process.platform !== 'linux' || spawnSync(shell, ['-c', 'exit']).status !== 0)('work in a folder with a space in its name', () => {
    dir = mkdtempSync(join(tmpdir(), 'run-helper-'))
    const project = join(dir, 'my app')
    for (const each of ['bin', 'my app/node_modules/.bin']) mkdirSync(join(dir, each), { recursive: true })
    writeFileSync(join(dir, 'bin/sudo'), '#!/bin/sh\nexec "$@"\n')
    writeFileSync(join(project, 'node_modules/.bin/wasix-run'), '#!/bin/sh\nprintf "%s|" "$@"\n')
    for (const each of ['bin/sudo', 'my app/node_modules/.bin/wasix-run']) chmodSync(join(dir, each), 0o755)
    const typed = LINES.replaceAll('| sudo tee /usr/local/bin/', `| sudo tee ${dir}/`).replaceAll('+x /usr/local/bin/', `+x ${dir}/`).replace('/proc/sys/fs/binfmt_misc/register', `${dir}/register`)
    execFileSync(shell, ['-c', typed], { cwd: project, env: { ...process.env, PATH: `${join(dir, 'bin')}${delimiter}${process.env['PATH'] ?? ''}` } })
    expect(execFileSync(join(dir, 'orivon-run'), ['./gen', 'a b'], { cwd: project, encoding: 'utf8' })).toBe(`--unmarked|--dir|/|--cwd|${project}|./gen|a b|`)
    // The kernel reads \x00 itself: a NUL written here would end its rule.
    expect(readFileSync(join(dir, 'register'), 'utf8')).toBe(':orivon:M::\\x00asm::/usr/local/bin/orivon-run:\n')
  })
})
