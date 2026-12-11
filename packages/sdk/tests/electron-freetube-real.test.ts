// FreeTube's real main process and preload, bundled from source. This runs only when ORIVON_FREETUBE_REAL_ROOT names a clone of
// FreeTube with its dependencies installed (`pnpm install --frozen-lockfile --ignore-scripts`); nothing of the app is kept in
// this repository. The clone gets the `orivon.json` that `init` writes when it has none, and the SDK's working folder; no file
// of the app is changed, and the bundles are written outside it. Every line the build would print is printed here.
import { existsSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { loadProject } from '../src/project.ts'
import * as words from '../src/words.ts'
import { run } from './bundle-support.ts'
import { SHIM_BOOTS } from './electron-support.ts'
import { partsOf, said } from './electron-parts-support.ts'
import { SHIM } from './own-bundler-support.ts'

vi.setConfig({ testTimeout: 900_000, hookTimeout: 900_000 })

const ROOT = process.env['ORIVON_FREETUBE_REAL_ROOT']

describe.skipIf(ROOT === undefined || ROOT === '' || !SHIM_BOOTS)('FreeTube, as its repository has it', () => {
  const root = ROOT ?? ''

  it('has its main process and its preload bundled from source with no problem', async () => {
    expect(existsSync(join(root, 'node_modules')), `${root} has no node_modules: install the app's dependencies first`).toBe(true)
    if (!existsSync(join(root, 'orivon.json'))) {
      const init = await run(root, { PATH: dirname(process.execPath), ORIVON_SHIM_ROOT: SHIM }, 'init')
      expect(init.code, [...init.out, ...init.err].join('\n')).toBe(0)
    }
    const { project, findings } = loadProject(root)
    expect(findings.filter((finding) => finding.level === 'problem')).toEqual([])
    if (project === undefined) throw new Error(`${root} is no project`)
    expect(project.settings.electron).toMatchObject({ main: 'src/main/index.js', preload: 'src/preload/main.js' })

    const started = Date.now()
    const made = await partsOf(project)
    const printed = made.findings.map((finding) => words.findingLine(finding))
    const size = (part: 'main' | 'preload'): number => statSync(join(made.outDir, made.parts?.[part]?.url ?? 'no such part')).size
    console.log([
      `FreeTube: ${String(printed.length)} lines in ${String(Date.now() - started)} ms`,
      ...printed,
      ...(made.parts === undefined ? [] : [`main ${made.parts.main.url} (${made.parts.main.format}) ${String(size('main'))} bytes`, `preload ${made.parts.preload?.url ?? 'none'} (${made.parts.preload?.format ?? 'none'}) ${String(size('preload'))} bytes`])
    ].join('\n'))

    expect(said(made.findings, 'problem')).toEqual([])
    expect(made.parts?.main).toBeDefined()
    expect(made.parts?.preload).toBeDefined()
    expect(made.text('main')).toContain('globalThis.__orivonElectron.runtime.require("electron")')
  })
})
