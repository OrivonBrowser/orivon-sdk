// The update check: who asks, where the answer is kept, how the registry is read (a server on loopback stands for it, so no
// test reaches npm), when it is asked again, and what the line says to run for each way the package can be installed.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { IncomingMessage, Server, ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { CHECK_INTERVAL_MS, OPT_OUT, PACKAGE, asks, cacheFile, latestOnNpm, updateCheck, updateHow, updateNotice } from '../src/update-check.ts'
import type { NoticeInput } from '../src/update-check.ts'
import { SDK_PUBLISHED } from '../src/version.ts'
import * as words from '../src/words.ts'

const made: string[] = []
const servers: Server[] = []
const temp = (): string => {
  const dir = mkdtempSync(join(tmpdir(), 'orivon-sdk-update-'))
  made.push(dir)
  return dir
}
afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true })
  for (const server of servers.splice(0)) {
    server.closeAllConnections()
    server.close()
  }
})

describe('asks', () => {
  it('asks for a published package with a person at the terminal, and only then', () => {
    expect(asks(true, true, {})).toBe(true)
    expect(asks(false, true, {})).toBe(false)
    expect(asks(true, false, {})).toBe(false)
  })

  it('does not ask in CI, unless CI says false', () => {
    for (const ci of ['true', '1', 'github']) expect(asks(true, true, { CI: ci }), ci).toBe(false)
    for (const ci of ['', 'false', '0']) expect(asks(true, true, { CI: ci }), ci).toBe(true)
  })

  it('does not ask when a variable that turns it off is set to anything but the empty text', () => {
    expect(OPT_OUT).toEqual(['ORIVON_SDK_NO_UPDATE_CHECK', 'NO_UPDATE_NOTIFIER'])
    for (const name of OPT_OUT) {
      expect(asks(true, true, { [name]: '1' }), name).toBe(false)
      expect(asks(true, true, { [name]: '0' }), name).toBe(false)
      expect(asks(true, true, { [name]: '' }), name).toBe(true)
    }
  })
})

describe('updateCheck', () => {
  it('never asks from this clone, whose package.json is private: a clone is updated with git', () => {
    expect(SDK_PUBLISHED).toBe(false)
    expect(updateCheck({}, true, import.meta.filename)).toBeUndefined()
  })
})

describe('cacheFile', () => {
  it('is in the user\'s cache folder of each system', () => {
    expect(cacheFile({}, 'linux', '/home/a')).toBe(join('/home/a', '.cache', 'orivon-sdk', 'update-check.json'))
    expect(cacheFile({ XDG_CACHE_HOME: '/var/cache/a' }, 'linux', '/home/a')).toBe(join('/var/cache/a', 'orivon-sdk', 'update-check.json'))
    expect(cacheFile({}, 'darwin', '/Users/a')).toBe(join('/Users/a', 'Library', 'Caches', 'orivon-sdk', 'update-check.json'))
    expect(cacheFile({ LOCALAPPDATA: '/local' }, 'win32', '/users/a')).toBe(join('/local', 'orivon-sdk', 'update-check.json'))
    expect(cacheFile({}, 'win32', '/users/a')).toBe(join('/users/a', 'AppData', 'Local', 'orivon-sdk', 'update-check.json'))
  })

  it('ignores a cache folder variable that is no absolute path', () => {
    expect(cacheFile({ XDG_CACHE_HOME: 'relative' }, 'linux', '/home/a')).toBe(join('/home/a', '.cache', 'orivon-sdk', 'update-check.json'))
    expect(cacheFile({ XDG_CACHE_HOME: '' }, 'linux', '/home/a')).toBe(join('/home/a', '.cache', 'orivon-sdk', 'update-check.json'))
  })
})

/** A registry on loopback that answers every request with `answer`, and the requests it was sent. */
async function registry (answer: (req: IncomingMessage, res: ServerResponse) => void): Promise<{ url: string, asked: IncomingMessage[] }> {
  const asked: IncomingMessage[] = []
  const server = createServer((req, res) => {
    asked.push(req)
    answer(req, res)
  })
  servers.push(server)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  return { url: `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`, asked }
}

const json = (status: number, body: string) => (_req: IncomingMessage, res: ServerResponse): void => {
  res.writeHead(status, { 'content-type': 'application/json' }).end(body)
}

