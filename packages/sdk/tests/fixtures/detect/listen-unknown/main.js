import net from 'node:net'
import { readFileSync } from 'node:fs'

const settings = JSON.parse(readFileSync('settings.json', 'utf8'))

const server = net.createServer((socket) => socket.end('ok'))
server.listen(settings.port)
