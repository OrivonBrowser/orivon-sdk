import { bodyOf } from '../../src/session/wire/message.js'
import { describe, expect, it, vi } from 'vitest'
import type { NoticeEvent, SessionHost, Settings } from '../../src/session/host.js'
import { createSession, PORTAL, sessionEnvironment } from '../../src/session/session.js'
import { filterOf } from '../../src/session/portal/files.js'
import { openable, fileUri } from '../../src/session/portal/uri.js'
import { Variant, vb, vs, vu, type Value } from '../../src/session/wire/values.js'
import { Client } from './client.js'

const PATH = '/org/freedesktop/portal/desktop'
const portal = (c: Client, iface: string, member: string, signature = '', values: readonly Value[] = []) =>
  c.call(PORTAL, PATH, `org.freedesktop.portal.${iface}`, member, signature, values)

function fake () {
  const settings: Settings = { colorScheme: 2, highContrast: false, reducedMotion: false, font: 'F 11', monospaceFont: 'M 11', textScale: 1 }
  let changed: (s: Settings) => void = () => {}
  const notices: { id: string, told: (e: NoticeEvent) => void }[] = []
  const host = {
    openFiles: vi.fn(async () => ['/orivon/picked/ab/a b.txt'] as string[] | undefined),
    saveFile: vi.fn(async () => undefined as string | undefined),
    saveFiles: vi.fn(async (r: { names: string[] }) => r.names.map((n) => `/orivon/picked/d/${n}`)),
    openUri: vi.fn(async () => true),
    notify: vi.fn((n: { id: string }, told: (e: NoticeEvent) => void) => { notices.push({ id: n.id, told }) }),
    closeNotification: vi.fn(),
    keepAwake: vi.fn(() => release),
    settings: () => settings,
    onSettings: (l: (s: Settings) => void) => { changed = l }
  } satisfies SessionHost
  const release = vi.fn()
  const session = createSession(host, { report: () => {} })
  return { host, session, release, notices, change: (s: Partial<Settings>) => changed({ ...settings, ...s }) }
}

const start = async () => {
  const f = fake()
  return { ...f, c: await new Client(f.session).hello() }
}

/** The request's answer, on the path the call gave. */
async function response (c: Client, handle: Value): Promise<[number, Map<string, Variant>]> {
  const message = await c.until(() => c.received.find((m) => m.member === 'Response' && m.path === handle))
  return bodyOf(message) as [number, Map<string, Variant>]
}

