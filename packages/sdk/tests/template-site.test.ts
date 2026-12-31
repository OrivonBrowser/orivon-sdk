// The `site` template: a Web3site with no build, written by `init` and then taken through the commands a developer runs on it.
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { fitPage } from '../src/bundle/page.ts'
import { VISITOR_FILES, VISITOR_FOLDER, visitorBytes, visitorNoscript, visitorOptions, visitorSettingsOf, visitorTags } from '../src/bundle/visitor.ts'
import { SITE_RUNTIME_COPY, TEMPLATES_ROOT, countFiles, projectFiles, readTemplate, templateProblems } from '../src/scaffold.ts'
import * as words from '../src/words.ts'
import { run, temporary } from './bundle-support.ts'

vi.setConfig({ testTimeout: 300_000 })

const NO_ENV = { PATH: '' }
const FOLDER = join(TEMPLATES_ROOT, 'site')
const HASH_LINE = /^Bundle sha256:[0-9a-f]{64} · \d+ files · \d+ bytes$/
const GATE_PATHS = VISITOR_FILES.map((name) => `site/${VISITOR_FOLDER}/${name}`)

/** A project written from the template with its defaults, in a folder of its own. */
async function written (...flags: string[]): Promise<string> {
  const cwd = temporary()
  const made = await run(cwd, NO_ENV, 'init', 'my-site', '--template', 'site', ...flags)
  expect(made.err).toEqual([])
  expect(made.code, made.out.join('\n')).toBe(0)
  return join(cwd, 'my-site')
}

/** Every file under `folder` that is text a page is read from, with its path relative to it. */
function textsUnder (folder: string, relative = ''): { path: string, text: string }[] {
  return readdirSync(join(folder, relative), { withFileTypes: true }).flatMap((entry) => {
    const path = relative === '' ? entry.name : `${relative}/${entry.name}`
    return entry.isDirectory() ? textsUnder(folder, path) : [{ path, text: readFileSync(join(folder, path), 'utf8') }]
  })
}

