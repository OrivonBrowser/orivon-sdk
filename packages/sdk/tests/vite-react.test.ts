// The React project of the documentation's first example (a component that imports `node:http` and `node:fs/promises`), built
// and started through its own Vite with the real shim. It runs where the environment names a shim that is built
// (`ORIVON_SHIM_ROOT`) and a `node_modules` that holds React and Vite (`ORIVON_SDK_FIXTURE_MODULES`), and is skipped elsewhere.
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { shimModules } from '../src/adapters/shim-modules.ts'
import { builtShim, fixtureModules, reactCopy, withNodeEnv } from './adapter-support.ts'
import { run } from './bundle-support.ts'
import { start } from './dev-site-support.ts'
import { FIXTURES } from './support.ts'

const shim = builtShim()
const modules = fixtureModules()
const missing = [shim === undefined ? 'no built shim: set ORIVON_SHIM_ROOT' : '', modules === undefined ? 'no React and Vite: set ORIVON_SDK_FIXTURE_MODULES' : ''].filter((why) => why !== '').join('; ')

const CONFIG = "import { defineConfig } from 'vite'\nimport react from '@vitejs/plugin-react'\n\nexport default defineConfig({ plugins: [react()] })\n"
const FS_ROW = /^ {2}fs +keep files in a private folder +src\/App\.tsx:3$/
const LISTEN_ROW = /^ {2}net\.tcp\.listen\.local 8080 +accept connections on this device +src\/App\.tsx:14$/
const STAND_INS = ['__vite-browser-external', 'browser-external:', 'externalized for browser compatibility']
// Text only React's development build holds, and the one the production build writes in its place.
const DEVELOPMENT_MARKERS = ['Download the React DevTools', 'react_stack_bottom_frame']
const PRODUCTION_MARKER = 'Minified React error'

function reactProject (): string {
  const root = reactCopy(`${FIXTURES}detect/react-notes`, modules as string)
  writeFileSync(join(root, 'orivon.json'), '{ "framework": "react" }\n')
  writeFileSync(join(root, 'vite.config.ts'), CONFIG)
  return root
}

const hashOf = (out: readonly string[]): string | undefined => out.map((line) => /sha256:[0-9a-f]{64}/.exec(line)?.[0]).find((found) => found !== undefined)
const filesOf = (folder: string): string[] => readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter((name) => name.endsWith('.js')).map((name) => join(folder, name))

describe.skipIf(missing !== '')(`a React project on Vite with the real shim (${missing === '' ? 'found' : missing})`, () => {
  const env = { PATH: dirname(process.execPath), ORIVON_SHIM_ROOT: shim as string }

  it('builds with the shim in place of every built-in, declares what the page\'s Permissions block says, and gives one site for two builds, a production build under a test runner\'s NODE_ENV', async () => {
    const root = reactProject()
    const built = await withNodeEnv('test', () => run(root, env, 'build'))
    expect(built.err).toEqual([])
    expect(built.code).toBe(0)
    expect(built.out.slice(0, 3)).toEqual(['Permissions', expect.stringMatching(FS_ROW), expect.stringMatching(LISTEN_ROW)])
    const code = filesOf(join(root, 'dist')).map((file) => readFileSync(file, 'utf8')).join('\n')
    for (const standIn of STAND_INS) expect(code, standIn).not.toContain(standIn)
    for (const marker of DEVELOPMENT_MARKERS) expect(code, marker).not.toContain(marker)
    expect(code).toContain(PRODUCTION_MARKER)
    expect(code).not.toMatch(/\brequire\(["'](?:node:)?(?:fs|http|events|path)/)
    // The shim's own licence line, read from its files: a minified build drops it, and the plugin puts it back once in each file.
    const own = shimModules(shim as string).noticesOf(readdirSync(join(shim as string, 'dist/chunks')).map((name) => join(shim as string, 'dist/chunks', name))).filter((notice) => notice.includes('@orivon/shim'))
    expect(own).toHaveLength(1)
    for (const file of filesOf(join(root, 'dist/assets'))) expect(readFileSync(file, 'utf8').split(own[0] as string), file).toHaveLength(2)
    const manifest = JSON.parse(readFileSync(join(root, 'dist/.well-known/orivon.json'), 'utf8')) as Record<string, unknown>
    expect(manifest).toMatchObject({ capabilities: { fs: expect.anything(), net: { tcp: { listen: { local: ['8080'] } } } } })
    expect(existsSync(join(root, 'dist/index.html'))).toBe(true)

    const again = await withNodeEnv(undefined, () => run(root, env, 'build'))
    expect(again.code).toBe(0)
    expect(hashOf(built.out)).toBeDefined()
    expect(hashOf(again.out)).toBe(hashOf(built.out))
  }, 120_000)

  it('starts: the ready line, the manifest at /.well-known/orivon.json, the shim behind each built-in, and an edit that adds a listen declared and said', async () => {
    const root = reactProject()
    const run = await start(root, [], { quietMs: 50 }, { env })
    const ready = await run.line((line) => line.startsWith('Web3site ready'))
    expect(ready).toBe(`Web3site ready: open http://127.0.0.1:${String(run.port)} in Orivon`)
    expect(run.out.slice(0, 3)).toEqual(['Permissions', expect.stringMatching(FS_ROW), expect.stringMatching(LISTEN_ROW)])
    const at = `http://127.0.0.1:${String(run.port)}`
    const manifest = await (await fetch(`${at}/.well-known/orivon.json`)).json() as Record<string, unknown>
    expect(manifest).toMatchObject({ capabilities: { fs: expect.anything(), net: { tcp: { listen: { local: ['8080'] } } } } })
    expect((await fetch(`${at}/`)).status).toBe(200)
    const component = await (await fetch(`${at}/src/App.tsx`)).text()
    expect(component).toContain('dist/node/http.js')
    expect(component).toContain('dist/node/fs/promises.js')
    for (const standIn of STAND_INS) expect(component, standIn).not.toContain(standIn)

    const source = readFileSync(join(root, 'src/App.tsx'), 'utf8')
    writeFileSync(join(root, 'src/App.tsx'), source.replace("    server.listen(8080, '127.0.0.1'", "    http.createServer().listen(8081)\n    server.listen(8080, '127.0.0.1'"))
    const added = /^ {2}net\.tcp\.listen\.network 8081 /
    expect(await run.line((line) => added.test(line))).toMatch(added)
    for (;;) {
      const now = await (await fetch(`${at}/.well-known/orivon.json`)).json() as { capabilities?: { net?: { tcp?: { listen?: { local?: string[], network?: string[] } } } } }
      if (now.capabilities?.net?.tcp?.listen?.network?.includes('8081') === true) {
        expect(now.capabilities.net.tcp.listen).toEqual({ local: ['8080'], network: ['8081'] })
        break
      }
      await new Promise((done) => setTimeout(done, 50))
    }
    expect(run.out.filter((line) => line === 'Permissions')).toHaveLength(2)
    expect(await run.stop()).toBe(0)
  }, 120_000)
})
