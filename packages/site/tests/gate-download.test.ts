import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadPage, pressable } from './gate-dom.ts'
import type { Page, PageOptions } from './gate-dom.ts'
import { sharedCore } from './gate-harness.ts'

// Download Orivon on a computer starts the newest installer of its system, from the folder that keeps it under a name that holds no
// version, and the page stays and says what comes next. A phone, a tablet or a system the gate cannot tell still goes to the download
// address, which has no package to install there.

const core = sharedCore()
const words = core.WORDS as Record<string, string>
const NAMED = 'https://vitalik.eth.limo/'
const PLAIN = 'https://example.com/about'
const OPEN = 'orivon:open?u=vitalik.eth'
const DOWNLOAD = 'https://latest.orivonstack.com/'
const LATEST = 'https://latest.orivonstack.eth.limo/'
const INSTALLER = { windows: `${LATEST}Orivon-Setup-latest-x64.exe`, mac: `${LATEST}Orivon-latest-arm64.dmg`, intel: `${LATEST}Orivon-latest-x64.dmg`, linux: `${LATEST}orivon_latest_amd64.deb` }
const AGENT = {
  windows: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36',
  mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
  macChrome: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36',
  linux: 'Mozilla/5.0 (X11; Linux x86_64; rv:150.0) Gecko/20100101 Firefox/150.0',
  linuxChrome: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36',
  chromebook: 'Mozilla/5.0 (X11; CrOS x86_64 15000.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36',
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  android: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Mobile Safari/537.36',
  androidTablet: 'Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36',
  haiku: 'Mozilla/5.0 (Haiku; x86_64; rv:150.0) Gecko/20100101 Firefox/150.0'
}

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

function shown (options: PageOptions = {}): Page {
  const page = loadPage({ address: NAMED, ...options })
  if (page.document.querySelector('plaintext') === null) page.parse()
  page.settle()
  return page
}

const labels = (page: Page): string[] => page.controls().map((control) => `${control.id ?? '?'}:${control.text}`)
const state = (page: Page): string | null | undefined => page.box()?.getAttribute('data-state')

/** Opens, as a visitor does, and lets the page lose the focus, as it does when Orivon takes over: the page then offers the download. */
function opened (page: Page): Page {
  pressable(page, 'open').click()
  page.flush()
  page.windowEvent('blur')
  page.flush()
  return page
}

describe('the system the browser says it runs on', () => {
  it.each([
    ['Windows', { agent: AGENT.windows }, 'windows'],
    ['Windows, named by its platform alone', { agent: 'Mozilla/5.0', platform: 'Windows' }, 'windows'],
    ['a Mac in Safari', { agent: AGENT.mac }, 'mac'],
    ['a Mac in Chrome, which names macOS as its platform', { agent: AGENT.macChrome, platform: 'macOS' }, 'mac'],
    ['Linux', { agent: AGENT.linux }, 'linux'],
    ['a Chromebook', { agent: AGENT.chromebook }, 'linux'],
    ['an iPhone', { agent: AGENT.iphone }, 'phone'],
    ['an Android phone', { agent: AGENT.android }, 'phone'],
    ['an Android tablet, whose agent has no Mobi', { agent: AGENT.androidTablet }, 'phone'],
    ['an iPad that names itself a Mac and has touch points', { agent: AGENT.mac, touch: 5 }, 'phone'],
    ['a browser that says it is mobile', { agent: AGENT.windows, mobile: true }, 'phone'],
    ['a browser whose platform alone says Android, as one that asks for the desktop site', { agent: AGENT.linuxChrome, platform: 'Android' }, 'unknown'],
    ['a system it does not know', { agent: AGENT.haiku }, 'unknown'],
    ['a browser that says nothing', {}, 'unknown']
  ] as Array<[string, Parameters<typeof core.systemOf>[0], string]>)('reads %s', (_name, device, expected) => {
    expect(core.systemOf(device)).toBe(expected)
  })

  it('keeps a computer with a touch screen a computer', () => {
    expect(core.systemOf({ agent: AGENT.windows, touch: 10 })).toBe('windows')
    expect(core.systemOf({ agent: AGENT.linux, touch: 10 })).toBe('linux')
  })
})