describe('FileChooser', () => {
  it('answers the request at the path the caller can know ahead, after the reply', async () => {
    const { c, host } = await start()
    const [handle] = await portal(c, 'FileChooser', 'OpenFile', 'ssa{sv}', ['', 'Open', new Map([['handle_token', vs('t1')], ['multiple', vb(true)]])])
    expect(handle).toBe(`${PATH}/request/${c.unique.slice(1).replace('.', '_')}/t1`)
    const [code, results] = await response(c, handle as Value)
    expect(code).toBe(0)
    expect(results.get('uris')?.value).toEqual(['file:///orivon/picked/ab/a%20b.txt'])
    expect((host.openFiles.mock.calls[0] as unknown[])[0]).toMatchObject({ title: 'Open', multiple: true, directory: false })
    expect(c.received.findIndex((m) => m.member === 'Response')).toBeGreaterThan(0)
  })

  it('says cancelled, and failed, rather than nothing', async () => {
    const { c, host } = await start()
    const [first] = await portal(c, 'FileChooser', 'SaveFile', 'ssa{sv}', ['', 'Save', new Map([['current_name', vs('n.txt')]])])
    // GTK reads `uris` whatever the code, and ends with SIGSEGV where it is not there: xdg-desktop-portal always sends it.
    const [code, results] = await response(c, first as Value)
    expect([code, results.get('uris')?.value]).toEqual([1, []])
    host.openFiles.mockRejectedValueOnce(new Error('no fs'))
    const [second] = await portal(c, 'FileChooser', 'OpenFile', 'ssa{sv}', ['', 'Open', new Map()])
    const [failed, none] = await response(c, second as Value)
    expect([failed, none.get('uris')?.value]).toEqual([2, []])
  })

  it('gives the save picker the filters and the file named, and answers the filter used', async () => {
    const { c, host } = await start()
    host.saveFile.mockResolvedValueOnce('/orivon/picked/ab/report.txt')
    const text = ['Text', [[0, '*.txt'], [0, '*.md']]] as const
    const any = ['Any', [[0, '*']]] as const
    const [handle] = await portal(c, 'FileChooser', 'SaveFile', 'ssa{sv}', ['', 'Save', new Map<string, Variant>([
      ['filters', new Variant('a(sa(us))', [any, text] as unknown as Value)],
      ['current_filter', new Variant('(sa(us))', text as unknown as Value)],
      ['current_file', new Variant('ay', new TextEncoder().encode('/tmp/dir/report.txt\0'))]])])
    const [code, results] = await response(c, handle as Value)
    expect(code).toBe(0)
    expect(results.get('current_filter')?.value).toEqual(['Text', [[0, '*.txt'], [0, '*.md']]])
    // The one chosen comes first, so that the picker starts on it.
    expect((host.saveFile.mock.calls[0] as unknown[])[0]).toMatchObject({
      name: 'report.txt', filters: [{ name: 'Text', extensions: ['txt', 'md'] }, { name: 'Any', extensions: [] }]
    })
  })

  it('saves several files into the chosen folder', async () => {
    const { c } = await start()
    const names = [new TextEncoder().encode('a\0'), new TextEncoder().encode('b\0')]
    const [handle] = await portal(c, 'FileChooser', 'SaveFiles', 'ssa{sv}', ['', 'Save', new Map([['files', new Variant('aay', names)]])])
    expect((await response(c, handle as Value))[1].get('uris')?.value).toEqual(['file:///orivon/picked/d/a', 'file:///orivon/picked/d/b'])
    await expect(portal(c, 'FileChooser', 'SaveFiles', 'ssa{sv}', ['', 'Save', new Map([['files', new Variant('aay', [new TextEncoder().encode('../x\0')])]])])).rejects.toThrow('InvalidArgs')
    await expect(portal(c, 'FileChooser', 'SaveFiles', 'ssa{sv}', ['', 'Save', new Map([['files', new Variant('aay', [new TextEncoder().encode('..\0')])]])])).rejects.toThrow('InvalidArgs')
  })

  it('answers a program\'s choices with their defaults, the picker showing none', async () => {
    const { c } = await start()
    const choices = [['enc', 'Encoding', [['utf8', 'UTF-8'], ['latin1', 'Latin 1']], 'latin1'], ['bom', 'Mark', [], ''], ['eol', 'Ends', [['lf', 'LF']], '']]
    const [handle] = await portal(c, 'FileChooser', 'OpenFile', 'ssa{sv}', ['', 'Open', new Map([['choices', new Variant('a(ssa(ss)s)', choices)]])])
    const [, results] = await response(c, handle as Value) as [number, Map<Value, Variant>]
    expect(results.get('choices')?.value).toEqual([['enc', 'latin1'], ['bom', 'false'], ['eol', 'lf']])
  })

  it('shows one picker at a time and answers nothing once closed', async () => {
    const { c, host } = await start()
    let finish: (v: string[] | undefined) => void = () => {}
    host.openFiles.mockImplementation(async () => await new Promise((resolve) => { finish = resolve }))
    const [a] = await portal(c, 'FileChooser', 'OpenFile', 'ssa{sv}', ['', 'A', new Map()])
    const [b] = await portal(c, 'FileChooser', 'OpenFile', 'ssa{sv}', ['', 'B', new Map()])
    await vi.waitFor(() => expect(host.openFiles).toHaveBeenCalledTimes(1))
    await c.call(PORTAL, b as string, 'org.freedesktop.portal.Request', 'Close')
    finish(undefined)
    await response(c, a as Value)
    expect(host.openFiles).toHaveBeenCalledTimes(1)
    expect(c.received.some((m) => m.path === b)).toBe(false)
  })

  it('reads the globs of filters', () => {
    expect(filterOf(['Images', [[0, '*.png'], [0, '*.[Jj][Pp][Gg]']]])).toEqual({ name: 'Images', extensions: ['png', 'jpg'] })
    expect(filterOf(['Text', [[1, 'text/plain']]]).extensions).toEqual([])
  })
})

describe('OpenURI', () => {
  it('opens web and mail addresses and no file', async () => {
    const { c, host } = await start()
    const open = async (uri: string) => (await response(c, (await portal(c, 'OpenURI', 'OpenURI', 'ssa{sv}', ['', uri, new Map()]))[0] as Value))[0]
    expect(await open('https://example.com/')).toBe(0)
    expect(await open('file:///etc/passwd')).toBe(2)
    expect(await open('javascript:alert(1)')).toBe(2)
    expect(host.openUri).toHaveBeenCalledTimes(1)
    expect(openable('mailto:a@b.c')).toBe(true)
    expect(fileUri('/a #?/b')).toBe('file:///a%20%23%3F/b')
  })
})

