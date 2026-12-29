// A server with a certificate of its own, on a port of its own, for glib-networking.sh's test: prints the port.
import { readFileSync } from 'node:fs'
import { createServer } from 'node:https'
const [key, cert] = process.argv.slice(2)
const server = createServer({ key: readFileSync(key), cert: readFileSync(cert) }, (request, response) => { response.end('hello over tls') })
server.listen(0, '127.0.0.1', () => { console.log(server.address().port) })