describe('the installer of each system', () => {
  it('is the newest one, by the name that holds no version, in the folder that keeps them', () => {
    expect(core.INSTALLERS).toBe(LATEST)
    expect(core.installerFor('windows')).toBe(INSTALLER.windows)
    expect(core.installerFor('mac')).toBe(INSTALLER.mac)
    expect(core.installerFor('linux')).toBe(INSTALLER.linux)
  })

  it('is the Intel one only for a Mac whose browser says its processor is x86, and the Apple silicon one for any other Mac', () => {
    expect(core.installerFor('mac', 'x86')).toBe(INSTALLER.intel)
    for (const arch of ['arm', '', undefined, 'x86_64']) expect(core.installerFor('mac', arch), String(arch)).toBe(INSTALLER.mac)
    expect(core.installerFor('windows', 'arm')).toBe(INSTALLER.windows)
    expect(core.installerFor('linux', 'x86')).toBe(INSTALLER.linux)
  })

  it('is none for a phone, a system it cannot tell, or a name it does not hold', () => {
    for (const system of ['phone', 'unknown', '', 'constructor', 'mac-x86', undefined]) expect(core.installerFor(system as string), String(system)).toBeUndefined()
  })
})

describe('Download Orivon on a computer', () => {
  it.each([
    ['Windows', { userAgent: AGENT.windows }, INSTALLER.windows],
    ['a Mac', { userAgent: AGENT.mac }, INSTALLER.mac],
    ['Linux', { userAgent: AGENT.linux }, INSTALLER.linux]
  ] as Array<[string, PageOptions, string]>)('on %s is a link to the newest installer, followed with no referrer, and the page stays', (_name, options, installer) => {
    for (const page of [shown({ address: PLAIN, ...options }), opened(shown(options))]) {
      const download = page.controls().find((control) => control.id === 'download')
      expect(download).toMatchObject({ tag: 'a', href: installer, rel: 'noreferrer', referrerpolicy: 'no-referrer' })
      pressable(page, 'download').click()
      expect(page.world.navigations.at(-1)).toEqual({ href: installer, rel: 'noreferrer', referrerpolicy: 'no-referrer' })
      page.flush()
      expect(state(page)).toBe('downloading')
      expect(page.host()?.isConnected).toBe(true)
      expect(page.world.reloads).toBe(0)
      expect(page.world.errors).toEqual([])
    }
  })

  it('on a Mac whose browser says it is an Intel one is the Intel installer, once the browser has answered', async () => {
    const page = shown({ address: PLAIN, userAgent: AGENT.macChrome, platform: 'macOS', architecture: 'x86' })
    await vi.advanceTimersByTimeAsync(0)
    pressable(page, 'download').click()
    expect(page.world.navigations.at(-1)?.href).toBe(INSTALLER.intel)
  })

  it('on a Mac whose browser says it is Apple silicon, refuses to say, or cannot be asked, is the Apple silicon installer', async () => {
    for (const options of [{ platform: 'macOS', architecture: 'arm' }, { platform: 'macOS', architecture: 'refused' }, {}] as PageOptions[]) {
      const page = shown({ address: PLAIN, userAgent: AGENT.macChrome, ...options })
      await vi.advanceTimersByTimeAsync(0)
      pressable(page, 'download').click()
      expect(page.world.navigations.at(-1)?.href, JSON.stringify(options)).toBe(INSTALLER.mac)
      expect(page.world.errors).toEqual([])
    }
  })

  it('asks a browser for its processor only on a Mac: elsewhere the answer changes nothing', async () => {
    const page = shown({ address: PLAIN, userAgent: AGENT.windows, platform: 'Windows', architecture: 'x86' })
    await vi.advanceTimersByTimeAsync(0)
    pressable(page, 'download').click()
    expect(page.world.navigations.at(-1)?.href).toBe(INSTALLER.windows)
  })
})

