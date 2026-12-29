// The program of a `linux` block: when it is built, what a failed build says, what `start` does on a save, and the
// settings that say it. The builder is a stand-in that writes the program it is asked for.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { writeFiles } from './bundle-fixtures.ts'
import { temporary } from './bundle-support.ts'
import { buildLinux, buildsProgram } from '../src/linux/program.ts'
import { readLinuxRecord } from '../src/linux/record.ts'
import { startProgram } from '../src/linux/start.ts'
import { isSource, sourcesOf, watchSources } from '../src/linux/watch.ts'
import { parseProjectText, loadProject } from '../src/project.ts'
import type { Project } from '../src/project.ts'

const tool = vi.hoisted(() => ({ builds: 0, fails: '', say: [] as string[] }))

vi.mock('../src/linux/parts.ts', async (actual) => ({
  ...await actual<typeof import('../src/linux/parts.ts')>(),
  linuxToolNow: () => ({ systemOf: (dir: string) => (existsSync(join(dir, 'meson.build')) ? 'meson' : undefined) }),
  linuxTool: async () => ({
    systemOf: (dir: string) => (existsSync(join(dir, 'meson.build')) ? 'meson' : undefined),
    buildProgram: async (dir: string, options: { say: (line: string) => void }) => {
      tool.builds += 1
      options.say('building')
      if (tool.fails !== '') throw new Error(tool.fails)
      mkdirSync(join(dir, 'program'), { recursive: true })
      writeFileSync(join(dir, 'program/app.wasm'), 'built')
      return { program: 'program/app.wasm', files: 'program/share' }
    }
  })
}))

function project (files: Record<string, string>): Project {
  const root = temporary()
  writeFiles(root, files)
  const loaded = loadProject(root).project
  if (loaded === undefined) throw new Error('no project')
  return loaded
}

const io = (cwd: string, out: string[]) => ({ cwd, env: {}, out: (line: string) => { out.push(line) }, err: (line: string) => { out.push(line) } })

describe('the linux block', () => {
  it('is read, and a key that is wrong is named', () => {
    expect(parseProjectText('{"linux":{"program":"a.wasm","build":{"libs":["gtk4"],"kind":"fork"}}}').findings).toEqual([])
    const found = parseProjectText('{"linux":{"program":"../a.wasm","extra":1,"build":{"kind":"slow"}}}').findings.map((finding) => finding.what).join('\n')
    expect(found).toContain('linux.program')
    expect(found).toContain('"extra"')
    expect(found).toContain('linux.build.kind')
  })

  it('has no electron or server beside it', () => {
    expect(parseProjectText('{"linux":{},"electron":{"main":"m.js","page":"i.html"}}').findings.map((finding) => finding.what).join()).toContain('"electron"')
  })

  it('is read from a folder with no orivon.json as a framework is, and no other folder is read so', async () => {
    const root = temporary()
    writeFiles(root, { 'meson.build': '' })
    expect(loadProject(root).project?.settings.linux).toEqual({})
    expect(loadProject(temporary()).project?.settings.linux).toBeUndefined()
  })

  it('is built where the folder has a build system and no program is named', async () => {
    expect(await buildsProgram(project({ 'orivon.json': '{"linux":{}}', 'meson.build': '' }))).toBe(true)
    expect(await buildsProgram(project({ 'orivon.json': '{"linux":{"program":"a.wasm"}}', 'meson.build': '' }))).toBe(false)
    expect(await buildsProgram(project({ 'orivon.json': '{"linux":{"program":"a.wasm","build":true}}', 'meson.build': '' }))).toBe(true)
    expect(await buildsProgram(project({ 'orivon.json': '{"linux":{"build":false}}', 'meson.build': '' }))).toBe(false)
  })
})

describe('building', () => {
  it('records where the program is left', async () => {
    tool.fails = ''
    const made = project({ 'orivon.json': '{"linux":{}}', 'meson.build': '' })
    expect(await buildLinux(made, { say: () => {}, env: {} })).toBeUndefined()
    expect(readLinuxRecord(made.stateDir)).toEqual({ program: 'program/app.wasm', files: 'program/share' })
  })

  it('answers the words of a failure, and on Windows only the way there', async () => {
    tool.fails = 'main.c:1: error'
    const made = project({ 'orivon.json': '{"linux":{}}', 'meson.build': '' })
    expect(await buildLinux(made, { say: () => {}, env: {} })).toBe('main.c:1: error')
    const before = tool.builds
    expect(await buildLinux(made, { say: () => {}, env: {}, platform: 'win32' })).toContain('WSL')
    expect(tool.builds).toBe(before)
    tool.fails = ''
  })

  it('keeps the last site when the first build of a start fails, and stops where there is none', async () => {
    tool.fails = 'broken'
    const out: string[] = []
    const none = project({ 'orivon.json': '{"linux":{}}', 'meson.build': '' })
    expect((await startProgram(none, 'orivon.json', io(none.dir, out))).failed).toBe(true)
    const kept = project({ 'orivon.json': '{"linux":{}}', 'meson.build': '', 'program/app.wasm': 'old', '.orivon/linux.json': '{"program":"program/app.wasm"}' })
    const started = await startProgram(kept, 'orivon.json', io(kept.dir, out))
    expect(started.failed).toBe(false)
    if (!started.failed) started.started?.close()
    expect(readFileSync(join(kept.dir, 'program/app.wasm'), 'utf8')).toBe('old')
    expect(out.join('\n')).toContain('the site of the last build stays up')
    tool.fails = ''
  })
})

describe('the sources', () => {
  it('are C, C++ and build files, and nothing a build writes', () => {
    for (const path of ['main.c', 'src/a.hpp', 'Makefile', 'meson.build', 'ui/win.ui']) expect(isSource(path), path).toBe(true)
    for (const path of ['program/app.wasm', 'build/x.c', 'node_modules/a/b.c', 'README.md', '.git/x.c']) expect(isSource(path), path).toBe(false)
  })

  it('build once on a save, never two at a time, and not for a file the build writes', async () => {
    const root = temporary()
    writeFiles(root, { 'main.c': '1' })
    let builds = 0
    let running = 0
    let most = 0
    let stamp = 0
    const watch = watchSources(root, sourcesOf(root), async () => {
      builds += 1
      running += 1
      most = Math.max(most, running)
      writeFileSync(join(root, 'generated.h'), String(stamp += 1))
      await new Promise((done) => setTimeout(done, 40))
      running -= 1
    }, () => {}, 20)
    writeFileSync(join(root, 'main.c'), '2')
    await vi.waitFor(() => { expect(builds).toBeGreaterThan(0) })
    await new Promise((done) => setTimeout(done, 400))
    const settled = builds
    await new Promise((done) => setTimeout(done, 300))
    watch.close()
    expect(builds).toBe(settled)
    expect(most).toBe(1)
    expect(settled).toBeLessThanOrEqual(3)
  })
})
