// The pages a plugin offers (`orivon.pages` of its package.json) to a project that has none: `build` makes the site of them,
// and leaves them alone where the project has a page or says in orivon.json what its site is.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { pluginPages } from '../src/plugins/listed.ts'
import { projectAt } from '../src/project.ts'
import { folderOf } from './adapter-support.ts'
import { ENV } from './build-support.ts'
import { run } from './bundle-support.ts'

const PLUGIN = 'export default { api: 1, setup () { return {} } }\n'
const offering = (files: Record<string, string> = {}): string => folderOf({
  'package.json': JSON.stringify({ name: 'site', version: '1.0.0', devDependencies: { 'orivon-plugin-pages': '1.0.0' } }),
  'node_modules/orivon-plugin-pages/package.json': JSON.stringify({ name: 'orivon-plugin-pages', version: '1.0.0', type: 'module', orivon: { plugin: './plugin.js', pages: './pages' } }),
  'node_modules/orivon-plugin-pages/plugin.js': PLUGIN,
  'node_modules/orivon-plugin-pages/pages/index.html': '<!doctype html><title>Offered</title><h1>Offered</h1>\n',
  ...files
})

const offered = (dir: string): string | undefined => pluginPages(projectAt(dir).project as NonNullable<ReturnType<typeof projectAt>['project']>)

describe('the pages a plugin offers', () => {
  it('make the site of a project with no page', async () => {
    const root = offering()
    const ran = await run(root, ENV, 'build')
    expect(ran.code, ran.out.join('\n')).toBe(0)
    expect(readFileSync(join(root, 'dist/index.html'), 'utf8')).toContain('Offered')
    expect(existsSync(join(root, 'dist/.well-known/orivon.json'))).toBe(true)
  })

  it('are left alone by a project with a page of its own, or one that names its site', () => {
    expect(offered(offering({ 'index.html': '<!doctype html><title>Own</title>\n' }))).toBeUndefined()
    expect(offered(offering({ 'public/index.html': '<!doctype html><title>Own</title>\n' }))).toBeUndefined()
    expect(offered(offering({ 'orivon.json': '{ "site": "web" }' }))).toBeUndefined()
    expect(offered(offering())).toContain('pages')
  })
})
