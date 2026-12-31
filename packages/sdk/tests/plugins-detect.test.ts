// What detection reads of a project whose plugins replace an import (`plugins/find.ts`): the replaced package is not followed,
// in the page, main, the preload or a process, by the rule the bundlers replace by; a `since` that is not met keeps it; the cache
// of a file's reading holds nothing of the plugins; and a plugin's manifest value is said once.
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { detect } from '../src/detect/index.ts'
import { composeManifest } from '../src/manifest/compose.ts'
import { loadPlugins, pluginManifests } from '../src/plugins/find.ts'
import type { Project } from '../src/project.ts'
import * as words from '../src/words.ts'
import { projectOf } from './own-bundler-support.ts'
import { EXAMPLE, installExample, installPlugin, packageWith, setupCode } from './plugins-support.ts'

vi.setConfig({ testTimeout: 300_000 })

const GREETER = {
  'node_modules/greeter/package.json': '{"name":"greeter","version":"1.0.0"}',
  'node_modules/greeter/index.js': "const fs = require('fs')\nconst net = require('net')\nfs.readFileSync('a')\nnet.connect(80, 'example.com')\nmodule.exports = () => 'hello'\n"
}

const app = (settings = '', main = "require('greeter')\n"): Project => {
  const project = projectOf({
    'orivon.json': `{ "framework": "html"${settings} }\n`,
    'index.html': '<script src="main.js"></script>\n',
    'main.js': main,
    'package.json': packageWith({ dependencies: [EXAMPLE, 'greeter'] }),
    ...GREETER
  })
  installExample(project.dir)
  return project
}

const loadedOf = (project: Project) => loadPlugins(project, { mode: 'check', env: {} })
const permissionsOf = async (project: Project, loaded = true) =>
  (await detect(project, loaded ? await loadedOf(project) : undefined)).rows.map((row) => row.permission.split('.')[0])

describe('detection of a project whose plugins replace an import', () => {
  it('reads the package without the plugin: a row and a capability for its files and its sockets', async () => {
    const project = app(`, "plugins": { "${EXAMPLE}": false }`)
    const found = await detect(project, await loadedOf(project))
    expect(found.rows.map((row) => row.permission.split('.')[0])).toEqual(['fs', 'net'])
    expect(Object.keys(found.capabilities).sort()).toEqual(['fs', 'net'])
    expect(await permissionsOf(app(), false)).toEqual(['fs', 'net'])
  })

  it('does not follow an import a plugin replaces', async () => {
    const project = app()
    const found = await detect(project, await loadedOf(project))
    expect(found.rows).toEqual([])
    expect(found.capabilities).toEqual({})
    expect(found.uses).toEqual([])
  })

  it('follows it where `since` is not met, and not where it is', async () => {
    const replacing = (since: number): Project => {
      const project = projectOf({ 'orivon.json': '{ "framework": "html" }\n', 'index.html': '<script src="main.js"></script>\n', 'main.js': "require('greeter')\n", 'package.json': packageWith({ dependencies: ['p', 'greeter'] }), 'other.js': '', ...GREETER })
      installPlugin(project.dir, 'p', setupCode(`return { imports: { greeter: { file: ${JSON.stringify(join(project.dir, 'other.js'))}, since: ${String(since)} } } }`))
      return project
    }
    expect(await permissionsOf(replacing(2))).toEqual(['fs', 'net'])
    expect(await permissionsOf(replacing(1))).toEqual([])
  })

  it('does not follow it from the main process, the preload or a process of an Electron app', async () => {
    const project = projectOf({
      'orivon.json': '{ "electron": { "main": "main.js", "preload": "preload.js", "processes": ["child.js"], "page": "index.html" } }\n',
      'index.html': '<p>hi</p>\n',
      'main.js': "require('greeter')\n",
      'preload.js': "require('greeter')\n",
      'child.js': "require('greeter')\n",
      'package.json': packageWith({ dependencies: [EXAMPLE, 'greeter'] }),
      ...GREETER
    })
    installExample(project.dir)
    expect((await detect(project)).rows.map((row) => row.permission.split('.')[0])).toContain('net')
    expect((await detect(project, await loadedOf(project))).uses).toEqual([])
  })

  it('holds nothing of the plugins in the cache: one added or removed changes the next report', async () => {
    const project = app()
    const loaded = await loadedOf(project)
    expect(await permissionsOf(project, false)).toEqual(['fs', 'net'])
    expect((await detect(project, loaded)).rows).toEqual([])
    expect(await permissionsOf(project, false)).toEqual(['fs', 'net'])
  })
})

describe('the manifest value of a plugin that detection found too', () => {
  it('is said once, with the plugin named', async () => {
    const project = projectOf({
      'orivon.json': '{ "framework": "html" }\n',
      'index.html': '<script src="main.js"></script>\n',
      'main.js': "require('net').connect(80, 'example.com')\n",
      'package.json': packageWith({ dependencies: ['p', 'q'] })
    })
    const detected = await detect(project)
    const net = (detected.capabilities as { net: { tcp: { connect: string[] } } }).net
    const value = JSON.stringify(net.tcp.connect[0])
    const code = setupCode(`return { manifest: { capabilities: { net: { tcp: { connect: [${value}] } } } } }`)
    installPlugin(project.dir, 'p', code)
    installPlugin(project.dir, 'q', code)
    const { problems } = composeManifest(project, detected, pluginManifests(await loadedOf(project)))
    expect(problems.map((one) => one.what)).toEqual([words.pluginAdds('p', 'net.tcp.connect', net.tcp.connect[0], 'connect to this server')])
  })
})
