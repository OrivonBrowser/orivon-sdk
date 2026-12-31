// `openDisplay`: a canvas in an element, one display Worker for every program started on it.

import { spawn, type ChildProcess, type SpawnOptions } from 'node:child_process'
import type { InputEvent } from '../seams.js'
import { chromeOf } from './chrome.js'
import { clipboardOf } from './clipboard.js'
import { appStore, droppedUris, type Store, storeDropped, taken as takenFrom } from './drop.js'
import { sessionEnvironment } from '../session/session.js'
import { sessionService } from '../session/page/service.js'
import { FILES_REFUSED, filesRefused } from './allowed.js'
import { appOf } from './app.js'
import { PATHS, PROGRAM_ENV } from './env.js'
import { askBeforeLeaving } from './leaving.js'
import { lines } from './lines.js'
import { ownFiles } from './own-files.js'
import { gpuQuestion } from './gpu-ask.js'
import { soundService } from '../sound/service.ts'
import { furnish } from './home.js'
import { gamepads } from './input/gamepad.js'
import { Keyboard, time } from './input/keyboard.js'
import { listenPointer } from './input/pointer.js'
import { textField } from './input/text.js'
import type { FromDisplay, ToDisplay } from './protocol.js'
import { minimizedRow } from './minimized.js'
import { watchSize, whenSized } from './size.js'
import { ended, loading, statusOf } from './status.js'
import { started } from '../steady.js'

/** A service of the page besides the display, listening at a path of its own for every program. */
export interface Service {
  path: string
  connect (port: MessagePort, program: number, page: ServicePage): void
  ended? (program: number): void
  /** A press or a key of the person, which a browser asks for before it plays sound or opens a picker. */
  gesture? (): void
}

/** What a service may ask of the page. */
export interface ServicePage {
  open (url: string): void
  /** Whether the keyboard belongs to this program. */
  holds (program: number): boolean
}

export interface DisplayOptions {
  /** The element the windows fill; the whole page where none is named. */
  parent?: HTMLElement
  /** Whether the focused window's title becomes the tab's. */
  title?: boolean
  /** The display Worker's script, where it is not the one the site serves. */
  workerUrl?: string | URL
  /** More services of the page, each at a path of its own. */
  services?: readonly Service[]
  /** The session bus: the portals a program's file dialogs and notifications go through. On unless false. */
  bus?: boolean
  /** A file or folder the person drops is given to the program as theirs, not copied. On unless false. */
  ownFiles?: boolean
  /**
   * Sound for the programs, through a PulseAudio server of the page's own, started when a program built with libpulse or
   * ALSA first connects. On unless false, or unless a service already listens at its path.
   */
  sound?: boolean
  store?: Store
  /**
   * The browser asks before the tab is reloaded or closed while a program runs: it is ended with what it had not saved.
   * On unless false, and never on a page `orivon-sdk start` reloads after a change.
   */
  askBeforeLeaving?: boolean
  /** How a dropped file or folder is named to the program, in place of the way the page has of its own. */
  own?: (handle: object) => Promise<string>
}

/** A file of the site the program sees. With `size` it is there at once and fetched when first opened. */
export interface ProgramFile {
  path: string
  url?: string
  sha256: string
  size?: number
  mtime?: number
  executable?: boolean
  pieces?: { size: number, parts: { url: string, sha256: string }[] }
  /** The file is bytes of a pack of `packs`. */
  in?: { pack: string, offset: number }
}

/** A file of the site that carries others, which the program does not see. */
export type ProgramPack = Pick<ProgramFile, 'path' | 'url' | 'sha256' | 'pieces'> & { size: number }

export interface ProgramOptions {
  /** The SHA-256 of the program's bytes, in hex: nothing else is run. */
  sha256: string
  /** Where a gzip copy of the program is served. */
  gzip?: string
  /** The site holds that copy alone: nothing is served at the program's own path. */
  gzipOnly?: boolean
  /** What the program reads as its own name, argv[0]. */
  argv0?: string
  files?: readonly ProgramFile[]
  packs?: readonly ProgramPack[]
  /** Which of the files with a `size` to fetch before the program opens them: `path`, or `path#piece`. */
  ahead?: readonly string[]
  env?: Readonly<Record<string, string>>
  cwd?: string
}

export interface Display {
  readonly element: HTMLElement
  readonly canvas: HTMLCanvasElement
  spawn (program: string, args: readonly string[], options: ProgramOptions): ChildProcess
  /** Starts the program the site was built with: what `/orivon-linux/app.json` names. */
  start (): Promise<ChildProcess>
  close (): void
}

const PROGRAMS = '/orivon-linux/orivon-programs/'

