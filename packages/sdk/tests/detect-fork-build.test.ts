// What `start` and `build` do with a script a component forks, in a project Vite builds and in a site of plain pages: the Permissions block names what the script
// uses at the script's line, with the fork's, and `build` ships the script bundled, listed among the manifest's assets, whether it
// is a file of the public folder (the fork writes its path) or the file beside the component (the fork writes a URL, which Vite
// emits as an asset and names by its hash). What the bundle holds is held by `fork-bundle-build.test.ts`.
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import * as words from '../src/words.ts'
import { withShim } from './docs-pages-checks.ts'
import { reactProject } from './docs-pages-fixtures.ts'
import { blockAfter, plainSite, runCli, startOutput, writeFolder, writeFolderWithVite } from './docs-pages-support.ts'

vi.setConfig({ testTimeout: 120_000 })

const app = (call: string): string => `import { fork } from 'node:child_process'\n\nexport default function App () {\n  const child = fork(${call})\n  child.on('message', () => undefined)\n  return null\n}\n`
const CHILD = "import { writeFileSync } from 'node:fs'\nwriteFileSync('out.txt', 'x')\nprocess.send('written')\n"
const ROW = `fs   ${words.readsForked(words.READS_FS, 'src/App.tsx', 4)}`

const FORMS: readonly { name: string, call: string, child: string }[] = [
  { name: 'a path of the public folder', call: "'/child.js'", child: 'public/child.js' },
  { name: 'a URL beside the component', call: "new URL('./child.js', import.meta.url)", child: 'src/child.js' }
]

describe.each(FORMS)('$name', ({ call, child }) => {
  const files = { ...reactProject(app(call)), [child]: CHILD }

  it('is read by start: the Permissions block names what it uses, at its line, with the fork\'s', withShim('aliases', async () => {
    const { text } = await startOutput(files, writeFolderWithVite)
    expect(blockAfter(text, 'Permissions').split('\n')[1]).toBe(`  ${ROW}   ${child}:1`)
  }))

  it('is read by build, shipped bundled and listed in the manifest with the fs it uses', withShim('aliases', async () => {
    const dir = writeFolderWithVite(files)
    const run = await runCli(dir, ['build'], undefined, 100_000)
    expect(run.code, run.text).toBe(0)
    expect(blockAfter(run.text, 'Permissions').split('\n')[1]).toBe(`  ${ROW}   ${child}:1`)
    const manifest = JSON.parse(readFileSync(join(dir, 'dist/.well-known/orivon.json'), 'utf8')) as { assets: string[], capabilities: unknown }
    expect(manifest.capabilities).toEqual({ fs: {} })
    const shipped = manifest.assets.filter((asset) => /(^|\/)child[^/]*\.js$/.test(asset))
    expect(shipped).toHaveLength(1)
    expect(existsSync(join(dir, 'dist', shipped[0] as string))).toBe(true)
    expect(readFileSync(join(dir, 'dist', shipped[0] as string), 'utf8')).not.toMatch(/from\s*["']node:/)
    expect(readdirSync(join(dir, 'dist'))).toContain(shipped[0]?.split('/')[0])
  }))
})

describe('a site of plain pages', () => {
  const files = plainSite("import { fork } from 'node:child_process'\nfork('/child.js')\n", 'main.js', { 'child.js': CHILD })

  it('is read by build, which ships a script no page loads bundled and lists it among the manifest\'s assets', withShim('aliases', async () => {
    const dir = writeFolder(files)
    const run = await runCli(dir, ['build'], undefined, 60_000)
    expect(run.code, run.text).toBe(0)
    expect(blockAfter(run.text, 'Permissions').split('\n')[1]).toBe(`  fs   ${words.readsForked(words.READS_FS, 'main.js', 2)}   child.js:1`)
    const manifest = JSON.parse(readFileSync(join(dir, 'dist/.well-known/orivon.json'), 'utf8')) as { assets: string[], capabilities: unknown }
    expect(manifest.assets).toContain('child.js')
    expect(manifest.capabilities).toEqual({ fs: {} })
    expect(readFileSync(join(dir, 'dist/child.js'), 'utf8')).not.toMatch(/from\s*["']node:/)
  }))
})
