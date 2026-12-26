// A project that is a server with its own web pages: what `orivon.json` may say of it, and the manifest the SDK makes of it.
import { describe, expect, it } from 'vitest'
import { NO_DETECTION, composeManifest, detectionOf } from '../src/manifest/compose.ts'
import { loadProject, makingOf, parseProjectText } from '../src/project.ts'
import type { Project } from '../src/project.ts'
import { writeFiles } from './bundle-fixtures.ts'
import { projectFile, serverProject } from './server-support.ts'

const block = { run: 'bin/server.js', with: 'bare', port: 8123 }
const said = (file: object): string[] => parseProjectText(JSON.stringify(file)).findings.map((one) => one.what)

describe('the server block of orivon.json', () => {
  it('reads with its defaults, and writes to dist-orivon', () => {
    const { settings, findings } = parseProjectText(JSON.stringify({ server: { ...block, run: './bin/server.js' } }))
    expect(findings).toEqual([])
    expect(settings?.server).toEqual({ ...block, args: [], env: {}, files: [] })
    expect(settings?.out).toBe('dist-orivon')
  })

  it.each([
    [{ server: { with: 'bare', port: 8123 } }, 'server.run'],
    [{ server: { run: 'a.js', port: 8123 } }, 'server.with'],
    [{ server: { run: 'a.js', with: 'bare' } }, 'server.port'],
    [{ server: { ...block, port: 80 } }, 'server.port'],
    [{ server: { ...block, run: '../a.js' } }, 'server.run'],
    [{ server: { ...block, files: ['.'] } }, 'server.files[0]'],
    [{ server: { ...block, files: ['.orivon/x'] } }, 'server.files[0]'],
    [{ server: { ...block, env: { A: 1 } } }, 'server.env'],
    [{ server: { ...block, args: 'x' } }, 'server.args'],
    [{ server: { ...block, cwd: 'x' } }, 'cwd'],
    [{ server: { ...block, port: 4780 } }, 'port']
  ])('refuses %j', (file, named) => {
    expect(said(file).join(' ')).toContain(named)
  })

  it.each(['electron', 'framework', 'site', 'build', 'start'])('is never beside %s', (key) => {
    const other = { electron: { main: 'm.js', page: 'i.html' }, framework: 'html', site: 'site', build: { command: 'x', output: 'o' }, start: { command: 'x', url: 'http://127.0.0.1:3000' } }[key]
    expect(said({ server: block, [key]: other }).join(' ')).toContain(`a project has "server" or "${key}", never both`)
  })
})

describe('the manifest of a server project', () => {
  const projectOf = (file: string): Project => {
    const dir = serverProject()
    writeFiles(dir, { 'orivon.json': file })
    return loadProject(dir).project as Project
  }

  it('asks for the port and the ports beside it, the look at it, the view of it and files, and nothing from the server code', async () => {
    const project = projectOf(projectFile({ capabilities: { net: { tcp: { connect: ['*:*'] } } } }))
    expect(makingOf(project)).toEqual({ maker: 'server' })
    expect(await detectionOf(project)).toEqual(NO_DETECTION)
    const { manifest, problems } = composeManifest(project, NO_DETECTION)
    expect(manifest.capabilities).toEqual({
      net: { tcp: { listen: { local: ['8123', '49152-65535'] }, connect: ['*:*', '127.0.0.1:8123'] } },
      web: { embed: { origins: ['http://127.0.0.1:8123'] } },
      fs: {}
    })
    expect(problems.filter((one) => one.level !== 'hint')).toEqual([])
    expect(problems.map((one) => one.what).join('\n')).toContain('orivon-sdk adds')
  })

  it('never asks for the devices of the home', () => {
    expect(JSON.stringify(composeManifest(projectOf(projectFile()), NO_DETECTION).manifest)).not.toContain('sendLan')
  })
})
