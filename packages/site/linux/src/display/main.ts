// The display Worker's entry: the renderer on the page's canvas and the Wayland server in front of it.

/// <reference types="@webgpu/types" />
import { PATHS } from '../page/env.js'
import { serveDisplay, type WorkerScope } from '../page/worker.js'
import { gpuSockets } from './gpu.js'
import { contextReady, createRenderer } from './render/index.js'
import { waylandDisplay } from './wire/index.js'
import type { XwmPort } from './xwm/port.js'
import { xwmServices } from './xwm/serve.js'

serveDisplay(self as unknown as WorkerScope, async (canvas, page, size) => {
  await contextReady(canvas)
  const renderer = createRenderer(canvas, { lost: (text) => { page.error(text) } })
  const report = (text: string): void => { console.warn(`linux: ${text}`) }
  const xwm = xwmServices(page.clipboard, () => display.server, report)
  const display = waylandDisplay({ renderer, shell: page, clipboard: xwm.clipboard, report }, size)
  const gpu = gpuSockets({
    frames: display.server.frames,
    log: (text) => { console.warn(text) },
    lost: (text) => { page.error(text) },
    workerUrl: new URL('./gpu-worker.js', import.meta.url).href,
    translatorUrl: new URL('./naga.wasm', import.meta.url).href,
    gpu: async () => await page.gpu(),
    takes: (bitmap) => renderer.takes(bitmap)
  })
  return {
    connect: (path, port, program) => {
      if (path === PATHS.wayland) display.connect(port, program)
      else if (path === PATHS.gpu) gpu.connect(port, program)
      else if (path === PATHS.xwm) xwm.connect(port as unknown as XwmPort, program)
    },
    ended: (program) => {
      xwm.ended(program)
      gpu.ended(program)
      display.ended(program)
    },
    input: (event) => { display.input(event) },
    resize: (width, height, scale) => { display.resize({ width, height, scale }); xwm.canvasResized() },
    clipboardChanged: () => { xwm.clipboardChanged() },
    visible: (on) => { display.visible(on) },
    fullscreen: (on) => { display.fullscreen(on) },
    restore: (window) => { display.server.restore(window) },
    drop: (x, y, uris, text) => { display.drop(x, y, [...uris], text) },
    close: () => { gpu.close(); display.close(); renderer.close() }
  }
})
