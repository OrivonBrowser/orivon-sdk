// The worker of a Pear desktop app: a Bare process that joins a Hyperswarm topic and relays messages between the page and every peer.
// It reads two arguments, `topic` (text; empty for the default) and `bootstrap` (`host:port,host:port`; empty for the public network),
// so a test can run it against a network of its own. Its connection to the main process is `Bare.IPC`; each message on it, and on a
// peer's connection, is one frame of `framed-stream`, which holds the text of a JSON message or of a chat line.
/* global Bare */
const b4a = require('b4a')
const FramedStream = require('framed-stream')
const crypto = require('hypercore-crypto')
const Hyperswarm = require('hyperswarm')

const DEFAULT_TOPIC = 'orivon-pear-desktop-template'
const [topicName, bootstrapList] = Bare.argv.slice(2)

const bootstrap = bootstrapList === undefined || bootstrapList === '' ? undefined : bootstrapList.split(',')
const topic = crypto.hash(b4a.from(topicName === undefined || topicName === '' ? DEFAULT_TOPIC : topicName))

const ipc = new FramedStream(Bare.IPC)
const swarm = new Hyperswarm({ bootstrap })
const peers = new Set()

/** One event for the page, as the main process passes it on. */
function tell (event) {
  ipc.write(b4a.from(JSON.stringify(event)))
}

swarm.on('connection', (socket) => {
  const id = b4a.toString(socket.remotePublicKey, 'hex').slice(0, 8)
  const peer = new FramedStream(socket)
  peers.add(peer)
  tell({ type: 'peer', id, joined: true, peers: peers.size })
  peer.on('data', (data) => tell({ type: 'message', from: id, text: b4a.toString(data) }))
  peer.on('error', () => {})
  socket.on('error', () => {})
  peer.on('close', () => {
    peers.delete(peer)
    tell({ type: 'peer', id, joined: false, peers: peers.size })
  })
})

ipc.on('data', (data) => {
  let message
  try {
    message = JSON.parse(b4a.toString(data))
  } catch {
    return
  }
  if (message?.type !== 'send' || typeof message.text !== 'string') return
  for (const peer of peers) peer.write(b4a.from(message.text))
  tell({ type: 'message', from: 'you', text: message.text })
})
ipc.on('error', () => {})
ipc.on('close', () => { swarm.destroy().catch(() => {}) })

swarm.join(topic, { client: true, server: true })
swarm.flush().then(
  () => tell({ type: 'ready', topic: b4a.toString(topic, 'hex'), id: b4a.toString(swarm.keyPair.publicKey, 'hex').slice(0, 8) }),
  (error) => tell({ type: 'error', text: error.message })
)
