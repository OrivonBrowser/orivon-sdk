// The page of a server that runs in a tab. Orivon shows it in a view of its own inside the tab's page (`web.embed`), which
// is no page of Playwright's and is left out of the tab's pictures: it is read from Orivon's main process, or over the
// DevTools port of a release, which has no other way in.
import { decodePng, encodePng } from '../../run/lib/png.mjs'

/** An address of this computer that is not the site's own. */
const ours = (url, origin) => /^http:\/\/(?:127\.0\.0\.1|localhost):/.test(url) && !url.startsWith(origin)

/** A page that gives itself no background is seen through in its own picture, and stands on the tab's white. */
export function onWhite (png) {
  const { width, height, data } = decodePng(png)
  for (let i = 0; i < data.length; i += 4) {
    const share = data[i + 3] / 255
    for (let at = i; at < i + 3; at++) data[at] = Math.round(data[at] * share + 255 * (1 - share))
    data[i + 3] = 255
  }
  return encodePng({ width, height, data })
}

/** @returns {Promise<{ text: string, png: Buffer } | undefined>} what it says and looks like; undefined where none is shown */
export async function shownByMain (on, origin) {
  const ids = await on.app.evaluate(({ webContents }) => webContents.getAllWebContents().filter((one) => one.getType() === 'webview').map((one) => [one.id, one.getURL()]))
  const id = ids.find(([, url]) => ours(url, origin))?.[0]
  if (id === undefined) return undefined
  const [text, png] = await on.app.evaluate(async ({ webContents }, which) => {
    const view = webContents.fromId(which)
    return [await view.executeJavaScript('document.body?.innerText ?? ""'), (await view.capturePage()).toPNG().toString('base64')]
  }, id)
  return { text, png: onWhite(Buffer.from(png, 'base64')) }
}

/** The same from a release whose DevTools listen at `port`. */
export async function shownByPort (port, origin) {
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
  const target = targets.find((one) => one.type === 'webview' && ours(one.url, origin))
  if (target === undefined) return undefined
  const socket = new WebSocket(target.webSocketDebuggerUrl)
  const waits = new Map()
  socket.onmessage = ({ data }) => {
    const { id, result, error } = JSON.parse(data)
    const end = waits.get(id)
    if (typeof end === 'function') end(error === undefined ? result : undefined)
  }
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = () => { reject(new Error(`no DevTools at ${target.url}`)) } })
  const ask = (method, params) => new Promise((resolve) => {
    const id = waits.size + 1
    waits.set(id, resolve)
    socket.onclose = () => { for (const end of waits.values()) end(undefined) }
    socket.send(JSON.stringify({ id, method, params }))
  })
  try {
    const text = (await ask('Runtime.evaluate', { expression: 'document.body?.innerText ?? ""' }))?.result?.value
    const shot = (await ask('Page.captureScreenshot', { format: 'png' }))?.data
    return text === undefined || shot === undefined ? undefined : { text, png: onWhite(Buffer.from(shot, 'base64')) }
  } finally {
    socket.close()
  }
}