describe('who asks for a picker', () => {
  it('is told to the page by the number of its program', async () => {
    const f = fake()
    const c = await new Client(f.session, 7).hello()
    await response(c, (await portal(c, 'FileChooser', 'OpenFile', 'ssa{sv}', ['', 'Open', new Map()]))[0] as Value)
    await response(c, (await portal(c, 'FileChooser', 'SaveFile', 'ssa{sv}', ['', 'Save', new Map()]))[0] as Value)
    expect([f.host.openFiles, f.host.saveFile].map((method) => (method.mock.calls[0] as unknown[])[2])).toEqual([7, 7])
  })
})

describe('who asks to open an address', () => {
  it('is told to the page by the number of its program', async () => {
    const f = fake()
    const c = await new Client(f.session, 7).hello()
    await response(c, (await portal(c, 'OpenURI', 'OpenURI', 'ssa{sv}', ['', 'https://example.com/', new Map()]))[0] as Value)
    expect((f.host.openUri.mock.calls[0] as unknown[])[2]).toBe(7)
  })
})

describe('Settings', () => {
  it('reads them and tells only what changed', async () => {
    const { c, change } = await start()
    await c.call('org.freedesktop.DBus', '/org/freedesktop/DBus', 'org.freedesktop.DBus', 'AddMatch', 's', ["type='signal',member='SettingChanged'"])
    const [all] = await portal(c, 'Settings', 'ReadAll', 'as', [['org.freedesktop.*']])
    expect([...(all as Map<string, unknown>).keys()]).toEqual(['org.freedesktop.appearance'])
    const [value] = await portal(c, 'Settings', 'ReadOne', 'ss', ['org.freedesktop.appearance', 'color-scheme'])
    expect(value).toEqual(vu(2))
    const [old] = await portal(c, 'Settings', 'Read', 'ss', ['org.freedesktop.appearance', 'color-scheme'])
    expect(old).toEqual(new Variant('v', vu(2)))
    change({ colorScheme: 1 })
    const seen: string[] = []
    while (seen.length < 3) seen.push((await c.signal('SettingChanged'))[1] as string)
    expect(seen.sort()).toEqual(['color-scheme', 'color-scheme', 'gtk-theme'])
    await expect(portal(c, 'Settings', 'ReadOne', 'ss', ['x', 'y'])).rejects.toThrow('NotFound')
  })

  it('names no input method module, so that GTK 4 takes the display\'s and shows what is composed', async () => {
    const { c } = await start()
    expect((await portal(c, 'Settings', 'ReadOne', 'ss', ['org.gnome.desktop.interface', 'gtk-im-module']))[0]).toEqual(new Variant('s', ''))
  })

  it('names the high contrast theme, light and dark, which is what GTK 3 reads', async () => {
    const { c, change } = await start()
    const theme = async (): Promise<unknown> => (await portal(c, 'Settings', 'ReadOne', 'ss', ['org.gnome.desktop.interface', 'gtk-theme']))[0]
    change({ highContrast: true })
    expect(await theme()).toEqual(new Variant('s', 'HighContrast'))
    change({ highContrast: true, colorScheme: 1 })
    expect(await theme()).toEqual(new Variant('s', 'HighContrastInverse'))
    change({ colorScheme: 1 })
    expect(await theme()).toEqual(new Variant('s', 'Adwaita-dark'))
  })
})

