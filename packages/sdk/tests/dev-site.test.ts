// `dev` in a project with a build and a `dev` section: the order in which it checks and starts, what it prints, what the proxy
// in front of the dev server answers, a dev server that is already running, and what stops it before anything is started.
import { existsSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { request } from 'node:http'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS } from '../src/project.ts'
import * as words from '../src/words.ts'
import { run } from './bundle-support.ts'
import { DEV_PAGE_TEXT, ENV, fakeCommand, fakeProject, handClock, hasIpv6Loopback, holdPort, serve, siteProject, spyingSpawn, start, unusedPort } from './dev-site-support.ts'

const IPV6 = await hasIpv6Loopback()
const DOCUMENT = { 'sec-fetch-dest': 'document', accept: 'text/html,application/xhtml+xml,*/*;q=0.8' }

/** One GET to the proxy as a browser sends it, the whole answer read. */
function get (port: number, path: string, headers: Record<string, string> = DOCUMENT): Promise<{ status: number, text: string }> {
  return new Promise((resolve, reject) => {
    const sent = request({ host: '127.0.0.1', port, path, headers, agent: false }, (reply) => {
      const chunks: Buffer[] = []
      reply.on('data', (chunk: Buffer) => chunks.push(chunk))
      reply.on('end', () => { resolve({ status: reply.statusCode ?? 0, text: Buffer.concat(chunks).toString('utf8') }) })
      reply.on('error', reject)
    })
    sent.on('error', reject)
    sent.end()
  })
}

const openLine = (line: string): boolean => line.startsWith('Web3site ready')
const URL_OF = (port: number): string => `http://localhost:${String(port)}`

describe('dev in a project with a build and a dev section: starting', () => {
  it('starts the dev server as build starts its command, waits for it, and says where it answers and what to open', async () => {
    const dev = await unusedPort()
    const root = fakeProject(dev, '--record record.json')
    const started = await start(root)
    await started.line(openLine)
    expect(started.out).toEqual([
      words.devStarting(`node fake-dev.mjs --port ${String(dev)} --record record.json`),
      ...words.startOwnCommand('site'),
      words.devAnswersAt(URL_OF(dev)),
      words.startReady(`http://127.0.0.1:${String(started.port)}`),
      words.devStops(true)
    ])
    const record = JSON.parse(readFileSync(join(root, 'record.json'), 'utf8')) as { cwd: string, path: string, stdinEnded: boolean }
    expect(realpathSync(record.cwd)).toBe(realpathSync(root))
    expect(record.path.startsWith(`${join(root, 'node_modules', '.bin')}${process.platform === 'win32' ? ';' : ':'}`)).toBe(true)
    expect(record.stdinEnded).toBe(true)
    expect(started.err).toEqual([])
    expect(await started.stop()).toBe(0)
  })

  it('passes the dev server\'s own output through as it comes, in the file it was given', async () => {
    const dev = await unusedPort()
    const started = await start(fakeProject(dev))
    await started.line(openLine)
    expect(started.output()).toContain(`fake dev server listening on ${String(dev)}`)
    expect(started.output()).toContain('fake dev server error line')
    expect(started.out.join('\n')).not.toContain('fake dev server')
    await started.stop()
  })

  it('answers the page fitted to Orivon\'s policy, and the manifest from the project\'s file as it is at each request', async () => {
    const dev = await unusedPort()
    const root = fakeProject(dev)
    const started = await start(root)
    await started.line(openLine)
    const port = started.port as number
    const page = await get(port, '/')
    expect(page.status).toBe(200)
    expect(page.text).not.toContain('textContent = "from the dev server"')
    expect(page.text).toMatch(/<script src="\.\/inline\.[0-9a-f]+\.js">/)
    const first = await get(port, '/.well-known/orivon.json')
    expect(first.status).toBe(200)
    expect(first.text).toContain('"name": "Built site"')
    expect(first.text).not.toContain('$schema')
    writeFileSync(join(root, 'orivon.json'), readFileSync(join(root, 'orivon.json'), 'utf8').replace('Built site', 'Renamed site'))
    expect((await get(port, '/.well-known/orivon.json')).text).toContain('"name": "Renamed site"')
    await started.stop()
  })

  it.skipIf(!IPV6)('reaches a dev server that listens on ::1 only through a dev.url on localhost (skipped where this computer has no ::1)', async () => {
    const dev = await unusedPort()
    const started = await start(fakeProject(dev, '--host ::1'))
    await started.line(openLine)
    expect(started.out).toContain(words.devAnswersAt(URL_OF(dev)))
    expect((await get(started.port as number, '/')).status).toBe(200)
    await started.stop()
  })

  it('listens on the port dev.port names, and on 4780 when it names none', async () => {
    const dev = await unusedPort()
    const proxy = await unusedPort()
    const started = await start(siteProject({ command: `node fake-dev.mjs --port ${String(dev)}`, url: URL_OF(dev), port: proxy }), [], {}, { projectPort: true })
    await started.line(openLine)
    expect(started.port).toBe(proxy)
    expect(started.out.at(-2)).toBe(words.startReady(`http://127.0.0.1:${String(proxy)}`))
    await started.stop()
    expect(DEFAULT_SETTINGS.port).toBe(4780)
  })
})