describe('a phone, a tablet or a system the gate cannot tell', () => {
  it.each([
    ['an iPhone', { userAgent: AGENT.iphone }],
    ['an Android phone', { userAgent: AGENT.android }],
    ['an iPad that names itself a Mac', { userAgent: AGENT.mac, touchPoints: 5 }],
    ['a browser that says it is mobile', { mobile: true }]
  ] as Array<[string, PageOptions]>)('on %s still goes to the download address that names the link, and leaves', (_name, options) => {
    const page = shown(options)
    expect(labels(page)).toEqual(['download:Download Orivon', 'continue:Continue in this browser'])
    expect(page.controls()[0]).toMatchObject({ tag: 'a', href: `${DOWNLOAD}#open=vitalik.eth`, rel: 'noreferrer', referrerpolicy: 'no-referrer' })
    pressable(page, 'download').click()
    expect(page.world.navigations.at(-1)).toEqual({ href: `${DOWNLOAD}#open=vitalik.eth`, rel: 'noreferrer', referrerpolicy: 'no-referrer' })
    page.flush()
    expect(state(page), 'no download started here, so the page does not say one has').toBe('idle')
  })

  it('on a computer it cannot tell goes to the download address too, from the page that asks Nothing happened?', () => {
    const page = opened(shown({ userAgent: AGENT.haiku }))
    expect(page.controls()[0]).toMatchObject({ id: 'download', href: `${DOWNLOAD}#open=vitalik.eth`, rel: 'noreferrer', referrerpolicy: 'no-referrer' })
    pressable(page, 'download').click()
    page.flush()
    expect(state(page)).toBe('opened')
    expect(shown({ address: PLAIN, userAgent: AGENT.haiku }).controls()[0]?.href).toBe(DOWNLOAD)
  })
})

describe('the page once the download has started', () => {
  it('holds the words the page says', () => {
    expect(words.downloading).toBe('Your download has started. Once Orivon is installed, press Open in Orivon.')
    expect(words.downloadingAddress).toBe("Your download has started. Once Orivon is installed, open this page's address in it.")
  })

  it('says to press Open in Orivon once it is installed, and offers it, the orivon: link, before Continue', () => {
    const page = opened(shown())
    pressable(page, 'download').click()
    page.flush()
    expect(page.status()).toEqual({ line: words.downloading, hint: '' })
    expect(labels(page)).toEqual(['open:Open in Orivon', 'continue:Continue'])
    expect(page.controls()[0]).toMatchObject({ tag: 'a', href: OPEN, className: 'primary', rel: null })
    expect(page.all().find((node) => node.getAttribute('class') === 'note')?.textContent).toBe('')
    pressable(page, 'open').click()
    page.flush()
    expect(page.world.navigations.at(-1)?.href).toBe(OPEN)
    expect(page.status().line).toBe(words.opening)
  })

  it('says to open the address in Orivon where it has no link, offers the copy before Continue, and says when it is copied', async () => {
    const page = shown({ address: PLAIN })
    pressable(page, 'download').click()
    page.flush()
    expect(page.status()).toEqual({ line: words.downloadingAddress, hint: '' })
    expect(labels(page)).toEqual(['copy:Copy this address', 'continue:Continue'])
    pressable(page, 'copy').click()
    await vi.advanceTimersByTimeAsync(0)
    expect(page.world.copied).toEqual([PLAIN])
    expect(page.status()).toEqual({ line: words.downloadingAddress, hint: words.copied })
    pressable(page, 'continue').click()
    expect(page.world.reloads).toBe(1)
  })

  it('says the same on the card, which keeps its controls but Continue', () => {
    const page = shown({ address: PLAIN, data: { mode: 'card' } })
    pressable(page, 'download').click()
    page.flush()
    expect(page.status().line).toBe(words.downloadingAddress)
    expect(labels(page)).toEqual(['copy:Copy this address'])
  })
})
