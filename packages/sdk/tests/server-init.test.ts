// `init` in a project that is a server with its own web pages: what it takes, what it writes and says, and what it does not take.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { main } from '../src/main.ts'
import type { Io } from '../src/main.ts'
import * as words from '../src/words.ts'
import { writeFiles } from './bundle-fixtures.ts'
import { PACKAGE, serverProject, withRunner } from './server-support.ts'

async function init (cwd: string, argv: string[] = [], answers?: string[]): Promise<{ code: number, out: string, err: string, questions: string[] }> {
  const out: string[] = []
  const err: string[] = []
  const questions: string[] = []
  const queue = [...(answers ?? [])]
  const io: Io = { cwd, env: { PATH: '/nonexistent' }, out: (line) => out.push(line), err: (line) => err.push(line) }
  if (answers !== undefined) {
    io.scripted = true
    io.ask = async (question) => { questions.push(question); return queue.shift() }
  }
  const code = await main(['init', ...argv], io)
  return { code, out: out.join('\n'), err: err.join('\n'), questions }
}

const written = (dir: string): Record<string, unknown> => JSON.parse(readFileSync(join(dir, 'orivon.json'), 'utf8')) as Record<string, unknown>

describe('init in a server project', () => {
  it('writes the server block, asks to connect, ignores its folders and says what it found', async () => {
    const dir = serverProject({ '.gitignore': 'node_modules/\n' })
    const ran = await init(dir)
    expect(ran.code).toBe(0)
    expect(written(dir)['server']).toEqual({ run: 'bin/server.js', with: 'bare', port: 8123, files: ['web/assets'] })
    expect(written(dir)['capabilities']).toEqual({ net: { tcp: { connect: ['*:*'] } } })
    expect(ran.out).toContain(words.initServerFound('bin/server.js', 'bare'))
    expect(ran.out).toContain(words.initServerPort(8123, words.initServerFromReadme))
    expect(ran.out).toContain(words.initServerFiles(['web/assets']))
    expect(ran.out).toContain(words.serverNoRunner('bare'))
    expect(ran.out).toContain('npm install -D orivon-bare-wasm')
    expect(readFileSync(join(dir, '.gitignore'), 'utf8')).toContain('dist-orivon/')
    expect(existsSync(join(dir, 'index.html'))).toBe(false)
  })

  it('names the installed plugin and asks for no other', async () => {
    const ran = await init(withRunner(serverProject()))
    expect(ran.out).toContain('plugins: orivon-bare-wasm 1.0.0')
    expect(ran.out).not.toContain('npm install -D')
  })

  it('takes --port over the guess, and asks at a terminal with the guess', async () => {
    const flagged = serverProject()
    await init(flagged, ['--port', '9000'])
    expect(written(flagged)['server']).toMatchObject({ port: 9000 })
    const asked = serverProject()
    const ran = await init(asked, [], [''])
    expect(ran.questions.join(' ')).toContain('8123')
    expect(written(asked)['server']).toMatchObject({ port: 8123 })
  })

  it('moves where start serves when the server holds that port', async () => {
    const dir = serverProject()
    await init(dir, ['--port', '4780'])
    expect(written(dir)['port']).toBe(4782)
  })

  it('exits 2 and names --port with no guess and no terminal, and writes nothing', async () => {
    const dir = serverProject({ 'README.md': 'none' })
    const ran = await init(dir)
    expect(ran.code).toBe(2)
    expect(ran.err).toContain('--port')
    expect(existsSync(join(dir, 'orivon.json'))).toBe(false)
  })

  it('refuses a port out of range, and --framework', async () => {
    expect((await init(serverProject(), ['--port', '80'])).code).toBe(2)
    const dir = serverProject()
    expect((await init(dir, ['--framework', 'react'])).code).toBe(2)
    expect(existsSync(join(dir, 'orivon.json'))).toBe(false)
  })

  it('says which plugin makes a server run with node a site', async () => {
    const dir = serverProject({ 'package.json': JSON.stringify({ ...PACKAGE, scripts: { start: 'node bin/server.js' } }) })
    const ran = await init(dir)
    expect(ran.code).toBe(1)
    expect(ran.out).toContain('npm install orivon-node-wasm')
    expect(existsSync(join(dir, 'orivon.json'))).toBe(false)
  })

  it.each([
    ['pages of its own', { 'public/index.html': '<p></p>' }],
    ['a build script', { 'package.json': JSON.stringify({ ...PACKAGE, scripts: { ...PACKAGE.scripts, build: 'x' } }) }],
    ['a framework', { 'package.json': JSON.stringify({ ...PACKAGE, dependencies: { vite: '1' } }) }]
  ])('leaves a project with %s to what init does with it', async (_name, files) => {
    const dir = writeFiles(serverProject(), files)
    await init(dir, ['--yes'])
    expect(existsSync(join(dir, 'orivon.json')) ? written(dir)['server'] : undefined).toBeUndefined()
  })
})
