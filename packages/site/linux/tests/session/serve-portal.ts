// node serve-portal.js <socket> <folder>: the bus with its services, the person played by this program, which says what
// it was asked. Files "chosen" lie in <folder>.

import { join } from 'node:path'
import type { SessionHost } from '../../src/session/host.js'
import { createSession } from '../../src/session/session.js'
import { listen } from './unix.js'

const [path = '/tmp/session-bus', folder = '/tmp'] = process.argv.slice(2)
const say = (what: string, value: unknown): void => { console.log(`${what} ${JSON.stringify(value)}`) }
const host: SessionHost = {
  openFiles: async (request) => { say('openFiles', request); return [join(folder, 'chosen.txt')] },
  saveFile: async (request) => { say('saveFile', request); return join(folder, 'saved.txt') },
  saveFiles: async () => undefined,
  openUri: async (uri) => { say('openUri', uri); return true },
  notify: (notice) => { say('notify', notice) },
  closeNotification: (id) => { say('closeNotification', id) },
  keepAwake: () => { say('keepAwake', true); return () => { say('keepAwake', false) } },
  settings: () => ({ colorScheme: 1, highContrast: false, reducedMotion: false, font: 'Noto Test 13', monospaceFont: 'Mono 11', textScale: 1 }),
  onSettings: () => {}
}
await listen(createSession(host, { uid: process.getuid?.() ?? 1000 }), path)
say('ready', path)
