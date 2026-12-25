// The page's only way to the worker: three calls, each a message to the main process. The page never holds `ipcRenderer`.
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('bridge', {
  /** Starts the worker on `options.topic` (text) and, for a test network, `options.bootstrap` (`host:port,host:port`). */
  start: (options) => ipcRenderer.invoke('worker:start', options),
  /** Sends `text` to every peer the worker is connected to. */
  send: (text) => ipcRenderer.invoke('worker:send', text),
  /** Calls `listener` with each event of the worker; returns the call that stops listening. */
  onEvent: (listener) => {
    const handler = (_event, value) => listener(value)
    ipcRenderer.on('worker:event', handler)
    return () => ipcRenderer.removeListener('worker:event', handler)
  }
})