describe('dev --no-run: a dev server somebody else started', () => {
  it('tells in its output, once, that the dev server does not answer, as the proxy does, and answers the page with a 502 that says so', async () => {
    const dev = await unusedPort()
    const server = await serve(dev)
    const started = await start(fakeProject(dev), ['--no-run'])
    await started.line(openLine)
    await server.close()
    const down = await get(started.port as number, '/')
    expect(down.status).toBe(502)
    expect(down.text).toBe(words.devProxyUnreached(`localhost:${String(dev)}`, 'ECONNREFUSED'))
    expect(started.out.filter((line) => line === words.devProxyUnreached(`localhost:${String(dev)}`, 'ECONNREFUSED'))).toHaveLength(1)
    await started.stop()
  })

  it('does not start dev.command, waits for the address in the same way, and says that Ctrl+C leaves the dev server running', async () => {
    const dev = await unusedPort()
    await serve(dev)
    const spawned = spyingSpawn()
    const started = await start(fakeProject(dev, '--exit-code 9'), ['--no-run'], { spawn: spawned.spawn })
    await started.line(openLine)
    expect(started.out).toEqual([words.devAnswersAt(URL_OF(dev)), words.startReady(`http://127.0.0.1:${String(started.port)}`), words.devStops(false)])
    expect(spawned.calls).toEqual([])
    expect((await get(started.port as number, '/')).status).toBe(200)
    expect(await started.stop()).toBe(0)
  })

  it('says once, after ten seconds of the clock, where it waits and that dev.url names that address, and goes on when the server starts', async () => {
    const dev = await unusedPort()
    const clock = handClock()
    const started = await start(fakeProject(dev), ['--no-run'], { clock })
    await clock.armed()
    expect(clock.asked).toEqual([10000])
    expect(started.out).toEqual([])
    clock.fire()
    await started.line((line) => line === words.devWaiting(URL_OF(dev)))
    expect(started.out).toEqual([words.devWaiting(URL_OF(dev))])
    await serve(dev)
    await started.line(openLine)
    expect(started.out).toEqual([words.devWaiting(URL_OF(dev)), words.devAnswersAt(URL_OF(dev)), words.startReady(`http://127.0.0.1:${String(started.port)}`), words.devStops(false)])
    clock.fire()
    expect(started.out).toHaveLength(4)
    expect(await started.stop()).toBe(0)
  })

  it('says nothing about waiting when the address answers before ten seconds have passed', async () => {
    const dev = await unusedPort()
    await serve(dev)
    const clock = handClock()
    const started = await start(fakeProject(dev), ['--no-run'], { clock })
    await started.line(openLine)
    clock.fire()
    expect(started.out.some((line) => line.startsWith('Still waiting'))).toBe(false)
    await started.stop()
  })
})

describe('dev in a project with a build: something already answers at dev.url', () => {
  it('names the address and what to do, starts nothing and listens on nothing, when another program is already there', async () => {
    const dev = await unusedPort()
    const other = await serve(dev)
    const spawned = spyingSpawn()
    const root = fakeProject(dev, '--record record.json')
    const started = await start(root, [], { spawn: spawned.spawn })
    expect(await started.done).toBe(1)
    expect(started.out).toEqual([`problem orivon.json: ${words.devAddressTaken(URL_OF(dev))}`])
    expect(started.err).toEqual([])
    expect(started.port).toBeUndefined()
    expect(spawned.calls).toEqual([])
    expect(existsSync(join(root, 'record.json'))).toBe(false)
    await other.close()
  })

  it('says to stop it, or to use --no-run when it is the project\'s own dev server, and names the address as written', () => {
    const said = words.devAddressTaken('http://localhost:5173')
    expect(said).toContain('http://localhost:5173')
    expect(said).toContain('--no-run')
    expect(said).toContain('stop')
  })

  it.skipIf(!IPV6)('takes a program on ::1 for an answer at a dev.url on localhost, as the wait does (skipped where this computer has no ::1)', async () => {
    const dev = await unusedPort()
    await serve(dev, '::1')
    const spawned = spyingSpawn()
    const started = await start(fakeProject(dev), [], { spawn: spawned.spawn })
    expect(await started.done).toBe(1)
    expect(started.out).toEqual([`problem orivon.json: ${words.devAddressTaken(URL_OF(dev))}`])
    expect(spawned.calls).toEqual([])
  })

  it('does not look for an answer with --no-run: the dev server is expected there, and the command goes on', async () => {
    const dev = await unusedPort()
    await serve(dev)
    const started = await start(fakeProject(dev), ['--no-run'])
    await started.line(openLine)
    expect(started.out).toEqual([words.devAnswersAt(URL_OF(dev)), words.startReady(`http://127.0.0.1:${String(started.port)}`), words.devStops(false)])
    expect(await started.stop()).toBe(0)
  })

  it('starts the dev server when nothing answers there, and the port it names is free again once the command has ended', async () => {
    const dev = await unusedPort()
    const first = await start(fakeProject(dev))
    await first.line(openLine)
    expect(await first.stop()).toBe(0)
    const second = await start(fakeProject(dev))
    await second.line(openLine)
    expect(second.out[0]).toBe(words.devStarting(fakeCommand(dev)))
    expect(await second.stop()).toBe(0)
  })
})

