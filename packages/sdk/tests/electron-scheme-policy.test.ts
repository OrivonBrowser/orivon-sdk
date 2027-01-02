// A page's own `<meta>` policy, widened by the addresses the content of the app's own schemes arrives at and by nothing else. The
// policies here are written as published Electron apps write theirs.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { readPage } from '../src/bundle/page-read.ts'
import { assemblePort } from '../src/electron/assemble.ts'
import { appServesScheme, letSchemesLoad, servesScheme, widenedForSchemes } from '../src/electron/scheme-policy.ts'
import { hint } from '../src/findings.ts'
import * as words from '../src/words.ts'
import { bootShim, copied, recordingBundler, toyProject } from './electron-support.ts'
import { folder } from './own-bundler-support.ts'

const page = (policy: string): string =>
  `<!doctype html>\n<html>\n<head>\n<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="${policy}">\n<script src="classic.js"></script>\n</head>\n<body></body>\n</html>\n`
const policyOf = (text: string): string | undefined => readPage(text).elements.find((one) => one.attrs.has('http-equiv'))?.attrs.get('content')
const serves = (): boolean => true

describe('a list that admits a scheme of the app', () => {
  it('is given the addresses pictures arrive at, and a list that admits none is left alone', () => {
    expect(widenedForSchemes("default-src 'self'; img-src 'self' data: app-pic:; media-src 'self'; script-src 'self'")).toEqual({
      policy: "default-src 'self'; img-src 'self' data: app-pic: blob: orivon-file:; media-src 'self'; script-src 'self'",
      added: ['img-src blob:', 'img-src orivon-file:']
    })
  })

  it('is given the ones recordings arrive at, which data: is not among', () => {
    expect(widenedForSchemes("default-src 'none'; media-src app-file:")).toEqual({
      policy: "default-src 'none'; media-src app-file: blob: 'self' orivon-file:",
      added: ['media-src blob:', "media-src 'self'", 'media-src orivon-file:']
    })
  })

  it('is given the ones a frame arrives at, by child-src where that decides', () => {
    expect(widenedForSchemes("frame-src 'self' app-preview:").added).toEqual(['frame-src blob:', 'frame-src data:'])
    expect(widenedForSchemes("child-src app-preview://doc").policy).toBe('child-src app-preview://doc; frame-src app-preview://doc blob: data:; worker-src app-preview://doc blob:')
  })

  it('is not widened itself where it decides for scripts too: each kind gets a list of its own, with no keyword, nonce or hash in it', () => {
    const { policy } = widenedForSchemes("default-src 'self' 'unsafe-inline' 'nonce-x' local:")
    expect(policy).toBe("default-src 'self' 'unsafe-inline' 'nonce-x' local:; img-src 'self' local: blob: data: orivon-file:; media-src 'self' local: blob: orivon-file:; frame-src 'self' local: blob: data:; worker-src 'self' local: blob:")
  })
})

describe('a list that admits file:', () => {
  it('is given where the site answers the app\'s own files, for pictures and media alone, whether or not the app serves a scheme', () => {
    const given = "default-src 'self'; img-src 'self' data: file:; media-src file: blob:; frame-src file:; script-src file:"
    const made = "default-src 'self'; img-src 'self' data: file: orivon-file:; media-src file: blob: 'self' orivon-file:; frame-src file:; script-src file:"
    for (const serving of [true, false]) expect(policyOf(letSchemesLoad(page(given), 'index.html', () => serving).text)).toBe(made)
    expect(widenedForSchemes("default-src file:").policy).toBe("default-src file:; img-src file: 'self' orivon-file:; media-src file: 'self' orivon-file:")
  })

  it('beside a scheme of the app is given both, or the one where the app serves none', () => {
    const given = "img-src file: app-pic:"
    expect(policyOf(letSchemesLoad(page(given), 'index.html', () => true).text)).toBe("img-src file: app-pic: blob: data: 'self' orivon-file:")
    expect(policyOf(letSchemesLoad(page(given), 'index.html', () => false).text)).toBe("img-src file: app-pic: 'self' orivon-file:")
  })
})

