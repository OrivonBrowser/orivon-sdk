// A datagram socket that sends and is never bound by the code is bound by Node itself, to port 0 on every interface, when
// it first sends: detection declares that bind where the send is, as it declares one the code writes.
import { describe, expect, it } from 'vitest'
import { readSite } from './detect-site-support.ts'

const UNBOUND = 'net.udp.bind.network 49152-65535'

describe('a datagram socket that sends with no bind of its own', () => {
  it('asks for a bind on every interface, at the line of its first send, beside the send\'s own row', async () => {
    const found = await readSite([
      "import dgram from 'node:dgram'",
      "const socket = dgram.createSocket('udp4')",
      "socket.send('ping', 6881, 'tracker.example.org')",
      "socket.send('pong', 6881, 'tracker.example.org')",
      ''
    ].join('\n'))
    expect(found.rows).toEqual([`${UNBOUND} main.js:3`, 'net.udp.send tracker.example.org:6881 main.js:3'])
    expect(found.warnings).toEqual([])
    expect(found.detection.capabilities).toEqual({ net: { udp: { bind: { network: ['49152-65535'] }, send: ['tracker.example.org:6881'] } } })
  })

  it('asks for the bind of a socket made in the call that sends', async () => {
    const found = await readSite("import dgram from 'node:dgram'\ndgram.createSocket('udp4').send('x', 6881, 'router.example.org')\n")
    expect(found.rows).toEqual([`${UNBOUND} main.js:2`, 'net.udp.send router.example.org:6881 main.js:2'])
  })

  it('asks for none when the code binds that socket, wherever the bind is written', async () => {
    const found = await readSite([
      "import dgram from 'node:dgram'",
      "const socket = dgram.createSocket('udp4')",
      "const announce = () => socket.send('ping', 6881, 'tracker.example.org')",
      "socket.bind(6881, '127.0.0.1')",
      'announce()',
      ''
    ].join('\n'))
    expect(found.rows).toEqual(['net.udp.send tracker.example.org:6881 main.js:3', 'net.udp.bind.local 6881 main.js:4'])
  })

  it('asks for the bind of the socket that sends, not of the one the code binds', async () => {
    const found = await readSite([
      "import dgram from 'node:dgram'",
      "const listener = dgram.createSocket('udp4')",
      "const sender = dgram.createSocket('udp4')",
      "listener.bind(6881, 'localhost')",
      "sender.send('ping', 6881, 'tracker.example.org')",
      "listener.send('pong', 6881, 'tracker.example.org')",
      ''
    ].join('\n'))
    expect(found.rows).toEqual(['net.udp.bind.local 6881 main.js:4', `${UNBOUND} main.js:5`, 'net.udp.send tracker.example.org:6881 main.js:5'])
  })

  it('follows a socket a class keeps on a property: bound in one method, none asked of its send', async () => {
    const found = await readSite([
      "import dgram from 'node:dgram'",
      'class Discovery {',
      "  constructor () { this.socket = dgram.createSocket('udp4') }",
      '  open () { this.socket.bind(6771, "0.0.0.0") }',
      "  ask () { this.socket.send('who', 6771, '239.192.152.143') }",
      '}',
      'class Reporter {',
      "  constructor () { this.out = dgram.createSocket('udp4') }",
      "  report () { this.out.send('up', 9, 'stats.example.org') }",
      '}',
      ''
    ].join('\n'))
    expect(found.rows).toEqual(['net.udp.bind.network 6771 main.js:4', 'net.udp.send 239.192.152.143:6771 main.js:5', `${UNBOUND} main.js:9`, 'net.udp.send stats.example.org:9 main.js:9'])
  })

  it('leaves a socket the code is given unread, as it does every call on one', async () => {
    const found = await readSite("import dgram from 'node:dgram'\nexport const tell = (socket) => socket.send('x', 1, 'a.example.org')\nvoid dgram\n")
    expect(found.rows).toEqual([])
  })

  it('takes a send to a host the code does not write as the same bind, beside the host warning', async () => {
    const found = await readSite("import dgram from 'node:dgram'\ndgram.createSocket('udp4').send('x', 6881, prompt('Where?'))\n")
    expect(found.rows).toEqual([`${UNBOUND} main.js:2`])
    expect(found.warnings).toEqual(['host main.js:2'])
  })
})
