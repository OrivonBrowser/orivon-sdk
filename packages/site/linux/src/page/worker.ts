/// <reference types="@webgpu/types" />
// The display Worker's side of the protocol: `serveDisplay(self, create)` is all its entry file does.

import { again } from '../display/again.js'
import { within } from '../display/vk/frame.js'
import type { ClipboardLink } from '../seams.js'
import type { CreateServer, DisplayServer, FromDisplay, PageLink, ToDisplay } from './protocol.js'
import { tellStarted } from '../steady.js'

export interface WorkerScope {
  onmessage: ((event: MessageEvent<ToDisplay>) => void) | null
  postMessage (message: FromDisplay, transfer?: Transferable[]): void
  close (): void
}

const ADAPTER_MS = 10_000

/** Text goes by many names; a program may ask by any of them. */
const TEXT_NAMES = ['text/plain;charset=utf-8', 'text/plain', 'UTF8_STRING', 'STRING', 'TEXT']

export function serveDisplay (scope: WorkerScope, create: CreateServer): void {
  let programCopy: ((type: string) => Promise<Uint8Array>) | undefined
  const clipboard: ClipboardLink = {
    offered (types, read) {
      programCopy = read
      scope.postMessage({ type: 'clipboard-offer', types })
    },
    outside: undefined
  }
  const say = (message: FromDisplay, transfer: Transferable[] = []): void => { scope.postMessage(message, transfer) }
  let allowed: Promise<GPU | undefined> | undefined
  let answered: (yes: boolean) => void = () => {}
  const adapters = again()
  const askPage = async (): Promise<GPU | undefined> => {
    const gpu = (navigator as Navigator & { gpu?: GPU }).gpu
    // A Worker's question is asked of nobody: it waits out a graphics process that is starting, before the person is asked.
    const there = gpu !== undefined && await adapters(async () => {
      try { return await within(gpu.requestAdapter(), 'requestAdapter', ADAPTER_MS) ?? undefined } catch { return undefined }
    }) !== undefined
    const yes = await new Promise<boolean>((resolve) => {
      answered = resolve
      say({ type: 'gpu-ask', there })
    })
    // The page keeps a person's answer; a later program may find a card where there was none.
    if (!yes) allowed = undefined
    return yes ? gpu : undefined
  }
  const link: PageLink = {
    clipboard,
    gpu: async () => await (allowed ??= askPage()),
    title: (title) => { say({ type: 'title', title }) },
    minimized: (windows) => { say({ type: 'minimized', windows: [...windows] }) },
    cursor: (cursor) => { say({ type: 'cursor', cursor }, 'image' in cursor ? [cursor.image] : []) },
    fullscreen: (on) => { say({ type: 'fullscreen', on }) },
    pointerLock: (on) => { say({ type: 'pointer-lock', on }) },
    wakeLock: (on) => { say({ type: 'wake-lock', on }) },
    open: (url) => { say({ type: 'open', url }) },
    keyboard: (program) => { say({ type: 'keyboard', program }) },
    shown: (program) => { say({ type: 'shown', program }) },
    textInput: (caret) => { say({ type: 'text-input', caret }) },
    error: (message) => { say({ type: 'error', message }) }
  }

  let server: DisplayServer | undefined
  // Messages that came before the server was made wait here, in order.
  const waiting: ToDisplay[] = []
  let started = false
  const failed = (cause: unknown): void => { link.error(cause instanceof Error ? cause.message : String(cause)) }

  const handle = (to: DisplayServer, message: ToDisplay): void => {
    switch (message.type) {
      case 'connect': to.connect(message.path, message.port, message.program); break
      case 'ended': to.ended(message.program); break
      case 'input': to.input(message.event); break
      case 'resize': to.resize(message.size.width, message.size.height, message.size.scale); break
      case 'visible': to.visible(message.on); break
      case 'started': tellStarted(message.moment); break
      case 'fullscreen': to.fullscreen(message.on); break
      case 'drop': to.drop(message.x, message.y, message.uris, message.text); break
      case 'clipboard-outside': {
        const held = new Map(message.items.map((item) => [item.type, item.bytes]))
        const text = held.get('text/plain')
        if (text !== undefined) for (const name of TEXT_NAMES) held.set(name, text)
        clipboard.outside = {
          types: [...held.keys()],
          read: async (type) => {
            const bytes = held.get(type)
            if (bytes === undefined) throw new Error(`the clipboard holds no ${type}`)
            return bytes
          }
        }
        to.clipboardChanged?.()
        break
      }
      case 'clipboard-read': {
        const read = programCopy
        const reply = (bytes: Uint8Array | undefined): void => { say({ type: 'clipboard-data', id: message.id, bytes }) }
        if (read === undefined) reply(undefined)
        else void read(message.mime).then(reply, () => { reply(undefined) })
        break
      }
      case 'restore': to.restore?.(message.window); break
      case 'gpu': answered(message.allowed); break
      case 'close': to.close(); scope.close(); break
      case 'start': break
    }
  }

  scope.onmessage = ({ data }) => {
    if (data.type === 'start') {
      started = true
      void Promise.resolve().then(() => create(data.canvas, link, data.size)).then((made) => {
        server = made
        made.resize(data.size.width, data.size.height, data.size.scale)
        made.visible(data.visible)
        for (const message of waiting.splice(0)) handle(made, message)
      }).catch(failed)
      return
    }
    // A page closed before its element had a size never started its display.
    if (!started && data.type === 'close') scope.close()
    else if (server === undefined) waiting.push(data)
    else try { handle(server, data) } catch (error) { failed(error) }
  }
}
