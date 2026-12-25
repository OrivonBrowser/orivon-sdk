// The page: it asks the main process for the worker, shows what the worker tells, and sends each line to every peer. `?topic=` names
// the topic to meet on and `?bootstrap=host:port,host:port` a network of your own to find peers on; both may be left out.
const params = new URLSearchParams(window.location.search)
const status = document.getElementById('status')
// Its own line, since a worker can meet a peer before it reports that it is ready.
const peers = document.getElementById('peers')
const messages = document.getElementById('messages')

function line (from, text) {
  const item = document.createElement('li')
  item.className = from === 'you' ? 'you' : 'peer'
  item.textContent = `${from}: ${text}`
  messages.append(item)
}

window.bridge.onEvent((event) => {
  if (event.type === 'ready') status.textContent = `Ready as ${event.id}, on the topic ${event.topic.slice(0, 8)}`
  else if (event.type === 'peer') peers.textContent = `${event.peers} peer${event.peers === 1 ? '' : 's'} (${event.id} ${event.joined ? 'joined' : 'left'})`
  else if (event.type === 'message') line(event.from, event.text)
  else if (event.type === 'error') status.textContent = `The worker reports: ${event.text}`
  else if (event.type === 'exit') status.textContent = `The worker ended with code ${event.code}`
})

document.getElementById('form').addEventListener('submit', (submitted) => {
  submitted.preventDefault()
  const input = document.getElementById('text')
  window.bridge.send(input.value)
  input.value = ''
})

window.bridge.start({ topic: params.get('topic') ?? '', bootstrap: params.get('bootstrap') ?? '' })