// Where a site made of a Linux program serves it. An address of the site and not one beside this module: a bundler's `import.meta.url` is a
// place in the app's virtual files, which no Worker starts from.
export const WORKER = '/orivon-linux/display.js'
const TAIL = 2000
const WINDOWLESS_MS = 20000

// The page's programs, counted over all its displays: a program's number names its X display, whose socket is the page's.
let programs = 0

export async function openDisplay (options: DisplayOptions = {}): Promise<Display> {
  if (globalThis.crossOriginIsolated !== true) {
    // The site's build already declares it in the manifest; what is left is how the page was served.
    throw new Error('A Linux program needs a cross-origin isolated page: programs share memory with the display. The server must send "Cross-Origin-Opener-Policy: same-origin" and "Cross-Origin-Embedder-Policy: credentialless" (orivon-sdk preview and dev do; a plain static server does not), and a page of your own declares "crossOriginIsolated": true in orivon.json')
  }
  const whole = options.parent === undefined
  const parent = options.parent ?? document.body
  const element = document.createElement('div')
  Object.assign(element.style, { position: whole ? 'fixed' : 'relative', width: '100%', height: '100%', overflow: 'hidden', ...(whole ? { inset: '0' } : {}) })
  const canvas = document.createElement('canvas')
  Object.assign(canvas.style, { position: 'absolute', left: '0', top: '0', width: '100%', height: '100%', touchAction: 'none', userSelect: 'none', outline: 'none' })
  element.append(canvas)
  parent.append(element)

  const controller = new AbortController()
  const { signal } = controller
  const worker = new Worker(options.workerUrl ?? WORKER, { type: 'module', name: 'display' })
  const tell = (message: ToDisplay, transfer: Transferable[] = []): void => { worker.postMessage(message, transfer) }
  // `text` is made below, before anything can be said.
  const status = statusOf(element, () => { text.focus() })
  const warn = (text: string): void => { console.warn(`linux: ${text}`) }
  const send = (event: InputEvent): void => { tell({ type: 'input', event }) }

  const size = watchSize(element, (next) => { tell({ type: 'resize', size: next }) }, signal)
  const surface = canvas.transferControlToOffscreen()
  // Looked at: the tab is in front, and the element is not scrolled out of sight.
  let inView = true
  let shown = document.visibilityState === 'visible'
  whenSized(element, size, (first) => { tell({ type: 'start', canvas: surface, size: first, visible: shown }, [surface]) }, signal)
  const looked = (): void => {
    const on = document.visibilityState === 'visible' && inView
    if (on !== shown) { shown = on; tell({ type: 'visible', on }) }
  }
  const observer = new IntersectionObserver((entries) => { inView = entries.at(-1)?.isIntersecting ?? inView; looked() })
  observer.observe(element)
  signal.addEventListener('abort', () => { observer.disconnect() })

  const keyboard = new Keyboard(send)
  keyboard.sendKeymap()
  const layout = (navigator as Navigator & { keyboard?: { getLayoutMap?: () => Promise<Map<string, string>> } }).keyboard
  layout?.getLayoutMap?.().then((map) => { keyboard.setLayoutMap(map) }, () => {})

  const chrome = chromeOf(element, canvas, { title: options.title ?? true, warn, notice: (text, link) => { status.link(text, link) }, signal })
  const askGpu = gpuQuestion()
  const replies = new Map<number, (bytes: Uint8Array | undefined) => void>()
  let asked = 0
  const row = minimizedRow(element, (window) => { tell({ type: 'restore', window }); text.focus() })
  const clipboard = clipboardOf({
    read: (mime) => new Promise((resolve) => {
      const id = ++asked
      replies.set(id, resolve)
      tell({ type: 'clipboard-read', id, mime })
    }),
    outside: (items) => { tell({ type: 'clipboard-outside', items }, items.map((item) => item.bytes.buffer as ArrayBuffer)) },
    warn
  })
  const gesture = (): void => {
    chrome.gesture()
    clipboard.gesture()
    for (const service of options.services ?? []) service.gesture?.()
  }

  const text = textField(element, keyboard, signal)
  const pointer = listenPointer({ canvas, send, modifiers: (event) => { keyboard.sync(event) }, pressed: () => { text.focus(); gesture() } }, signal)
  text.element.addEventListener('keydown', (event) => {
    gesture()
    // The paste event is dispatched right after this one, before any timer: keys wait until the clipboard was read.
    pasting = undefined
    setTimeout(() => { void (pasting ?? Promise.resolve()).then(() => { keyboard.release() }) }, 0)
  }, { signal })
  let pasting: Promise<void> | undefined
  text.element.addEventListener('paste', (event) => {
    keyboard.hold()
    pasting = clipboard.paste(event).catch((error: unknown) => { warn(`the clipboard could not be read: ${String(error)}`) })
    void pasting.then(() => { keyboard.release() })
  }, { signal })

  text.element.addEventListener('focus', () => { send({ type: 'focus', on: true }) }, { signal })
  const away = (stamp: number): void => {
    keyboard.release()
    keyboard.releaseAll(stamp)
    pointer.releaseAll(stamp)
  }
  text.element.addEventListener('blur', (event) => {
    away(event.timeStamp)
    clipboard.away()
    send({ type: 'focus', on: false })
  }, { signal })

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') away(performance.now())
    looked()
  }, { signal })
  document.addEventListener('fullscreenchange', () => { tell({ type: 'fullscreen', on: document.fullscreenElement === element }) }, { signal })

  const own = options.own ?? (options.ownFiles === false ? undefined : ownFiles())
  const taken = new Set<string>()
  const refusals = new Set<string>()
  const dropped = (types: readonly string[]): boolean => ['Files', 'text/plain', 'text/uri-list'].some((type) => types.includes(type))
  element.addEventListener('dragover', (event) => {
    if (dropped(event.dataTransfer?.types ?? [])) event.preventDefault()
  }, { signal })
  element.addEventListener('drop', (event) => {
    if (event.dataTransfer === null || !dropped(event.dataTransfer.types)) return
    event.preventDefault()
    const drop = takenFrom(event.dataTransfer)
    const box = canvas.getBoundingClientRect()
    const [x, y] = [event.clientX - box.left, event.clientY - box.top]
    if (drop.files.length === 0) {
      if (Object.keys(drop.text).length > 0) tell({ type: 'drop', x, y, uris: [], text: drop.text })
      return
    }
    const refused = (error: unknown): void => {
      const code = (error as { code?: string }).code
      const hint = code === 'EACCES' || code === 'EPERM' ? ' (a site needs "fs" among its capabilities for that)' : ''
      const line = `dropped files could not be given to the program${hint}: ${error instanceof Error ? error.message : String(error)}`
      if (!refusals.has(line) && refusals.size < 16) { refusals.add(line); warn(line) }
    }
    droppedUris(drop, own, async (files) => await storeDropped(files, options.store ?? appStore, taken), refused).then((uris) => { tell({ type: 'drop', x, y, uris }) }, refused)
  }, { signal })

  let keyboardOf: number | undefined
  // The line that says a program is on its way, by its number: put away when its first window shows.
  const awaited = new Map<number, () => void>()
  const holds = (program: number): boolean => keyboardOf === program
  worker.onmessage = ({ data }: MessageEvent<FromDisplay>) => {
    switch (data.type) {
      case 'title': chrome.title(data.title); break
      case 'minimized': row.show(data.windows); break
      case 'cursor': chrome.cursor(data.cursor); break
      case 'fullscreen': chrome.fullscreen(data.on); break
      case 'pointer-lock': chrome.pointerLock(data.on); break
      case 'wake-lock': chrome.wakeLock(data.on); break
      case 'open': chrome.open(data.url); break
      case 'keyboard': keyboardOf = data.program; break
      case 'shown': awaited.get(data.program)?.(); break
      case 'text-input':
        keyboard.takesText = data.caret !== undefined
        if (data.caret !== undefined) text.place(data.caret.x, data.caret.y, data.caret.height)
        break
      case 'clipboard-offer': clipboard.offered(data.types); break
      case 'clipboard-data': replies.get(data.id)?.(data.bytes); replies.delete(data.id); break
      case 'gpu-ask': void askGpu(data.there).then((allowed) => { tell({ type: 'gpu', allowed }) }); break
      case 'error': console.error(`linux: ${data.message}`); status.say(`The display failed: ${data.message}`); break
    }
  }
  worker.onerror = (event) => { status.say(`The display could not start: ${event.message || 'its Worker failed to load'}`) }
  text.focus()

  const bus = options.bus !== false && !(options.services ?? []).some((each) => each.path === PATHS.bus)
  const environment: Record<string, string> = { ...PROGRAM_ENV, ...(options.bus === false ? {} : sessionEnvironment()) }
  if (options.bus === false) delete environment.DBUS_SESSION_BUS_ADDRESS
  const sound = options.sound === false || (options.services ?? []).some((s) => s.path === PATHS.pulse) ? undefined : soundService(PATHS.pulse)
  const services: readonly Service[] = [...(options.services ?? []), ...(bus ? [sessionService()] : []), ...(sound === undefined ? [] : [sound])]
  const children = new Set<ChildProcess>()
  // A browser asks only where the person has pressed into the page, so an untouched one is left at once.
  if (options.askBeforeLeaving !== false) askBeforeLeaving(window, () => children.size > 0, signal)
  const pads = gamepads(signal)
  // A program started on a closed display would have nowhere to draw, and nothing would end it.
  const open = (): void => { if (signal.aborted) throw new Error('the display was closed') }

  const display: Display = {
    element,
    canvas,
    async start () {
      open()
      const app = await appOf()
      if ((app.options.files?.length ?? 0) > 0) {
        if (await filesRefused(app.options.cwd ?? '/')) throw new Error(FILES_REFUSED)
        if (app.options.env?.HOME !== undefined) await furnish(app.options.env.HOME)
      }
      open()
      return display.spawn(app.program, app.args, app.options)
    },
    spawn (program, args, { sha256, gzip, gzipOnly, argv0, files, packs, ahead, env, cwd }) {
      open()
      const id = ++programs
      const sockets: { path: string, port: MessagePort }[] = []
      const connects: Extract<ToDisplay, { type: 'connect' }>[] = []
      const socket = (path: string, give: (port: MessagePort) => void): void => {
        const { port1, port2 } = new MessageChannel()
        sockets.push({ path, port: port1 })
        give(port2)
      }
      for (const path of [PATHS.wayland, PATHS.gpu, PATHS.xwm]) socket(path, (port) => { connects.push({ type: 'connect', path, program: id, port }) })
      for (const service of services) socket(service.path, (port) => { service.connect(port, id, { open: (url) => { chrome.open(url, holds(id)) }, holds }) })

      const child = spawn(program, [...args], {
        // Every program's family has an X display of its own, so that two X programs of a page do not meet at one socket.
        env: { ...environment, ORIVON_X_DISPLAY: String(id - 1), ...env },
        ...(cwd === undefined ? {} : { cwd }),
        ...(argv0 === undefined ? {} : { argv0 }),
        // The shell and utilities a program may start, which the site's build puts beside the library.
        programs: PROGRAMS,
        inPage: { sha256, ...(gzip === undefined ? {} : { gzip }), ...(gzipOnly === true ? { gzipOnly } : {}), ...(files === undefined ? {} : { files }), ...(packs === undefined ? {} : { packs }), ...(ahead === undefined ? {} : { ahead }), sockets, devices: pads.devices(id) }
      } as SpawnOptions)
      children.add(child)
      // The display is told the programs' clock before it hears a program: the runtime may set it only as it starts the
      // page's first one, whose first frames would carry another. What that program says meanwhile waits in the ports.
      const connect = (): void => {
        const moment = started()
        if (moment !== undefined) tell({ type: 'started', moment })
        for (const each of connects.splice(0)) tell(each, [each.port])
      }
      if (started() !== undefined) connect()
      // The name the program reads as its own: a site's file is `app.wasm` whatever was built.
      const named = argv0 ?? program
      const name = named.slice(named.lastIndexOf('/') + 1)
      // A large program takes a while to arrive, compile and open its window, over an empty canvas. One that never
      // opens a window has the line taken away some time after it started.
      const arriving = loading(element, name)
      awaited.set(id, arriving)
      child.on('spawn', () => {
        connect()
        setTimeout(arriving, WINDOWLESS_MS)
      })
      let tail = ''
      const out = lines((text) => { console.log(text) })
      const err = lines((text) => { console.warn(text) })
      child.stdout?.on('data', (chunk: unknown) => { out.push(chunk) })
      child.stderr?.on('data', (chunk: unknown) => { tail = (tail + err.push(chunk)).slice(-TAIL) })
      let done = false
      const over = (line: string, loud: boolean): void => {
        if (done) return
        done = true
        out.end()
        err.end()
        arriving()
        awaited.delete(id)
        children.delete(child)
        tell({ type: 'ended', program: id })
        pads.ended(id)
        clipboard.ended()
        for (const service of services) service.ended?.(id)
        console.log(line)
        // A clean end is said only when nothing else is left to look at.
        if (loud || children.size === 0) status.say(loud && tail !== '' ? `${line}\n${tail.trimEnd()}` : line)
      }
      child.on('error', (error) => { over(`${name} could not start: ${error.message}`, true) })
      child.on('exit', (code, signal) => { over(ended(name, code, signal), code !== 0) })
      return child
    },
    close () {
      for (const child of children) child.kill('SIGKILL')
      away(performance.now())
      pads.close()
      controller.abort()
      tell({ type: 'close' })
      sound?.close()
      chrome.dispose()
      element.remove()
    }
  }
  return display
}
