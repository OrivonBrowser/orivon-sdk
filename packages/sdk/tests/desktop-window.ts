// Run by `desktop-both.test.ts` in a Node process of its own, whose folder is a new one: the built page of a desktop project, run
// as the desktop app runs it. The page is the file `dist/index.html`, its script is evaluated in a DOM, and the window has
// a `require` as a window with Node integration has (the scheme the window loads the page by is `desktop-main.test.ts`'s): Node's own modules are Node's own, so the server the page starts listens
// and the file it writes is a file, while `electron` and `@electron/remote` are stand-ins, since no Electron is started. One
// thing is moved: the server listens on a port the system picks, not on the one the page names, which another program of
// this computer may hold. It prints one line of JSON: what the page showed and did.
//
//   node desktop-window.ts <folder that holds happy-dom> <dist folder> node|electron <a file to pick>
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const [from = '', dist = '', example = '', picked = ''] = process.argv.slice(2)
const HOST = '127.0.0.1'

async function until (what: string, ready: () => boolean): Promise<void> {
  for (let waited = 0; !ready(); waited += 10) {
    if (waited >= 10_000) throw new Error(`still waiting after ten seconds: ${what}`)
    await new Promise<void>((resolve) => { setTimeout(resolve, 10) })
  }
}

const nodeRequire = createRequire(import.meta.url)
const { Window } = createRequire(join(from, 'package.json'))('happy-dom') as { Window: new (options: object) => any }
const dom = new Window({ url: pathToFileURL(join(dist, 'index.html')).href, settings: { disableJavaScriptFileLoading: true, disableCSSFileLoading: true } })
const html = readFileSync(join(dist, 'index.html'), 'utf8')
dom.document.write(html)
await dom.happyDOM.waitUntilComplete()

const asked: string[] = []
/** What the page asked its server to listen on, and the port the server took. */
const listened: unknown[] = []
let port = 0
const http = nodeRequire('node:http') as typeof import('node:http')
/** Node's `http`, whose servers listen on a free port of the host the page names. */
const movedHttp = {
  ...http,
  createServer: (...given: Parameters<typeof http.createServer>) => {
    const server = http.createServer(...given)
    const listen = server.listen.bind(server)
    server.listen = ((wanted: number, host: string, done?: () => void) => {
      listened.push(wanted, host)
      return listen(0, host, () => {
        port = (server.address() as { port: number }).port
        done?.()
      })
    }) as typeof server.listen
    return server
  }
}
const copied: string[] = []
const errors: string[] = []
// What a page of Electron 44 has of `electron` itself: nothing the main process keeps.
const renderer = { ipcRenderer: {}, webFrame: {}, contextBridge: {} }
const remote = {
  dialog: { showOpenDialog: (options: unknown) => Promise.resolve({ canceled: false, filePaths: [picked], options }) },
  clipboard: { writeText: (text: string) => { copied.push(text) } }
}
dom.require = (name: string): unknown => {
  asked.push(name)
  if (name === 'electron') return renderer
  if (name === '@electron/remote') return remote
  if (!name.startsWith('node:')) throw new Error(`the page asked its require for ${name}`)
  return name === 'node:http' ? movedHttp : nodeRequire(name)
}
dom.addEventListener('error', (event: { message?: string }) => { errors.push(String(event.message)) })

// The page names its one script by an address beside it, so the same file is served in both places.
const script = /<script type="module"[^>]* src="(\.\/[^"]+)"/.exec(html)?.[1]
if (script === undefined) throw new Error(`the page names no script beside it: ${html}`)
dom.eval(readFileSync(join(dist, script), 'utf8'))

const document = dom.document
const find = (selector: string): any => document.querySelector(selector)
const click = (label: string): void => { [...document.querySelectorAll('button')].find((button: any) => button.textContent === label).click() }
const result: Record<string, unknown> = { script }

if (example === 'node') {
  await until('the page to show the address of its server', () => find('a') !== null || errors.length > 0)
  result['address'] = find('a')?.textContent
  result['listened'] = listened
  result['before'] = await (await fetch(`http://${HOST}:${String(port)}/`)).text()
  const area = find('textarea')
  // A framework hears a person typing: the value set as the browser sets it, then the event.
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(area), 'value')?.set?.call(area, 'a note from the desktop')
  area.dispatchEvent(new dom.Event('input', { bubbles: true }))
  await new Promise<void>((resolve) => { setTimeout(resolve, 50) })
  click('Save')
  await until('the note to be saved', () => { try { return readFileSync('note.txt', 'utf8') !== '' } catch { return errors.length > 0 } })
  result['file'] = readFileSync('note.txt', 'utf8')
  result['after'] = await (await fetch(`http://${HOST}:${String(port)}/`)).text()
} else {
  await until('the page to show its buttons', () => document.querySelectorAll('button').length === 2 || errors.length > 0)
  click('Open a file')
  await until('the page to show the file', () => (find('pre')?.textContent ?? '') !== '' || errors.length > 0)
  result['shown'] = find('pre')?.textContent
  click('Copy')
}
result['orivon'] = document.documentElement.dataset.orivon
process.stdout.write(`${JSON.stringify({ ...result, asked, copied, errors })}\n`)
await dom.happyDOM.close()
process.exit(0)