describe('latestOnNpm', () => {
  it('reads the latest dist-tag of orivon-sdk, the package a developer installs, asking for JSON', async () => {
    expect(PACKAGE).toBe('orivon-sdk')
    const { url, asked } = await registry(json(200, '{"latest":"0.4.1","next":"0.5.0-beta.1"}'))
    expect(await latestOnNpm(PACKAGE, url)).toBe('0.4.1')
    expect(asked.map((req) => [req.method, req.url, req.headers.accept])).toEqual([['GET', '/-/package/orivon-sdk/dist-tags', 'application/json']])
  })

  it('gives nothing for a package the registry does not have, a body that is no JSON, and a body with no latest', async () => {
    for (const [status, body] of [[404, '{"error":"Not found"}'], [200, 'not json'], [200, '{"next":"1.0.0"}'], [200, '["1.0.0"]'], [500, '']] as const) {
      const { url } = await registry(json(status, body))
      expect(await latestOnNpm(PACKAGE, url), `${String(status)} ${body}`).toBeUndefined()
    }
  })

  it('gives nothing for a latest that is no plain version, so nothing the registry sends reaches the terminal as it is', async () => {
    for (const latest of ['\u001b[31m9.9.9', '9.9.9\u001b]8;;x\u0007', 'v1.0.0', '1.0', '1.0.0+\n', 'latest', '1.0.0 ']) {
      const { url } = await registry(json(200, JSON.stringify({ latest })))
      expect(await latestOnNpm(PACKAGE, url), JSON.stringify(latest)).toBeUndefined()
    }
  })

  it('gives nothing, without waiting longer, when the registry is slow or not there', async () => {
    const { url } = await registry(() => { /* never answers */ })
    const started = Date.now()
    expect(await latestOnNpm(PACKAGE, url, 100)).toBeUndefined()
    expect(Date.now() - started).toBeLessThan(2000)
    const closed = await registry(json(200, '{}'))
    servers.splice(0).forEach((server) => { server.closeAllConnections(); server.close() })
    expect(await latestOnNpm(PACKAGE, closed.url, 1000)).toBeUndefined()
  })
})

const NOW = Date.UTC(2026, 11, 21, 12)

/** The input of `updateNotice` over a cache file in a new folder, with a registry that answers `latest` and counts the times it is asked. */
function input (latest: string | undefined, current = '0.1.0'): NoticeInput & { asked: () => number } {
  let times = 0
  return {
    current,
    file: join(temp(), 'cache', 'update-check.json'),
    now: NOW,
    lookup: () => { times += 1; return Promise.resolve(latest) },
    how: () => words.updateByRunning('npm install --global orivon-sdk@latest'),
    asked: () => times
  }
}

const kept = (file: string): unknown => JSON.parse(readFileSync(file, 'utf8'))
const keep = (file: string, value: unknown): void => {
  mkdirSync(join(file, '..'), { recursive: true })
  writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value))
}

describe('updateNotice', () => {
  it('asks the registry when nothing is kept, keeps its answer and says what to run when it is newer', async () => {
    const given = input('0.2.0')
    expect(await updateNotice(given)).toBe('orivon-sdk 0.2.0 is on npm and this is 0.1.0: run npm install --global orivon-sdk@latest to update')
    expect(given.asked()).toBe(1)
    expect(kept(given.file)).toEqual({ checkedAt: NOW, latest: '0.2.0' })
  })

  it('says nothing for the version running, an older one, or a prerelease older than the one running', async () => {
    for (const [latest, current] of [['0.1.0', '0.1.0'], ['0.0.9', '0.1.0'], ['0.2.0-beta.1', '0.2.0'], ['0.1.0', '0.2.0-beta.1']] as const) {
      expect(await updateNotice(input(latest, current)), `${latest} over ${current}`).toBeUndefined()
    }
    expect(await updateNotice(input('0.2.0', '0.2.0-beta.1'))).toBe(words.updateAvailable('0.2.0', '0.2.0-beta.1', words.updateByRunning('npm install --global orivon-sdk@latest')))
  })

  it('does not ask again within a day, and does once the day is over or the clock went back', async () => {
    for (const [age, asked] of [[0, 0], [CHECK_INTERVAL_MS - 1, 0], [CHECK_INTERVAL_MS, 1], [3 * CHECK_INTERVAL_MS, 1], [-1000, 1]] as const) {
      const given = input('0.3.0')
      keep(given.file, { checkedAt: NOW - age, latest: '0.2.0' })
      const line = await updateNotice(given)
      expect(given.asked(), String(age)).toBe(asked)
      expect(line, String(age)).toContain(`orivon-sdk ${asked === 1 ? '0.3.0' : '0.2.0'} is on npm`)
    }
  })

  it('keeps the version known before when the registry gives nothing, and waits a day before it asks again', async () => {
    const given = input(undefined)
    keep(given.file, { checkedAt: NOW - CHECK_INTERVAL_MS, latest: '0.2.0' })
    expect(await updateNotice(given)).toContain('orivon-sdk 0.2.0 is on npm')
    expect(kept(given.file)).toEqual({ checkedAt: NOW, latest: '0.2.0' })
    const nothing = input(undefined)
    expect(await updateNotice(nothing)).toBeUndefined()
    expect(kept(nothing.file)).toEqual({ checkedAt: NOW })
  })

  it('asks again over a kept file that is not its own, and never prints a kept version that is no plain version', async () => {
    for (const value of ['not json', '[]', { latest: '9.0.0' }, { checkedAt: 'yesterday', latest: '9.0.0' }]) {
      const given = input(undefined)
      keep(given.file, value)
      expect(await updateNotice(given), JSON.stringify(value)).toBeUndefined()
      expect(given.asked(), JSON.stringify(value)).toBe(1)
    }
    const given = input(undefined)
    keep(given.file, { checkedAt: NOW, latest: '\u001b[2J9.0.0' })
    expect(await updateNotice(given)).toBeUndefined()
  })

  it('works out what to run only when there is something newer', async () => {
    let worked = 0
    const given = { ...input('0.1.0'), how: () => { worked += 1; return '' } }
    await updateNotice(given)
    expect(worked).toBe(0)
  })

  it('still says what it found when the cache cannot be written', async () => {
    const given = input('0.2.0')
    const blocker = join(temp(), 'file')
    writeFileSync(blocker, '')
    expect(await updateNotice({ ...given, file: join(blocker, 'update-check.json') })).toContain('orivon-sdk 0.2.0 is on npm')
  })
})