describe('the site template', () => {
  it('is a template of kind site that asks the id and the display name, and has nothing wrong in it', () => {
    const read = readTemplate('site')
    if ('reason' in read) throw new Error(read.reason)
    expect(read.template.kind).toBe('site')
    expect(read.template.prompts.map((prompt) => [prompt.key, prompt.default])).toEqual([['id', 'my-site'], ['name', 'My site']])
    expect(read.template.vendor).toEqual(['site/vendor/orivon-site.js', ...GATE_PATHS])
    expect(templateProblems(FOLDER, read.template)).toEqual([])
    expect(projectFiles(FOLDER)).toEqual(['.gitignore', 'LICENSE', 'README.md', 'orivon.json', 'package.json', 'site/.well-known/orivon.json', 'site/app.js', 'site/index.html', 'site/style.css', 'test/app.test.js'])
  })

  it('writes the files with the answers filled, the runtime of orivon-site beside them, byte for byte, and refuses to write over a project', async () => {
    const root = await written()
    // The template's files, the runtime, the seven files of the visitor page, and the two pictures beside them and in .orivon/visitor-page/.
    expect(countFiles(root)).toBe(23)
    for (const [beside, kept] of [['site-icon.svg', 'icon.svg'], ['site-background.svg', 'background.svg']]) expect(readFileSync(join(root, 'site', VISITOR_FOLDER, beside as string)).equals(readFileSync(join(root, '.orivon/visitor-page', kept as string))), beside).toBe(true)
    expect(JSON.parse(readFileSync(join(root, 'site/.well-known/orivon.json'), 'utf8'))).toMatchObject({ orivonApiVersion: 0, id: 'my-site', name: 'My site', version: '0.1.0', entry: 'index.html', capabilities: { fs: {} } })
    expect(readFileSync(join(root, 'site/vendor/orivon-site.js'), 'utf8')).toBe(readFileSync(SITE_RUNTIME_COPY, 'utf8'))
    for (const name of VISITOR_FILES) expect(readFileSync(join(root, 'site', VISITOR_FOLDER, name)).equals(visitorBytes(name)), name).toBe(true)
    for (const path of ['README.md', 'site/index.html', 'site/app.js', 'test/app.test.js']) expect(readFileSync(join(root, path), 'utf8'), path).not.toContain('{{')
    for (const gone of ['template.json', 'smoke.test.ts']) expect(existsSync(join(root, gone))).toBe(false)
    const again = await run(join(root, '..'), NO_ENV, 'init', 'my-site', '--template', 'site')
    expect(again).toMatchObject({ code: 1, out: [`problem my-site: ${words.initDirNotEmpty}`] })
  })

  it('takes the id and the name from its flags, and refuses an id a CAR file cannot be named after', async () => {
    const root = await written('--id', 'shop.example', '--name', 'The shop')
    expect(JSON.parse(readFileSync(join(root, 'site/.well-known/orivon.json'), 'utf8'))).toMatchObject({ id: 'shop.example', name: 'The shop' })
    expect(readFileSync(join(root, 'site/index.html'), 'utf8')).toContain('<title>The shop</title>')
    const refused = await run(temporary(), NO_ENV, 'init', 'x', '--template', 'site', '--id', 'my site')
    expect(refused.code).toBe(1)
    expect(refused.out[0]).toContain('--id')
  })

  it('leaves a project that check, test, hash and pack accept, and that doctor finds holding the package\'s own runtime', async () => {
    const root = await written()
    expect(await run(root, NO_ENV, 'check')).toEqual({ code: 0, out: [words.siteSummary([], 0, 0), words.SITE_CLOSING], err: [] })
    expect(await run(root, NO_ENV, 'test')).toEqual({ code: 0, out: [words.testNoIntegrations], err: [] })
    const hashed = await run(root, NO_ENV, 'hash', '--check')
    expect(hashed.code).toBe(0)
    expect(hashed.out.at(-1)).toMatch(HASH_LINE)
    const packed = await run(root, NO_ENV, 'pack')
    expect(packed.code, packed.out.join('\n')).toBe(0)
    expect(existsSync(join(root, '.orivon', 'my-site-0.1.0.car'))).toBe(true)
    expect(await run(root, NO_ENV, 'listing')).toEqual({ code: 0, out: [words.listingNoIntegrations], err: [] })
    const row = (ran: { out: string[] }): string | undefined => ran.out.find((line) => line.includes(words.doctorRuntime))
    expect(row(await run(root, NO_ENV, 'doctor'))).toContain(words.doctorRuntimeSame('site/vendor/orivon-site.js'))
    const copy = join(root, 'site/vendor/orivon-site.js')
    writeFileSync(copy, `${readFileSync(copy, 'utf8')} `)
    expect(row(await run(root, NO_ENV, 'doctor'))).toContain(words.doctorRuntimeDiffers('site/vendor/orivon-site.js'))
  })

  it('has doctor hold the seven files of the visitor page to the package\'s own, and name the one that was edited', async () => {
    const root = await written()
    const visitor = async (): Promise<string | undefined> => (await run(root, NO_ENV, 'doctor')).out.find((line) => line.includes(words.doctorVisitor))
    expect(await visitor()).toContain(words.doctorVisitorSame('site/orivon-gate'))
    const file = join(root, 'site/orivon-gate/gate.js')
    writeFileSync(file, `${readFileSync(file, 'utf8')} `)
    expect(await visitor()).toContain(words.doctorVisitorDiffers('site/orivon-gate', ['gate.js'], [], false))
  })

  it('declares the seven files of the visitor page and the two pictures beside them in the manifest, and packs them', async () => {
    const root = await written()
    const manifest = JSON.parse(readFileSync(join(root, 'site/.well-known/orivon.json'), 'utf8')) as { assets: string[] }
    for (const name of [...VISITOR_FILES, 'site-icon.svg', 'site-background.svg']) expect(manifest.assets, name).toContain(`${VISITOR_FOLDER}/${name}`)
    expect((await run(root, NO_ENV, 'pack')).code).toBe(0)
  })

  it('has dev say how to serve the folder and open it in Orivon, with exit 0, and write and watch nothing', async () => {
    const root = await written()
    const before = statSync(join(root, 'site/.well-known/orivon.json')).mtimeMs
    expect(await run(root, NO_ENV, 'dev')).toEqual({ code: 0, out: [words.devSiteFolder('site', 4780)], err: [] })
    expect(statSync(join(root, 'site/.well-known/orivon.json')).mtimeMs).toBe(before)
    expect(existsSync(join(root, 'out'))).toBe(false)
  })

  it('leaves dev of an integration project as it was', async () => {
    const cwd = temporary()
    expect((await run(cwd, NO_ENV, 'init', 'names', '--template', 'name-resolution', '--yes')).code).toBe(0)
    const ran = await run(join(cwd, 'names'), NO_ENV, 'dev', '--no-watch')
    expect(ran.code).toBe(0)
    expect(ran.out.some((line) => line === words.devSiteFolder('site', 4780))).toBe(false)
    expect(ran.out.some((line) => /^Bundle sha256:[0-9a-f]{64}$/.test(line))).toBe(true)
  })
})

