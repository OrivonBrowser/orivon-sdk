import { defineIntegration, provideTunnel, refuse } from './vendor/orivon-integration.js'

const host = defineIntegration({}, { id: 'relay' })

// The browser calls this once for each connection it routes through the tunnel. `target` is `{ host, port, isolation }`: the
// destination, and a token that stays the same for one identity and differs between identities. A tunnel that keeps circuits apart,
// as Tor does by a SOCKS sign-in, keys them by `isolation`; this relay opens a socket for each connection, so it has nothing to key.
// Nothing here writes the destination to a log: a tunnel sees where the person goes, and a report is read by other people.
provideTunnel(async (target) => {
  if (host.net === undefined) throw refuse('unavailable', 'this tunnel holds no network')
  const socket = await host.net.connect({ host: target.host, port: target.port })
  return { readable: socket.readable, writable: socket.writable }
})
