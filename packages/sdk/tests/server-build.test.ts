// `build` and `check` of a server project, with a plugin of one file in the place of the one that runs the server: the page the
// SDK makes, the files beside it, and what stops them.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, symlinkSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import * as words from '../src/words.ts'
import { ENV, treeOf } from './build-support.ts'
import { writeFiles } from './bundle-fixtures.ts'
import { run } from './bundle-support.ts'
import { projectFile, serverProject, withRunner } from './server-support.ts'

const ready = (more: Parameters<typeof serverProject>[0] = {}, file: string = projectFile()): string => withRunner(serverProject({ 'orivon.json': file, ...more }))
const scriptOf = (dir: string): string => readFileSync(join(dir, 'dist-orivon', readdirSync(join(dir, 'dist-orivon')).find((name) => /^launcher\..+\.js$/.test(name)) as string), 'utf8')

describe('build of a server project', { timeout: 240_000 }, () => {
  it('writes the SDK page, the plugin starter, the files with their digests, and nothing into the project', async () => {
    const dir = ready()
    const before = treeOf(dir).filter((path) => !path.startsWith('node_modules/'))
    const ran = await run(dir, ENV, 'build')
    expect(ran.out.filter((line) => line.startsWith('problem'))).toEqual([])
    expect(ran.code).toBe(0)
    const out = treeOf(join(dir, 'dist-orivon'))
    expect(out).toContain('index.html')
    expect(out).toContain('launcher.css')
    expect(out.map((path) => path.replace(/\.gz(?:ip)?$/, '')), 'what a program the server starts may ask for').toEqual(expect.arrayContaining(['orivon-programs/dash.wasm', 'orivon-programs/toybox.wasm']))
    expect(out).toContain('orivon-server/web/assets/engine.wasm')
    // The server's files are never rewritten as pages of the site are, and a compressed copy of one is left out.
    expect(readFileSync(join(dir, 'dist-orivon/orivon-server/web/assets/page.html'), 'utf8')).toBe('<p onclick="go()">kept as written</p>\n')
    expect(out).not.toContain('orivon-server/web/assets/engine.wasm.br')
    expect(ran.out.join('\n')).toContain('1 compressed copy')
    const manifest = JSON.parse(readFileSync(join(dir, 'dist-orivon/.well-known/orivon.json'), 'utf8')) as { entry: string, crossOriginIsolated: boolean, assets: string[] }
    expect(manifest).toMatchObject({ entry: 'index.html', crossOriginIsolated: true })
    expect(manifest.assets).toContain('orivon-server/web/assets/engine.wasm')
    const script = scriptOf(dir)
    expect(script).toContain('stand-in-program')
    expect(script).toContain('/orivon/app/web/assets/engine.wasm')
    expect(script).toContain('93a44bbb96c751218e4c00d479e4c14358122a389acca16205b1e4d0dc5f9476')
    expect(treeOf(dir).filter((path) => !path.startsWith('node_modules/') && !path.startsWith('.orivon/') && !path.startsWith('dist-orivon/'))).toEqual(before.sort())
    expect((await run(dir, ENV, 'check')).code).toBe(0)
  })

  it('keeps a compressed copy that server.files names by itself', async () => {
    const dir = ready({}, projectFile({ server: { run: 'bin/server.js', with: 'bare', port: 8123, files: ['web/assets', 'web/assets/engine.wasm.br'] } }))
    expect((await run(dir, ENV, 'build')).code).toBe(0)
    expect(existsSync(join(dir, 'dist-orivon/orivon-server/web/assets/engine.wasm.br'))).toBe(true)
  })

  it('stops at a file server.files names that is not there', async () => {
    const dir = ready({}, projectFile({ server: { run: 'bin/server.js', with: 'bare', port: 8123, files: ['web/missing'] } }))
    const ran = await run(dir, ENV, 'build')
    expect(ran.code).toBe(1)
    expect(ran.out.join('\n')).toContain(words.serverNoFile('web/missing'))
  })

  it.each(['build', 'check', 'start'])('%s names the command that installs the plugin when none runs the server', async (command) => {
    const dir = serverProject({ 'orivon.json': projectFile() })
    const ran = await run(dir, ENV, command)
    expect(ran.code).toBe(1)
    expect(ran.out.join('\n')).toContain('npm install -D orivon-bare-wasm')
  })

  it('builds where the project put bare-events and bare-buffer in the place of events and buffer', async () => {
    const dir = ready()
    // The shim of a project's own install, which finds packages where the project has them.
    const modules = join(dirname(createRequire(import.meta.url).resolve('orivon-shim/package.json')), '..')
    mkdirSync(join(dir, 'node_modules/orivon-shim'), { recursive: true })
    for (const part of ['src', 'package.json', 'node_modules']) cpSync(join(modules, 'orivon-shim', part), join(dir, 'node_modules/orivon-shim', part), { recursive: true })
    for (const name of readdirSync(modules)) {
      if (!['buffer', 'events', 'orivon-shim', '.bin'].includes(name) && !existsSync(join(dir, 'node_modules', name))) symlinkSync(join(modules, name), join(dir, 'node_modules', name), 'junction')
    }
    for (const name of ['buffer', 'events']) {
      writeFiles(join(dir, `node_modules/bare-${name}`), {
        'package.json': JSON.stringify({ name: `bare-${name}`, exports: { '.': './index.js' }, addon: true }),
        'index.js': "require('./binding')\n",
        'binding.js': "module.exports = require.addon()\n"
      })
      symlinkSync(`bare-${name}`, join(dir, 'node_modules', name), 'junction')
    }
    const ran = await run(dir, { ...ENV, ORIVON_SHIM_ROOT: join(dir, 'node_modules/orivon-shim') }, 'build')
    expect(ran.out.filter((line) => line.startsWith('problem'))).toEqual([])
    expect(ran.code).toBe(0)
    expect(scriptOf(dir)).not.toContain('require.addon')
  })
})
