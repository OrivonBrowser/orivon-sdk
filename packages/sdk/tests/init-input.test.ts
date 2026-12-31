// `init` and the standard input it is given: answers a script wrote ahead (a pipe or a file), nothing at all on it, and
// lines pasted into a terminal, each through the command as a process, since what differs is how the process is started.
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it, vi } from 'vitest'
import { main } from '../src/main.ts'
import * as words from '../src/words.ts'
import { temporary } from './bundle-support.ts'

vi.setConfig({ testTimeout: 300_000 })

const CLI = fileURLToPath(new URL('../src/cli.ts', import.meta.url))
const PROTOCOL = ['init', 'pages', '--template', 'protocol']
const PROMPTS = ['Package name [com.acme.pages]: ', 'Display name [Acme pages]: ', 'Address scheme to serve [demo]: ']

interface Child {
  status: number | null
  out: string
  err: string
}

/** The command as a process in `cwd`: `stdin` is text on a pipe, or nothing at all (the null device) when it is undefined. */
function cli (cwd: string, argv: string[], stdin?: string): Child {
  const ran = spawnSync(process.execPath, ['--no-experimental-transform-types', CLI, ...argv], {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, NODE_OPTIONS: '' },
    ...(stdin === undefined ? { stdio: ['ignore', 'pipe', 'pipe'] as const } : { input: stdin })
  })
  return { status: ran.status, out: ran.stdout, err: ran.stderr }
}

const manifestOf = (cwd: string, dir = 'pages'): { id: string, name: string, integrations: { schemes: string[] }[] } =>
  JSON.parse(readFileSync(join(cwd, dir, 'site', '.well-known', 'orivon.json'), 'utf8')) as { id: string, name: string, integrations: { schemes: string[] }[] }

describe('init with answers on a pipe', () => {
  it('takes one line per question, in the order the terminal asks, and writes each question with its answer', () => {
    const cwd = temporary()
    const ran = cli(cwd, PROTOCOL, 'com.piped.names\nPiped names\npages\n')
    expect(ran.err).toBe('')
    expect(ran.status).toBe(0)
    expect(manifestOf(cwd)).toMatchObject({ id: 'com.piped.names', name: 'Piped names', integrations: [{ schemes: ['pages'] }] })
    expect(ran.out.split('\n').slice(0, 3)).toEqual([`${PROMPTS[0]}com.piped.names`, `${PROMPTS[1]}Piped names`, `${PROMPTS[2]}pages`])
  })

  it('takes the default for an empty line, and for each question left once the input has ended', () => {
    const cwd = temporary()
    const ran = cli(cwd, PROTOCOL, '\nShop pages\n')
    expect(ran.status, ran.out).toBe(0)
    expect(manifestOf(cwd)).toMatchObject({ id: 'com.acme.pages', name: 'Shop pages', integrations: [{ schemes: ['demo'] }] })
    expect(ran.out).toContain(`${PROMPTS[1]}Shop pages\n`)
    expect(ran.out).not.toContain('Address scheme')
  })

  it('asks only what no flag answers', () => {
    const cwd = temporary()
    const ran = cli(cwd, [...PROTOCOL, '--package', 'com.flag.names'], 'Flag pages\nfound\n')
    expect(ran.status, ran.out).toBe(0)
    expect(manifestOf(cwd)).toMatchObject({ id: 'com.flag.names', name: 'Flag pages', integrations: [{ schemes: ['found'] }] })
    expect(ran.out).not.toContain('Package name')
  })

  it('reads nothing with --yes, and nothing with every question answered by a flag', () => {
    const yes = temporary()
    expect(cli(yes, [...PROTOCOL, '--yes'], 'com.ignored.names\nIgnored\nignored\n').status).toBe(0)
    expect(manifestOf(yes)).toMatchObject({ id: 'com.acme.pages', name: 'Acme pages' })
    const flagged = temporary()
    const ran = cli(flagged, [...PROTOCOL, '--package', 'com.flag.names', '--name', 'Flag', '--scheme', 'flag'], 'ignored\n')
    expect(ran.status, ran.out).toBe(0)
    expect(manifestOf(flagged)).toMatchObject({ id: 'com.flag.names', name: 'Flag' })
    expect(ran.out).not.toContain('ignored')
  })

  it('ends with exit 1, nothing written and nothing asked again, on a line that is refused', () => {
    const cwd = temporary()
    const ran = cli(cwd, PROTOCOL, 'BAD\nPiped names\npages\n')
    expect(ran.status).toBe(1)
    expect(ran.out.split('\n').filter((line) => line.startsWith('problem '))).toEqual([`problem package: ${words.initPackageRefused('BAD')}`])
    expect(ran.out.split(PROMPTS[0] as string)).toHaveLength(2)
    expect(ran.out).not.toContain('Display name')
    expect(existsSync(join(cwd, 'pages'))).toBe(false)
  })
})