const LATEST = `${PACKAGE}@latest`
/** The file that runs: `orivon-sdk` loads the command line of `orivon-cli`, its dependency. */
const MODULE = join('orivon-cli', 'dist', 'src', 'cli.js')

/** A folder at `path` under a new one, holding `files`; the path of the running module inside its `node_modules`. */
function installed (path: readonly string[], files: Readonly<Record<string, string>> = {}): string {
  const folder = join(temp(), ...path)
  mkdirSync(folder, { recursive: true })
  for (const [name, text] of Object.entries(files)) writeFileSync(join(folder, name), text)
  return join(folder, 'node_modules', MODULE)
}

describe('updateHow', () => {
  it('installs globally with npm when the folder above node_modules is no project', () => {
    expect(updateHow(installed(['usr', 'lib']))).toBe(words.updateByRunning(`npm install --global ${LATEST}`))
    const nested = join(temp(), 'usr', 'lib', 'node_modules', PACKAGE, 'node_modules', MODULE)
    expect(updateHow(nested)).toBe(words.updateByRunning(`npm install --global ${LATEST}`))
    expect(updateHow(join(temp(), 'sdk', 'dist', 'src', 'cli.js'))).toBe(words.updateByRunning(`npm install --global ${LATEST}`))
  })

  it('names npx with @latest for a run from npx\'s cache, which holds a package.json of its own', () => {
    expect(updateHow(installed(['.npm', '_npx', '3f2a'], { 'package.json': '{}' }))).toBe(words.updateByNpx(LATEST))
  })

  it('uses the global command of pnpm, Bun or Yarn in their global folders', () => {
    expect(updateHow(installed(['.local', 'share', 'pnpm', 'global', '5'], { 'package.json': '{}' }))).toBe(words.updateByRunning(`pnpm add --global ${LATEST}`))
    expect(updateHow(installed(['.bun', 'install', 'global'], { 'package.json': '{}' }))).toBe(words.updateByRunning(`bun add --global ${LATEST}`))
    expect(updateHow(installed(['.config', 'yarn', 'global'], { 'package.json': '{}' }))).toBe(words.updateByRunning(`yarn global add ${LATEST}`))
    expect(updateHow('C:\\Users\\a\\AppData\\Local\\Yarn\\Data\\global\\node_modules\\orivon-cli\\dist\\src\\cli.js')).toBe(words.updateByRunning(`yarn global add ${LATEST}`))
  })

  it('updates a project\'s dependency with the manager the project shows, as the pages install it: npm install orivon-sdk', () => {
    expect(updateHow(installed(['app'], { 'package.json': JSON.stringify({ dependencies: { [PACKAGE]: '^0.1.0' } }) }))).toBe(words.updateByRunning(`npm install ${LATEST}`))
    expect(updateHow(installed(['app'], { 'package.json': JSON.stringify({ packageManager: 'yarn@4.5.0' }) }))).toBe(words.updateByRunning(`yarn add ${LATEST}`))
  })

  it('keeps it a development dependency, with each manager\'s flag, when the project lists it in devDependencies', () => {
    const pkg = JSON.stringify({ devDependencies: { [PACKAGE]: '^0.1.0' } })
    expect(updateHow(installed(['app'], { 'package.json': pkg }))).toBe(words.updateByRunning(`npm install --save-dev ${LATEST}`))
    expect(updateHow(installed(['app'], { 'package.json': pkg, 'pnpm-lock.yaml': '' }))).toBe(words.updateByRunning(`pnpm add --save-dev ${LATEST}`))
    expect(updateHow(installed(['app'], { 'package.json': pkg, 'bun.lock': '' }))).toBe(words.updateByRunning(`bun add --dev ${LATEST}`))
    expect(updateHow(installed(['app'], { 'package.json': JSON.stringify({ packageManager: 'yarn@4.5.0', devDependencies: { [PACKAGE]: '^0.1.0' } }) }))).toBe(words.updateByRunning(`yarn add --dev ${LATEST}`))
  })

  it('takes the project above the first node_modules, as pnpm\'s own folders nest a second', () => {
    const project = join(temp(), 'app')
    mkdirSync(project)
    writeFileSync(join(project, 'package.json'), '{}')
    writeFileSync(join(project, 'pnpm-lock.yaml'), '')
    const real = join(project, 'node_modules', '.pnpm', 'orivon-cli@0.1.0', 'node_modules', MODULE)
    expect(updateHow(real)).toBe(words.updateByRunning(`pnpm add ${LATEST}`))
  })
})
