// `build` and `check` of a Linux program: the display makes the site with nothing installed but the SDK, and a page of the
// project's own that opens it is bundled.
import { existsSync, mkdirSync, readFileSync, symlinkSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { writeFiles } from './bundle-fixtures.ts'
import { run, temporary } from './bundle-support.ts'
import { ENV } from './build-support.ts'
import { REPO_ROOT } from '../../../scripts/lib.ts'

/** A module that imports its memory, as a program built with Orivon's C library does: enough for the site to be made. */
const PROGRAM = Buffer.from([0, 97, 115, 109, 1, 0, 0, 0, 2, 16, 1, 3, 101, 110, 118, 6, 109, 101, 109, 111, 114, 121, 2, 3, 1, 2])

const made = (files: Record<string, string | Buffer>): string => {
  const root = temporary()
  writeFiles(root, { 'app.wasm': PROGRAM, ...files })
  return root
}

const PACKAGE = '{"name":"demo","version":"1.0.0","private":true,"type":"module"}'

describe('a Linux program\'s site', () => {
  it('is made with the display\'s page where the project has none, and checks clean', { timeout: 600_000 }, async () => {
    const root = made({ 'orivon.json': '{"linux":{"program":"app.wasm"}}', 'package.json': PACKAGE })
    const built = await run(root, ENV, 'build')
    expect(built.out.join('\n')).not.toContain('plugins:')
    expect(built.code).toBe(0)
    for (const file of ['index.html', 'page.js', 'orivon-linux/app.json', 'orivon-linux/app.wasm', 'orivon-linux/display.js']) expect(existsSync(join(root, 'dist', file)), file).toBe(true)
    const manifest = JSON.parse(readFileSync(join(root, 'dist/.well-known/orivon.json'), 'utf8')) as Record<string, unknown>
    expect(manifest['crossOriginIsolated']).toBe(true)
    expect(manifest['capabilities']).toEqual({})
    expect((await run(root, ENV, 'check')).code).toBe(0)
  })

  it('is made before init has run, in a folder with no orivon.json and no package.json', { timeout: 600_000 }, async () => {
    const root = made({})
    const built = await run(root, ENV, 'build')
    expect(built.out.join('\n')).not.toContain('problem ')
    expect(built.code).toBe(0)
    expect(existsSync(join(root, 'dist/orivon-linux/app.json'))).toBe(true)
    expect(existsSync(join(root, 'orivon.json'))).toBe(false)
  })

  it('keeps the page a project has, with openDisplay of orivon-sdk/linux bundled in it', { timeout: 600_000 }, async () => {
    const root = made({
      'orivon.json': '{"linux":{"program":"app.wasm"}}',
      'package.json': PACKAGE,
      'index.html': '<!doctype html><title>mine</title><div id="here"></div><script type="module" src="main.js"></script>',
      'main.js': "import { openDisplay } from 'orivon-sdk/linux'\nconst display = await openDisplay({ parent: document.getElementById('here') })\ndisplay.start()\n"
    })
    // As installed: a project that imports from orivon-sdk has it.
    mkdirSync(join(root, 'node_modules'), { recursive: true })
    symlinkSync(join(REPO_ROOT, 'packages/orivon-sdk'), join(root, 'node_modules/orivon-sdk'), 'junction')
    const built = await run(root, ENV, 'build')
    expect(built.out.join('\n')).not.toContain('problem ')
    expect(built.code).toBe(0)
    expect(readFileSync(join(root, 'dist/index.html'), 'utf8')).toContain('<title>mine</title>')
    expect(existsSync(join(root, 'dist/orivon-linux/app.json'))).toBe(true)
    expect(existsSync(join(root, 'dist/page.js'))).toBe(false)
    expect(existsSync(join(root, 'dist/orivon-linux/library.js'))).toBe(true)
    // A browser resolves no bare name: the page's script is bundled.
    const script = /<script[^>]*type="module" src="([^"]+)"/.exec(readFileSync(join(root, 'dist/index.html'), 'utf8'))?.[1] ?? ''
    expect(readFileSync(join(root, 'dist', script), 'utf8')).not.toContain("'orivon-sdk/linux'")
    expect(readFileSync(join(root, 'dist', script), 'utf8')).toContain('orivon-linux/library.js')
    expect(readFileSync(join(root, 'dist', script), 'utf8').length).toBeLessThan(10_000)
  })

  it("keeps the page of a project that has the build script init writes", async () => {
    const root = made({
      'orivon.json': '{"linux":{"program":"app.wasm"}}',
      'package.json': '{"name":"app","scripts":{"start":"orivon-sdk start","build":"orivon-sdk build"}}',
      'index.html': '<!doctype html><title>mine</title>'
    })
    const built = await run(root, ENV, 'build')
    expect(built.code).toBe(0)
    expect(readFileSync(join(root, 'dist/index.html'), 'utf8')).toContain('<title>mine</title>')
  })
})
