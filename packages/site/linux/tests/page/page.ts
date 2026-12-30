import { openDisplay } from '../../src/page/display.js'
import { ownFiles } from '../../src/page/own-files.js'
import { pageHost } from '../../src/session/page/host.js'
import { prompts } from '../../src/session/page/prompt.js'

const channel = new BroadcastChannel('stand-in')
const seen: unknown[] = []
channel.onmessage = ({ data }) => { seen.push(data) }

openDisplay({ workerUrl: './stand-in.js', own: ownFiles() }).then((display) => {
  display.spawn('/app.wasm', ['-x'], { sha256: '0'.repeat(64) })
  Object.assign(globalThis, { display, seen, openDisplay, ask: prompts(document), links: pageHost(window, {} as Parameters<typeof pageHost>[1], (program) => program === 1), tell: (tell: string, value: unknown) => { channel.postMessage({ tell, value }) } })
}, (error: unknown) => { Object.assign(globalThis, { failed: String(error) }) })
