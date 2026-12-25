import { describe, expect, it } from 'vitest'
import vm from 'node:vm'
import { CORE_SOURCE, loadScript } from './gate-harness.ts'
import type { Core } from './gate-harness.ts'

// A site that carries the gate never changes again, so what the served file may contain is held as a list of things it may not.

describe('the served file', () => {
  it('is one classic script: it parses as one, with no import, no export and no require', () => {
    expect(() => new vm.Script(CORE_SOURCE)).not.toThrow()
    expect(CORE_SOURCE).not.toMatch(/^\s*import[\s({]/m)
    expect(CORE_SOURCE).not.toMatch(/^\s*export\s/m)
    expect(CORE_SOURCE).not.toMatch(/\brequire\s*\(/)
    expect(CORE_SOURCE).not.toMatch(/\bimport\s*\(/)
  })

  it('is ASCII, so it reads the same whatever encoding a host serves it with', () => {
    expect([...CORE_SOURCE].filter((char) => char.charCodeAt(0) > 127)).toEqual([])
  })

  it('writes no markup, runs no text as code and asks nobody for anything', () => {
    for (const forbidden of [/innerHTML/, /outerHTML/, /insertAdjacentHTML/, /document\.write/, /\beval\s*\(/, /new Function/, /\bfetch\s*\(/, /XMLHttpRequest/, /sendBeacon/, /WebSocket/, /EventSource/, /importScripts/, /\bimport\.meta/]) {
      expect(CORE_SOURCE, String(forbidden)).not.toMatch(forbidden)
    }
  })

  it('reads nothing about the browser or the system itself: what the browser says of its system is handed to `systemOf`', () => {
    for (const forbidden of [/navigator/, /\blocalStorage\b/, /\bcookie\b/, /\.href\b/, /\blocation\./]) {
      expect(CORE_SOURCE, String(forbidden)).not.toMatch(forbidden)
    }
  })

  it('holds fixed forms and no other address: the link, the download address and the newest installers by names that hold no version', () => {
    // Comments may speak of the forms; the code holds each once.
    const code = CORE_SOURCE.split('\n').filter((line) => !/^\s*(?:\/\/|\/\*|\*)/.test(line)).join('\n')
    expect(code.match(/https?:\/\/[^\s'"`)]*/g)).toEqual(['https://latest.orivonstack.com/', 'https://latest.orivonstack.eth.limo/'])
    expect(code.match(/orivon:[a-z]+\?[a-z]+=/g)).toEqual(['orivon:open?u='])
    expect(code.match(/#open=/g)).toHaveLength(1)
    expect(code.match(/[\w.-]+\.(?:exe|msi|dmg|pkg|deb|rpm|AppImage|zip)\b/g)).toEqual(['Orivon-Setup-latest-x64.exe', 'Orivon-latest-arm64.dmg', 'Orivon-latest-x64.dmg', 'orivon_latest_amd64.deb'])
  })
})

describe('what running it leaves behind', () => {
  it('is nothing on the page: no global is added, whatever the script holds in its own scope', () => {
    const script = loadScript()
    expect(script.after).toEqual(script.before)
  })

  it('runs twice in two pages without one touching the other', () => {
    const one = loadScript()
    const two = loadScript()
    expect(one.take()).toBeDefined()
    expect(two.take()).toBeDefined()
    expect(one.take()).toBeUndefined()
  })
})

describe('the hand-off to the second script', () => {
  it('waits for it, serves it once and then is gone: the functions are out of reach of the site\'s own scripts', () => {
    const script = loadScript()
    expect(script.listeners()).toBe(1)
    const core = script.take()
    expect(core).toBeDefined()
    expect(script.listeners()).toBe(0)
    expect(script.take()).toBeUndefined()
  })

  it('is not used up by an event that carries nothing to put them in', () => {
    const script = loadScript()
    for (const detail of [undefined, null, 5, 'x']) script.dispatch(detail)
    expect(script.listeners()).toBe(1)
    expect(script.take()).toBeDefined()
  })

  it('does not hand them to a detail that already holds one', () => {
    const script = loadScript()
    const mine = { core: 'mine' }
    script.dispatch(mine)
    expect(mine.core).toBe('mine')
  })

  it('hands over a frozen set of functions, so nothing the second script or a later one does can change them', () => {
    const core = loadScript().take() as Core
    expect(Object.isFrozen(core)).toBe(true)
    expect(Object.isFrozen(core.WORDS)).toBe(true)
    expect(() => { (core as unknown as Record<string, unknown>).decide = () => 'none' }).toThrow()
    expect(Object.keys(core).sort()).toEqual([
      'DOWNLOAD', 'INSTALLERS', 'LINK', 'WAIT_MS', 'WORDS', 'configOf', 'createMachine', 'createMemory', 'decide', 'downloadFor', 'inOrivon', 'installerFor', 'isFramed', 'isLocal', 'linkFor', 'mountOf', 'nameOf', 'reduce', 'systemOf', 'targetOf', 'viewOf'
    ])
  })

  it('is silent where there is no document, as in a page the browser is still building', () => {
    expect(() => vm.runInContext(CORE_SOURCE, vm.createContext({}))).not.toThrow()
  })
})
