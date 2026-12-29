// What a window asks of the browser around the canvas: the tab's title, the cursor's shape, fullscreen, a link.

import type { Cursor } from './protocol.js'

export interface Chrome {
  title (title: string): void
  cursor (cursor: Cursor): void
  fullscreen (on: boolean): void
  /** `mine` false: the person is not typing in the program that asks, so the link waits for their press. */
  open (url: string, mine?: boolean): void
  pointerLock (on: boolean): void
  wakeLock (on: boolean): void
  gesture (): void
  dispose (): void
}

export const OPENABLE = ['http:', 'https:', 'mailto:']

export function chromeOf (container: HTMLElement, canvas: HTMLCanvasElement, options: { title: boolean, warn: (message: string) => void, notice: (text: string, link: string) => void, signal: AbortSignal }): Chrome {
  const doc = container.ownerDocument
  const first = doc.title
  let wantFull: boolean | undefined
  let wantLock = false
  let awake: WakeLockSentinel | undefined
  let wantAwake = false
  const applyLock = (): void => {
    if (wantLock === (doc.pointerLockElement === canvas)) return
    if (!wantLock) doc.exitPointerLock()
    // Refused without a press of the person: tried at the next one.
    else void Promise.resolve(canvas.requestPointerLock()).catch(() => {})
  }
  const applyWake = (): void => {
    if (!wantAwake) { void awake?.release(); awake = undefined; return }
    if (awake !== undefined && !awake.released) return
    void navigator.wakeLock?.request('screen').then((lock) => {
      if (wantAwake) awake = lock
      else void lock.release()
    }, () => {})
  }
  // A hidden tab loses its wake lock: asked again when it is back.
  doc.addEventListener('visibilitychange', applyWake, { signal: options.signal })
  const applyFullscreen = (): void => {
    if (wantFull === undefined) return
    const full = doc.fullscreenElement === container
    if (wantFull === full) { wantFull = undefined; return }
    const done = wantFull
      // With the keyboard locked, Escape and the system's keys reach the program.
      ? container.requestFullscreen().then(async () => { await (navigator as Navigator & { keyboard?: { lock?: () => Promise<void> } }).keyboard?.lock?.() })
      : doc.exitFullscreen()
    // Refused without a press of the person: kept, and tried at the next one.
    done.then(() => { wantFull = undefined }, () => {})
  }

  return {
    title (title) { if (options.title) doc.title = title === '' ? first : title },
    cursor (cursor) {
      if ('name' in cursor) {
        canvas.style.cursor = /^[a-z-]+$/.test(cursor.name) ? cursor.name : 'default'
        return
      }
      const picture = doc.createElement('canvas')
      picture.width = Math.min(cursor.image.width, 128)
      picture.height = Math.min(cursor.image.height, 128)
      picture.getContext('2d')?.drawImage(cursor.image, 0, 0)
      cursor.image.close()
      canvas.style.cursor = `url(${picture.toDataURL()}) ${Math.max(0, Math.min(cursor.x, picture.width - 1))} ${Math.max(0, Math.min(cursor.y, picture.height - 1))}, default`
    },
    fullscreen (on) {
      wantFull = on
      applyFullscreen()
    },
    open (url, mine = true) {
      let parsed: URL | undefined
      try { parsed = new URL(url) } catch { /* said below */ }
      if (parsed === undefined || !OPENABLE.includes(parsed.protocol)) {
        options.warn(`a program asked to open ${url.slice(0, 200)}: only ${OPENABLE.join(' ')} addresses are opened`)
        return
      }
      // With `noopener` the answer is null whether or not the tab opened, so the opener is cut here.
      const opened = mine ? doc.defaultView?.open(parsed.href, '_blank') : null
      if (opened === null || opened === undefined) options.notice('The program wants to open a link', parsed.href)
      else opened.opener = null
    },
    pointerLock (on) { wantLock = on; applyLock() },
    wakeLock (on) { wantAwake = on; applyWake() },
    gesture () { applyFullscreen(); applyLock() },
    dispose () {
      doc.title = first
      wantAwake = false
      wantLock = false
      applyWake()
      applyLock()
    }
  }
}