describe('dev in a project with a build: what stops it before anything is started', () => {
  it('names an orivon.json that is not JSON, and listens on nothing and starts nothing', async () => {
    const dev = await unusedPort()
    const root = fakeProject(dev)
    const spawned = spyingSpawn()
    writeFileSync(join(root, 'orivon.json'), '{')
    const started = await start(root, [], { spawn: spawned.spawn })
    expect(await started.done).toBe(1)
    expect(started.port).toBeUndefined()
    expect(started.out).toHaveLength(1)
    expect(started.out[0]).toMatch(/^problem orivon\.json: /)
    expect(spawned.calls).toEqual([])
  })

  it('names a manifest the browser would refuse, from orivon.json, and never starts the dev command', async () => {
    const dev = await unusedPort()
    const root = fakeProject(dev)
    const spawned = spyingSpawn()
    writeFileSync(join(root, 'orivon.json'), JSON.stringify({ build: { command: 'x', output: 'build' }, version: 'one', start: { command: `node fake-dev.mjs --port ${String(dev)}`, url: URL_OF(dev) } }))
    const started = await start(root, [], { spawn: spawned.spawn })
    expect(await started.done).toBe(1)
    expect(started.out).toEqual([`problem orivon.json: ${words.versionNotSemver('one')}`])
    expect(spawned.calls).toEqual([])
  })

  it('names a proxy port that is in use, takes no other, and never starts the dev command', async () => {
    const taken = await holdPort()
    const dev = await unusedPort()
    const spawned = spyingSpawn()
    const started = await start(fakeProject(dev), [], { port: taken, spawn: spawned.spawn })
    expect(await started.done).toBe(1)
    expect(started.out).toEqual([`problem orivon.json: ${words.devPortInUse(taken)}`])
    expect(spawned.calls).toEqual([])
  })

  it('names the two keys to add to a project with a build and no dev section, writes nothing and exits 1', async () => {
    const root = siteProject(undefined)
    const ran = await run(root, ENV, 'dev')
    expect(ran).toEqual({ code: 1, out: [`problem orivon.json: ${words.devNoDevSection}`], err: [] })
    expect(words.devNoDevSection).toContain('start.command')
    expect(words.devNoDevSection).toContain('start.url')
    expect(words.devNoDevSection).toContain('orivon-sdk init')
    expect(words.devNoDevSection).toContain('orivon-sdk preview')
    expect(existsSync(join(root, 'dist'))).toBe(false)
  })

  it('does the same for a project with a build and no dev section whatever flag it is given', async () => {
    const root = siteProject(undefined)
    for (const flag of ['--no-watch', '--no-run']) expect((await run(root, ENV, 'dev', flag)).out, flag).toEqual([`problem orivon.json: ${words.devNoDevSection}`])
  })

  it('refuses the two switches of the folder flow, and --no-run in a project with no build, as a wrong command line', async () => {
    const dev = await unusedPort()
    const root = fakeProject(dev)
    for (const flag of ['--no-watch', '--recipe']) expect(await run(root, ENV, 'dev', flag), flag).toEqual({ code: 2, out: [], err: [words.usageError(words.devFlagWithBuild(flag))] })
    const plain = siteProject(undefined)
    writeFileSync(join(plain, 'orivon.json'), JSON.stringify({ site: 'site' }))
    expect(await run(plain, ENV, 'dev', '--no-run')).toEqual({ code: 2, out: [], err: [words.usageError(words.devFlagNeedsBuild('--no-run'))] })
  })
})