describe('notifications and inhibit', () => {
  it('shows, reports the click and the close', async () => {
    const { c, notices, host } = await start()
    const notify = async (replaces: number) => (await c.call('org.freedesktop.Notifications', '/org/freedesktop/Notifications', 'org.freedesktop.Notifications', 'Notify', 'susssasa{sv}i',
      ['app', replaces, '', 'S', 'B', ['default', 'Open'], new Map(), -1]))[0] as number
    const id = await notify(0)
    notices[0]?.told({ type: 'clicked' })
    expect(await c.signal('ActionInvoked')).toEqual([id, 'default'])
    await c.call('org.freedesktop.Notifications', '/org/freedesktop/Notifications', 'org.freedesktop.Notifications', 'CloseNotification', 'u', [id])
    expect(await c.signal('NotificationClosed')).toEqual([id, 3])
    expect(host.closeNotification).toHaveBeenCalledWith(notices[0]?.id)
    await portal(c, 'Notification', 'AddNotification', 'sa{sv}', ['x', new Map([['title', vs('T')], ['default-action', vs('open')]])])
    notices[1]?.told({ type: 'clicked' })
    expect(await c.signal('ActionInvoked')).toEqual(['x', 'open', []])
  })

  it('runs an app. action on the program\'s own object, with its target', async () => {
    const { c, notices } = await start()
    await c.call('org.freedesktop.DBus', '/org/freedesktop/DBus', 'org.freedesktop.DBus', 'RequestName', 'su', ['org.probe.my-app', 0])
    await portal(c, 'Notification', 'AddNotification', 'sa{sv}', ['x', new Map([['title', vs('T')], ['default-action', vs('app.open')], ['default-action-target', new Variant('v', vs('t'))]])])
    notices[0]?.told({ type: 'clicked' })
    const call = await c.until(() => c.received.find((m) => m.member === 'ActivateAction'))
    expect([call.path, call.interface, call.signature]).toEqual(['/org/probe/my_app', 'org.freedesktop.Application', 'sava{sv}'])
    expect((bodyOf(call)[0])).toBe('open')
  })

  it('takes no button for a click, and ends one whose time is over', async () => {
    const { c, notices, host } = await start()
    const notify = async (actions: string[], timeout: number) => (await c.call('org.freedesktop.Notifications', '/org/freedesktop/Notifications', 'org.freedesktop.Notifications', 'Notify', 'susssasa{sv}i',
      ['app', 0, '', 'S', 'B', actions, new Map(), timeout]))[0] as number
    await notify(['delete', 'Delete'], -1)
    notices[0]?.told({ type: 'clicked' })
    const timed = await notify([], 20)
    expect(await c.signal('NotificationClosed')).toEqual([timed, 1])
    expect(host.closeNotification).toHaveBeenCalledWith(notices[1]?.id)
    expect(c.received.some((m) => m.member === 'ActionInvoked')).toBe(false)
  })

  it('keeps the screen awake until the request is closed or the program is gone', async () => {
    const { c, host, release } = await start()
    const [handle] = await portal(c, 'Inhibit', 'Inhibit', 'sua{sv}', ['', 8, new Map()])
    await response(c, handle as Value)
    expect(host.keepAwake).toHaveBeenCalled()
    expect(release).not.toHaveBeenCalled()
    c.tell({ type: 'close', connection: c.id })
    expect(release).toHaveBeenCalled()
  })

  it('refuses a screenshot at once', async () => {
    const { c } = await start()
    const [handle] = await portal(c, 'Screenshot', 'Screenshot', 'sa{sv}', ['', new Map()])
    expect((await response(c, handle as Value))[0]).toBe(2)
  })

  it('refuses printing with a sentence the person is shown', async () => {
    const { c } = await start()
    await expect(portal(c, 'Print', 'PreparePrint', 'ssa{sv}a{sv}a{sv}', ['', 'Print', new Map(), new Map(), new Map()])).rejects.toThrow('org.freedesktop.portal.Error.NotAllowed')
  })

  it('tells a program there is no proxy', async () => {
    const { c } = await start()
    expect(await portal(c, 'ProxyResolver', 'Lookup', 's', ['https://example.org/'])).toEqual([['direct://']])
  })

  it('has no portal when asked for none', async () => {
    const session = createSession(fake().host, { portal: false, report: () => {} })
    const c = await new Client(session).hello()
    await expect(portal(c, 'Settings', 'ReadAll', 'as', [[]])).rejects.toThrow('ServiceUnknown')
    expect(sessionEnvironment(false)).not.toHaveProperty('GTK_USE_PORTAL')
  })
})

describe('many notifications of one program', () => {
  it('take the place of its own, not of another program\'s', async () => {
    const { session, notices, host, c } = await start()
    const other = await new Client(session).hello()
    const note = (from: Client, id: string): Promise<Value[]> => portal(from, 'Notification', 'AddNotification', 'sa{sv}', [id, new Map([['title', vs(id)]])])
    await note(other, 'mine')
    for (let i = 0; i < 70; i++) await note(c, `n${i}`)
    expect(host.closeNotification).toHaveBeenCalled()
    expect(host.closeNotification).not.toHaveBeenCalledWith(notices[0]?.id)
  })
})

describe('Email', () => {
  it('opens a letter as a mailto address', async () => {
    const { c, host } = await start()
    const [handle] = await portal(c, 'Email', 'ComposeEmail', 'sa{sv}', ['', new Map([['address', vs('a@b.org')], ['subject', vs('one two')], ['body', vs('x&y')]])])
    expect((await response(c, handle as Value))[0]).toBe(0)
    expect(host.openUri).toHaveBeenCalledWith('mailto:a@b.org?subject=one%20two&body=x%26y', expect.anything(), 0)
  })

  it('tells Qt to ask the portal for addresses', () => {
    expect(sessionEnvironment()).toHaveProperty('SNAP', '')
    expect(sessionEnvironment(false)).not.toHaveProperty('SNAP')
  })
})

describe('NetworkMonitor', () => {
  it('says there is a network, which a missing portal would deny', async () => {
    const { c } = await start()
    const [status] = await portal(c, 'NetworkMonitor', 'GetStatus')
    const map = status as Map<string, Variant>
    expect([map.get('available')?.value, map.get('connectivity')?.value]).toEqual([true, 4])
  })
})