describe('the pages of the site template', () => {
  it('run no inline script, no inline style and no handler attribute, and reach no other host: the policy a registered site is served under runs none of them', async () => {
    const root = await written()
    const files = textsUnder(join(root, 'site')).filter((file) => !file.path.startsWith('.well-known/orivon-ddoc'))
    expect(files.map((file) => file.path).sort()).toEqual(['.well-known/orivon.json', 'app.js', 'index.html', 'orivon-gate/core.js', 'orivon-gate/default-background.svg', 'orivon-gate/default-icon.svg', 'orivon-gate/gate.css', 'orivon-gate/gate.js', 'orivon-gate/noscript.html', 'orivon-gate/orivon-mark.png', 'orivon-gate/site-background.svg', 'orivon-gate/site-icon.svg', 'style.css', 'vendor/orivon-site.js'])
    // The seven files of the visitor page and its two pictures are the package's, and they name the download address of Orivon on purpose; the page's own text is held to the rest.
    for (const { path, text: whole } of files.filter((file) => !file.path.startsWith(`${VISITOR_FOLDER}/`))) {
      const text = whole.replace(visitorNoscript(), '')
      if (path.endsWith('.html')) {
        const scripts = [...text.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script[^>]*>/gi)]
        expect(scripts.length, path).toBeGreaterThan(0)
        for (const [, attributes, body] of scripts) {
          expect(attributes, path).toMatch(/\bsrc="[^"]+"/)
          expect(body?.trim(), path).toBe('')
        }
        expect(text, path).not.toMatch(/<style\b/i)
        expect(text, path).not.toMatch(/\sstyle\s*=/i)
        expect(text, path).not.toMatch(/\son[a-z]+\s*=/i)
      }
      expect(text, path).not.toMatch(/https?:\/\/|["'(]\/\/[a-z0-9]/i)
      if (path.endsWith('.css')) expect(text, path).not.toMatch(/@import|url\(/i)
    }
  })

  it('link the manifest, one stylesheet and one module script by addresses that stay inside the folder', async () => {
    const text = readFileSync(join(await written(), 'site/index.html'), 'utf8')
    expect(text).toContain('<link rel="orivon-manifest" href=".well-known/orivon.json">')
    expect(text.match(/<link rel="stylesheet" href="style\.css">/g)).toHaveLength(1)
    expect(text.match(/<script type="module" src="app\.js"><\/script>/g)).toHaveLength(1)
  })

  it('carry the visitor page as `build` writes it for a page at the root, with what gate in orivon.json says it shows: the two tags ahead of the first stylesheet, the text first in the body', async () => {
    const root = await written()
    const text = readFileSync(join(root, 'site/index.html'), 'utf8')
    const settings = visitorSettingsOf({ mode: 'page', ...(JSON.parse(readFileSync(join(root, 'orivon.json'), 'utf8')) as { gate: object }).gate }, false)
    const tags = visitorTags('', settings)
    expect(tags).toContain(' data-title="My site" data-description="Notes kept in the private storage of this site." data-icon="site-icon.svg" data-background="site-background.svg"')
    expect(text).toContain(`\n${tags}\n<link rel="stylesheet" href="style.css">`)
    expect(text).toContain(`<body>${visitorNoscript().trim()}\n<main>`)
    const bare = text.replace(`${tags}\n`, '').replace(visitorNoscript().trim(), '')
    expect(bare).not.toContain('orivon-gate')
    expect(fitPage(bare, 'index.html', visitorOptions(settings))).toEqual({ text, files: [], findings: [] })
  })

  it('leave a page that `build` would place nothing in, since it holds the script already', async () => {
    const text = readFileSync(join(await written(), 'site/index.html'), 'utf8')
    expect(fitPage(text, 'index.html', visitorOptions({ mode: 'page' })).holdsPlaced).toBe(true)
  })
})
