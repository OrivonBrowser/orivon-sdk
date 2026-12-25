import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import vm from 'node:vm'

// A site that carries the gate never changes again, so what each served file may contain is held as a list of what it may not.

const GATE = join(import.meta.dirname, '..', 'gate')
const DOWNLOAD = 'https://latest.orivonstack.com/'
const INSTALLERS = 'https://latest.orivonstack.eth.limo/'
const read = (name: string): string => readFileSync(join(GATE, name), 'utf8')
const SCRIPTS = ['core.js', 'gate.js']
const PICTURES = ['default-icon.svg', 'default-background.svg']
const SERVED = ['core.js', 'gate.js', 'gate.css', 'noscript.html', 'orivon-mark.png', ...PICTURES]

/** The code of a script: its comment lines left out, since comments may speak of what the code must never do. */
const code = (name: string): string => read(name).split('\n').filter((line) => !/^\s*(?:\/\/|\/\*|\*)/.test(line)).join('\n')

describe('the files the gate is made of', () => {
  it('are these, and a new one is a decision made here', () => {
    expect(readdirSync(GATE).sort()).toEqual([...SERVED, 'README.md'].sort())
  })

  it('ship in the package: the folder is in its files list and in the list the staging step copies', () => {
    const files = (JSON.parse(readFileSync(join(GATE, '..', 'package.json'), 'utf8')) as { files: string[] }).files
    expect(files).toContain('gate')
    expect(readFileSync(join(GATE, '..', '..', '..', 'scripts', 'stage-packages.ts'), 'utf8')).toMatch(/site: \[[^\]]*'gate'/)
  })

  it('are exported one by one, so a program finds each by the package and never by the path of a folder', () => {
    const { exports } = JSON.parse(readFileSync(join(GATE, '..', 'package.json'), 'utf8')) as { exports: Record<string, string> }
    const rows = Object.entries(exports).filter(([key]) => key.startsWith('./gate/'))
    expect(rows.map(([key]) => key).sort()).toEqual(SERVED.map((name) => `./gate/${name}`).sort())
    for (const [key, path] of rows) expect(path).toBe(key)
  })

  it.each(['core.js', 'gate.js', 'gate.css', 'noscript.html'])('%s is ASCII, so it reads the same whatever encoding a host serves it with', (name) => {
    expect([...read(name)].filter((char) => char.charCodeAt(0) > 127)).toEqual([])
  })

  it.each(['core.js', 'gate.js', 'gate.css', 'noscript.html'])('%s is under 500 lines', (name) => {
    expect(read(name).split('\n').length).toBeLessThanOrEqual(500)
  })

  it.each(PICTURES)('%s is an SVG picture in ASCII that runs nothing and loads nothing, and is small', (name) => {
    const text = read(name)
    expect(text).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"[^>]*>[^]*<\/svg>\n?$/)
    expect([...text].filter((char) => char.charCodeAt(0) > 127)).toEqual([])
    expect(text).not.toMatch(/<script|<foreignObject|<style|<image|<use|\son[a-z]+=|javascript:|@import|xlink:href|\shref=/i)
    // The one address an SVG holds is the name of its own language; every url() names a part of the same file.
    expect(text.match(/https?:\/\/[^\s"']*/g)).toEqual(['http://www.w3.org/2000/svg'])
    for (const reference of text.match(/url\([^)]*\)/g) ?? []) expect(reference).toMatch(/^url\(#[A-Za-z][\w-]*\)$/)
    expect(statSync(join(GATE, name)).size).toBeLessThan(64 * 1024)
  })

  it('has a mark that is a PNG', () => {
    const bytes = readFileSync(join(GATE, 'orivon-mark.png'))
    expect([...bytes.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    expect(statSync(join(GATE, 'orivon-mark.png')).size).toBeLessThan(64 * 1024)
  })
})

describe.each(SCRIPTS)('%s, a script a page loads before the site\'s own', (name) => {
  it('is one classic script inside one function: it parses as one, with no import, export or require, and declares no global', () => {
    expect(() => new vm.Script(read(name))).not.toThrow()
    expect(code(name)).toMatch(/^\(function \(\) \{\n  'use strict'\n[^]*\n\}\)\(\)\n?$/)
    expect(code(name)).not.toMatch(/\bimport\b|\bexport\b|\brequire\s*\(/)
  })

  it('writes no markup as text, runs no text as code, and asks nobody for anything', () => {
    for (const forbidden of [/innerHTML/, /outerHTML/, /insertAdjacentHTML/, /createContextualFragment/, /DOMParser/, /\.srcdoc/, /\beval\s*\(/, /new Function/, /\bFunction\s*\(/, /\bfetch\s*\(/, /XMLHttpRequest/, /sendBeacon/, /WebSocket/, /EventSource/, /importScripts/, /\bWorker\b/, /setInterval/, /\bconsole\b/, /\bdebugger\b/]) {
      expect(code(name), String(forbidden)).not.toMatch(forbidden)
    }
  })

  it('keeps nothing in the page: no cookie, no local storage, no script or style element', () => {
    for (const forbidden of [/\bcookie\b/, /localStorage/, /indexedDB/, /createElement\(\s*['"](?:script|style|iframe|object|embed)['"]/]) {
      expect(code(name), String(forbidden)).not.toMatch(forbidden)
    }
  })

  it('assigns nothing on the window and defines nothing on it', () => {
    expect(code(name)).not.toMatch(/\b(?:window|globalThis|self|top|parent)\s*(?:\.\s*[A-Za-z_$][\w$]*|\[[^\]]*\])\s*(?:\+|-|\*|\/|%|&&|\|\||\?\?|&|\||\^|<<|>>>?)?=(?!=)/)
    expect(code(name)).not.toMatch(/Object\.(?:assign|defineProperty|defineProperties)\(\s*(?:window|globalThis|self)\b/)
    expect(code(name)).not.toMatch(/^(?:var|let|const|function|class)\b/m)
  })

  it('names no parameter after a global function of the page, which it would hide inside that function', () => {
    expect(code(name)).not.toMatch(/[(,]\s*(?:escape|unescape)\s*[,)=]/)
  })

  it('holds no address but the fixed forms: the link, the download address and the newest installers, in core.js alone', () => {
    expect((code(name).match(/https?:\/\/[^\s'"`)]*/g) ?? []).filter((one) => one !== DOWNLOAD && one !== INSTALLERS)).toEqual([])
    expect(code(name).match(/orivon:[a-z]+\?[a-z]+=/g) ?? []).toEqual(name === 'core.js' ? ['orivon:open?u='] : [])
    // The installers' names hold `latest` where a release's hold its version, and the release hosting keeps them: none moves with a release.
    const installers = code(name).match(/[\w.-]+\.(?:exe|msi|dmg|pkg|deb|rpm|AppImage|zip)\b/g) ?? []
    expect(installers).toEqual(name === 'core.js' ? ['Orivon-Setup-latest-x64.exe', 'Orivon-latest-arm64.dmg', 'Orivon-latest-x64.dmg', 'orivon_latest_amd64.deb'] : [])
  })
})

describe('gate.js', () => {
  const gate = (): string => code('gate.js')

  it('writes the document once, to hold the site, and never leaves by assigning a location', () => {
    expect(gate().match(/document\.write\(/g)).toHaveLength(1)
    expect(gate()).toContain('document.write(markup())')
    expect(gate().match(/'<plaintext>'/g)).toHaveLength(1)
    expect(gate()).not.toMatch(/document\.(?:open|close|writeln)\b/)
    expect(gate()).not.toMatch(/location\.(?:assign|replace)|location\s*=|\.href\s*=|window\.open|\.submit\(|history\.(?:pushState|go|back|forward)/)
  })

  it('hands the parser one constant through one Trusted Types policy of its own, and never stops the window, which leaves Chromium with nothing drawn', () => {
    expect(gate().match(/createPolicy\(/g)).toHaveLength(1)
    expect(gate()).toContain("createPolicy(POLICY, { createHTML: () => PLAINTEXT })")
    expect(gate()).not.toMatch(/createScript|createScriptURL|trustedTypes\.defaultPolicy|\.stop\(/)
  })

  it('counts a hold only where the write made its element, and hides that element with an attribute, with no style a policy could refuse', () => {
    expect(gate()).toContain("document.querySelector('plaintext')")
    expect(gate()).toContain("setAttribute('hidden', '')")
    // The one property it sets, the background picture, goes through the style object, which a policy does not refuse as it can a style attribute.
    expect(gate().match(/\.style\b/g)).toHaveLength(1)
    expect(gate()).toContain("box.style.setProperty('--background', ")
    expect(gate()).not.toMatch(/cssText|setAttribute\(\s*'style'|createElement\(\s*'style'/)
  })

  it('adds to the document\'s head, only for a held page, a viewport and the lock that asks dark-mode extensions to leave it as drawn, and nothing else', () => {
    expect(gate().match(/el\('meta'\)|createElement\(\s*'meta'/g)).toHaveLength(1)
    expect(gate()).toContain("[['viewport', 'width=device-width, initial-scale=1'], ['darkreader-lock', '']]")
    expect(gate().match(/fitScreen\b/g)).toHaveLength(2)
    expect(gate()).toContain('if (held) quiet(fitScreen)()')
    expect(gate().match(/document\.head\b/g), 'the head is reached in that one place').toHaveLength(1)
  })

  it('makes each link of its own open where it is, whatever `<base target>` the site has', () => {
    expect(gate().match(/createElement\(\s*'a'|el\('a'/g)).toHaveLength(1)
    expect(gate()).toContain("node.setAttribute('target', '_self')")
  })

  it('finds out that it was loaded twice from the tags of the page, and leaves nothing on the window or the document to find it by', () => {
    expect(gate()).toContain('document.scripts')
    expect(gate()).not.toMatch(/document\s*(?:\.\s*[A-Za-z_$][\w$]*|\[[^\]]*\])\s*=(?!=)/)
  })

  it('watches the document only for its own children, and only for the card, which a page that renders the whole document can take out', () => {
    expect(gate().match(/watching\.observe\(/g)).toHaveLength(3)
    expect(gate().match(/\{ childList: true \}/g)).toHaveLength(3)
    expect(gate()).not.toMatch(/subtree|attributes\s*:|characterData/)
  })

  it('reloads the page and nothing else about the location, and reads only its address', () => {
    expect([...gate().matchAll(/window\.location\.([A-Za-z]+)/g)].map((match) => match[1]).sort()).toEqual(['href', 'reload', 'reload'])
  })

  it('stops a click only for a control held down, and listens for no key and no unload', () => {
    expect(gate().match(/preventDefault/g)).toHaveLength(1)
    expect(gate()).not.toMatch(/keydown|keyup|keypress|beforeunload|unload|\.key\b|Escape/)
    expect([...gate().matchAll(/(?:window|document)\.addEventListener\(\s*'([^']+)'/g)].map((match) => match[1]).sort()).toEqual(['DOMContentLoaded', 'blur', 'pagehide', 'visibilitychange'])
  })

  it('names only files that are served beside it', () => {
    const named = [...gate().matchAll(/'([A-Za-z0-9._-]+\.(?:png|css|js|html|svg|json))'/g)].map((match) => match[1] as string)
    expect(named.sort()).toEqual(['default-background.svg', 'default-icon.svg', 'gate.css', 'orivon-mark.png'])
    for (const file of named) expect(readdirSync(GATE)).toContain(file)
  })

  it('makes the download link with no referrer, whichever way it is followed', () => {
    expect(gate()).toContain("node.setAttribute('rel', 'noreferrer')")
    expect(gate()).toContain("node.setAttribute('referrerpolicy', 'no-referrer')")
  })
})

describe('gate.css', () => {
  const css = (): string => read('gate.css')

  it('loads nothing: no file, no font, no import', () => {
    expect(css()).not.toMatch(/url\(|@import|@font-face|expression\(|javascript:/i)
  })

  it('starts from nothing, draws one dark scheme, follows the visitor\'s contrast and motion, and holds the card to a third of a short screen', () => {
    for (const needed of ['all: initial', 'color-scheme: dark !important', '(forced-colors: active)', '(prefers-reduced-motion: reduce)', 'max-height: 33vh', '(max-width: 420px)', 'z-index: 2147483647']) expect(css()).toContain(needed)
    expect(css()).not.toContain('prefers-color-scheme')
  })

  it('keeps the card physically at the bottom right, whatever the direction of the page', () => {
    const card = /:host\(\[data-mode="card"\]\) \{([^}]*)\}/.exec(css())?.[1] ?? ''
    expect(card).toMatch(/right: 16px/)
    expect(card).toMatch(/bottom: 16px/)
    expect(card).not.toMatch(/inline|inset/)
  })

  it('uses system fonts only', () => {
    for (const family of css().match(/font(?:-family)?:[^;]*;/g) ?? []) expect(family).toMatch(/system-ui|monospace|inherit|^font:\s*\d|var\(/)
    expect(css()).toContain('system-ui')
  })

  it('outranks the page on its host element, which is the one part a site\'s styles can reach', () => {
    const host = /:host \{([^}]*)\}/.exec(css())?.[1] ?? ''
    for (const line of host.split(';').map((one) => one.trim()).filter((one) => one !== '')) expect(line, line).toMatch(/!important$/)
  })
})

describe('noscript.html', () => {
  const html = (): string => read('noscript.html')

  it('is plain text and one link to the download, with no script, style or handler', () => {
    expect(html().trim()).toMatch(/^<noscript>[^]*<\/noscript>$/)
    expect(html()).not.toMatch(/<script|<style|<link|<img|<iframe|\sstyle=|\son[a-z]+=|javascript:/i)
    expect(html().match(/href="([^"]*)"/g)).toEqual([`href="${DOWNLOAD}"`])
    expect(html()).toContain('rel="noreferrer"')
    expect(html()).toContain('referrerpolicy="no-referrer"')
    expect(html()).toContain('Download Orivon')
  })
})
