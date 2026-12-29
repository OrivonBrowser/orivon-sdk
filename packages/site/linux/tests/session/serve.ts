// node serve.js <socket path>: the bus alone, for clients of this computer.

import { readFileSync } from 'node:fs'
import { Bus } from '../../src/session/bus/bus.js'
import { listen } from './unix.js'

const path = process.argv[2] ?? '/tmp/session-bus'
const machineId = (() => { try { return readFileSync('/etc/machine-id', 'utf8').trim() } catch { return undefined } })()
await listen(new Bus({ uid: process.getuid?.() ?? 1000, ...(machineId === undefined || machineId === '' ? {} : { machineId }) }), path)
console.log(`unix:path=${path}`)
