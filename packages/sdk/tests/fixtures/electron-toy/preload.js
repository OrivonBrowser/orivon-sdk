const { contextBridge, ipcRenderer } = require('electron')

document.addEventListener('DOMContentLoaded', () => {
  document.documentElement.dataset.preload = 'dom-content-loaded'
})

contextBridge.exposeInMainWorld('toy', {
  marks: () => ['preload'],
  keepNote: (text) => ipcRenderer.invoke('keep-note', text),
  ping: (count) => new Promise((resolve) => {
    ipcRenderer.once('pong', (event, reply) => resolve(reply))
    ipcRenderer.send('ping', count)
  }),
  onFromMain: (heard) => ipcRenderer.on('from-main', (event, text) => heard(text))
})
