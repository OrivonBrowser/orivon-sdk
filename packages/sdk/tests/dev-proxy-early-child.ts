// A stand-in dev server that runs as a process of its own, started by dev-proxy-early-process.test.ts. It answers a GET with 200 `ok`, and a POST as
// the first argument says: `node` is Node's own http server answering 413 and closing, `fin-close` ends the connection with the 413 and closes it at once,
// `reset` writes the 413 and closes it at once, and `vanish` closes the connection when the head of the request arrives, with no answer. It prints
// `port <n>` once it listens, on 127.0.0.1 only, and ends with its parent: when its standard input closes, or at SIGKILL.
import { createServer } from 'node:http'
import { createServer as createNet } from 'node:net'

const ANSWER = 'HTTP/1.1 413 Payload Too Large\r\nContent-Type: text/plain\r\nContent-Length: 9\r\nConnection: close\r\n\r\ntoo large'
const OK = 'HTTP/1.1 200 OK\r\nContent-Length: 2\r\nConnection: close\r\n\r\nok'
const how = process.argv[2]

const server = how === 'node'
  ? createServer((req, res) => {
    if (req.method === 'POST') {
      res.writeHead(413, { 'content-type': 'text/plain', 'content-length': '9', connection: 'close' }).end('too large')
      return
    }
    req.resume()
    res.writeHead(200, { 'content-length': '2' }).end('ok')
  })
  : createNet((socket) => {
    let text = ''
    let answered = false
    socket.on('error', () => undefined)
    socket.on('data', (chunk) => {
      if (answered) return
      text += chunk.toString('latin1')
      if (!text.includes('\r\n\r\n')) return
      answered = true
      if (text.startsWith('GET')) socket.end(OK)
      else if (how === 'vanish') socket.destroy()
      else if (how === 'fin-close') socket.end(ANSWER, () => { socket.destroy() })
      else socket.write(ANSWER, () => { socket.destroy() })
    })
  })

server.listen(0, '127.0.0.1', () => {
  const address = server.address()
  console.log(`port ${String(typeof address === 'object' && address !== null ? address.port : 0)}`)
})
process.stdin.on('close', () => { process.exit(0) })
process.stdin.resume()