describe('what is never widened', () => {
  it('is the list of scripts, of styles, of fonts and of requests, whatever they admit', () => {
    const policy = "script-src 'self' app:; worker-src 'self'; style-src 'self' app:; font-src 'self' app:; connect-src 'self' app:"
    expect(widenedForSchemes(policy)).toEqual({ policy, added: [] })
  })

  it.each([
    "default-src 'self'; img-src 'self' data: https: http: ws: wss:",
    'img-src localhost:3000 localhost:* example.com:443 https://cdn.example',
    "img-src 'self' chrome-extension: mediastream: filesystem: devtools:",
    "img-src 'none'; media-src *",
    "script-src 'self'",
    ''
  ])('is a policy that names no scheme of the app: %s', (policy) => {
    expect(widenedForSchemes(policy)).toEqual({ policy, added: [] })
    expect(letSchemesLoad(page(policy), 'index.html', () => { throw new Error('the source is read only for a policy that names a scheme') })).toEqual({ text: page(policy), findings: [] })
  })

  it('is a policy that lists the addresses already, and one the build has widened', () => {
    const once = widenedForSchemes("img-src 'self' app-pic: blob:; media-src app-pic:").policy
    expect(widenedForSchemes(once)).toEqual({ policy: once, added: [] })
  })

  it('is the policy of an app that serves no scheme: nothing of it arrives anywhere else', () => {
    const text = page("img-src 'self' steam:")
    expect(letSchemesLoad(text, 'index.html', () => false)).toEqual({ text, findings: [] })
  })
})

describe('whether an app serves a scheme', () => {
  it.each([
    "protocol.handle('app-file', serve)",
    "session.defaultSession.protocol.registerFileProtocol(SCHEME, serve)",
    'electron.protocol\n  .interceptStreamProtocol("x", serve)'
  ])('is read from a call that gives one a handler: %s', (code) => { expect(servesScheme(code)).toBe(true) })

  it.each(['protocol.registerSchemesAsPrivileged([{ scheme: "app" }])', 'ipcMain.handle("protocol", serve)', 'const { protocol } = new URL(address)'])('is not read from %s', (code) => { expect(servesScheme(code)).toBe(false) })

  it('is asked of every file the scripts were bundled from, one that is gone apart', () => {
    const dir = folder()
    writeFileSync(join(dir, 'main.js'), 'require("./serve")')
    writeFileSync(join(dir, 'serve.js'), 'protocol.handle("app", serve)')
    expect(appServesScheme([join(dir, 'gone.js'), join(dir, 'main.js')])).toBe(false)
    expect(appServesScheme([join(dir, 'gone.js'), join(dir, 'main.js'), join(dir, 'serve.js')])).toBe(true)
  })
})

describe('a page', () => {
  it('has its policy rewritten where it stands, and one hint that names the line and each address', () => {
    const given = "default-src 'self'; img-src 'self' app-pic:"
    const { text, findings } = letSchemesLoad(page(given), 'index.html', serves)
    expect(policyOf(text)).toBe(widenedForSchemes(given).policy)
    expect(text.split('\n').filter((line) => !line.includes('Content-Security-Policy'))).toEqual(page(given).split('\n').filter((line) => !line.includes('Content-Security-Policy')))
    expect(findings).toEqual([hint('index.html', words.schemePagePolicy(5, ['img-src blob:', 'img-src data:', 'img-src orivon-file:']))])
  })
})

describe('the Electron stage of a build', () => {
  const given = "default-src 'self'; img-src 'self' app-pic:"
  const built = async (main: string): Promise<{ policy: string | undefined, said: string[], source: string }> => {
    const project = toyProject({ 'index.html': page(given), 'main.js': main })
    const rawDir = copied(project.dir, folder(), ['index.html', 'classic.js', 'module.js'])
    const made = await assemblePort({ project, rawDir, bundle: recordingBundler(), shim: bootShim() })
    const said = made.problems.map((finding) => finding.what)
    return { policy: policyOf(readFileSync(join(rawDir, 'index.html'), 'utf8')), said, source: readFileSync(join(project.dir, 'index.html'), 'utf8') }
  }

  it('widens the built page of an app that serves a scheme, and leaves the page of the project', async () => {
    const made = await built("require('electron').protocol.handle('app-pic', serve)\n")
    expect(made.policy).toBe(widenedForSchemes(given).policy)
    expect(made.said).toEqual([words.schemePagePolicy(5, ['img-src blob:', 'img-src data:', 'img-src orivon-file:'])])
    expect(made.source).toBe(page(given))
  })

  it('leaves the page of an app that serves none', async () => {
    const made = await built("require('electron')\n")
    expect(made.policy).toBe(given)
    expect(made.said).toEqual([])
  })
})