describe('init with nothing on standard input', () => {
  it('takes every default and prints no question, as it did before it read a pipe', () => {
    const cwd = temporary()
    const ran = cli(cwd, PROTOCOL)
    expect(ran.err).toBe('')
    expect(ran.status).toBe(0)
    expect(ran.out.split('\n')[0]).toBe(words.initWrote('pages', 'protocol', 13))
    expect(ran.out).not.toContain('Package name')
    expect(manifestOf(cwd)).toMatchObject({ id: 'com.acme.pages', name: 'Acme pages', integrations: [{ schemes: ['demo'] }] })
  })
})

describe('init in a script that wrote its answers ahead, without the process', () => {
  const NO_ENV = { PATH: '/nonexistent' }

  /** The command with `scripted` input: `lines` are what it holds, and the input ends after the last. */
  async function scripted (cwd: string, argv: string[], lines: string[]): Promise<{ code: number, out: string[], questions: string[] }> {
    const out: string[] = []
    const questions: string[] = []
    const queue = [...lines]
    const code = await main(argv, { cwd, env: NO_ENV, out: (line) => out.push(line), err: (line) => out.push(line), scripted: true, ask: async (question) => { questions.push(question); return queue.shift() } })
    return { code, out, questions }
  }

  it('is asked once, and ends on the first refusal', async () => {
    const cwd = temporary()
    const ran = await scripted(cwd, PROTOCOL, ['BAD', 'x', 'y'])
    expect(ran.code).toBe(1)
    expect(ran.questions).toEqual([PROMPTS[0]])
    expect(ran.out).toEqual([`problem package: ${words.initPackageRefused('BAD')}`])
  })

  it('takes the default of every question the input ended before, and says nothing of it', async () => {
    const cwd = temporary()
    const ran = await scripted(cwd, PROTOCOL, ['com.short.names'])
    expect(ran.code, ran.out.join('\n')).toBe(0)
    expect(ran.questions).toEqual(PROMPTS)
    expect(ran.out[0]).toBe(words.initWrote('pages', 'protocol', 13))
    expect(manifestOf(cwd)).toMatchObject({ id: 'com.short.names', name: 'Acme pages' })
  })
})

const python = spawnSync('python3', ['--version'], { encoding: 'utf8' }).status === 0

// A terminal needs a pseudo-terminal, which Node cannot open without a native module: Python's standard library can.
const PTY = `
import os, pty, select, signal, sys, time
cwd = sys.argv[1]
pid, fd = pty.fork()
if pid == 0:
    os.chdir(cwd)
    os.execvp(sys.argv[2], sys.argv[2:])
shown = b''
def drain(wait):
    global shown
    ready, _, _ = select.select([fd], [], [], wait)
    if not ready: return True
    try: data = os.read(fd, 65536)
    except OSError: return False
    shown += data
    return bool(data)
drain(1.0)
os.write(fd, b'com.pasted.names\\rPasted names\\rpasted\\r')
end = time.time() + 20
while time.time() < end and drain(0.2): pass
for _ in range(50):
    done, status = os.waitpid(pid, os.WNOHANG)
    if done: break
    time.sleep(0.1)
else:
    os.kill(pid, signal.SIGKILL)
    os.waitpid(pid, 0)
    status = -1
sys.stdout.write(shown.decode(errors='replace'))
sys.exit(0 if status == 0 else 3)
`

describe.skipIf(!python || process.platform === 'win32')('init at a terminal with several lines pasted in one write', () => {
  it('takes each line for the next question and finishes, where it used to wait for a line it already had', () => {
    const cwd = temporary()
    const ran = spawnSync('python3', ['-I', '-c', PTY, cwd, process.execPath, '--no-experimental-transform-types', CLI, 'init', 'pages', '--template', 'protocol'], {
      encoding: 'utf8',
      env: { ...process.env, NODE_OPTIONS: '' },
      timeout: 60_000
    })
    expect(ran.status, ran.stdout).toBe(0)
    expect(manifestOf(cwd)).toMatchObject({ id: 'com.pasted.names', name: 'Pasted names', integrations: [{ schemes: ['pasted'] }] })
    expect(ran.stdout).toContain(words.initWrote('pages', 'protocol', 13))
  })
})
