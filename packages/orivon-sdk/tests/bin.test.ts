import { spawnSync } from 'node:child_process'
import { statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const BIN = join(import.meta.dirname, '..', 'bin', 'orivon-sdk.js')

const run = (...args: string[]): { status: number | null, out: string, err: string } => {
  const ran = spawnSync(process.execPath, [BIN, ...args], { encoding: 'utf8', env: { ...process.env, NODE_OPTIONS: '' } })
  return { status: ran.status, out: ran.stdout, err: ran.stderr }
}

describe('bin/orivon-sdk.js', () => {
  // Windows keeps no executable bit: npm starts a package's bin there through a launcher of its own.
  it.skipIf(process.platform === 'win32')('is an executable script for node', () => {
    expect(statSync(BIN).mode & 0o111).not.toBe(0)
  })

  it('says orivon-sdk and the version on --version, as the command line it runs does', () => {
    const ran = run('--version')
    expect(ran.status).toBe(0)
    expect(ran.out).toMatch(/^orivon-sdk \d+\.\d+\.\d+/)
  })

  it('says orivon-sdk on --help, and lists the commands of the command line', () => {
    const ran = run('--help')
    expect(ran.status).toBe(0)
    expect(ran.out.split('\n')[0]).toBe('usage: orivon-sdk <command> [options]')
    for (const command of ['init', 'start', 'build', 'check']) expect(ran.out).toContain(`  ${command} `)
  })

  it('exits 2 on a command that does not exist, as the command line does', () => {
    const ran = run('no-such-command')
    expect(ran.status).toBe(2)
    expect(ran.err).toContain('orivon-sdk')
  })
})
