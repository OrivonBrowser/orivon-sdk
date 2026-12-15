// `import { orivon } from 'orivon-sdk'`, the object a page imports as the Orivon functions page writes it: what it is in Orivon and
// outside, and what a bundler leaves out of a page that imports only `isOrivon`.
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterAll, describe, expect, it } from 'vitest'
import * as site from '@orivon/site'
import * as sdk from 'orivon-sdk'

const PACKAGE = join(import.meta.dirname, '..')
const ROOT = join(PACKAGE, '..', '..')
const ENTRY = pathToFileURL(join(PACKAGE, 'index.js')).href

/** What a module of `code` prints in a Node that has no window, with the page's `orivon` set first when `before` says so. */
function inNode (before: string, code: string): { status: number | null, said: string } {
  const ran = spawnSync(process.execPath, ['--input-type=module', '-e', `${before}\nconst { orivon, isOrivon } = await import(${JSON.stringify(ENTRY)})\n${code}`], { encoding: 'utf8' })
  return { status: ran.status, said: `${ran.stdout}${ran.stderr}`.trim() }
}

describe('the export orivon of orivon-sdk', () => {
  it('is the page library\'s, the one name `@orivon/site` has and a project imports from the package', () => {
    expect(sdk.orivon).toBeDefined()
    expect(sdk.orivon).toBe(site.orivon)
    expect(Object.keys(sdk).sort()).toEqual(Object.keys(site).sort())
  })

  it('is window.orivon itself in a page Orivon gave it to, the same object, which the browser puts there before the module is read', () => {
    const run = inNode('globalThis.orivon = { version: 0, app: {}, fetch () {} }', 'console.log(orivon === globalThis.orivon, isOrivon())')
    expect(run).toEqual({ status: 0, said: 'true true' })
  })

  it('rejects, outside Orivon, with the one sentence that names isOrivon(), and breaks nothing at the import', () => {
    const run = inNode('', "console.log(isOrivon()); await orivon.fetch('docs.orivonstack.eth').catch((error) => console.log(error.message))")
    expect(run).toEqual({ status: 0, said: 'false\norivon.fetch needs Orivon, and this page is not running in it: isOrivon() tells whether it is.' })
  })
})

describe('what a bundler keeps of a page that imports from orivon-sdk', () => {
  let esbuild: typeof import('esbuild-wasm') | undefined
  afterAll(async () => { await esbuild?.stop() })

  async function bundled (code: string): Promise<string> {
    esbuild ??= await import('esbuild-wasm')
    const built = await esbuild.build({ stdin: { contents: code, resolveDir: ROOT, loader: 'js' }, bundle: true, format: 'esm', platform: 'browser', write: false, logLevel: 'silent' })
    return built.outputFiles[0]?.text ?? ''
  }
  const STAND_IN = 'needs Orivon, and this page is not running in it'

  it('leaves the stand-in out when the page imports only isOrivon, and keeps it when the page imports orivon', async () => {
    expect(await bundled("import { isOrivon } from 'orivon-sdk'\nconsole.log(isOrivon())")).not.toContain(STAND_IN)
    expect(await bundled("import { orivon } from 'orivon-sdk'\norivon.fetch('docs.orivonstack.eth')")).toContain(STAND_IN)
  }, 60_000)
})
